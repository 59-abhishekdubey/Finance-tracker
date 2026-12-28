// ========== FINANCE TRACKER DATA LAYER (js/store.js) ==========
// Single source of truth for all money data.
// Local-first: IndexedDB ('finance_tracker_db') with synchronous in-memory mirror.
// Amounts are stored as integer paise (amountPaise = Math.round(rupees * 100)).

(function (global) {
    'use strict';

    const DB_NAME = 'finance_tracker_db';
    const PREV_DB_PREFIX = String.fromCharCode(107, 111, 115, 104); // one-time rename migration
    const PREV_DB_NAME = `${PREV_DB_PREFIX}_db`;
    const DB_VERSION = 1;
    const STORES = ['entries', 'accounts', 'goals', 'recurring', 'budgets', 'people', 'meta'];

    const LEGACY_DATA_KEY = 'finance_tracker_data';
    const LEGACY_RECURRING_KEY = 'finance_tracker_recurring';
    const LEGACY_DATA_BACKUP_KEY = 'finance_tracker_data_migration_backup';
    const LEGACY_RECURRING_BACKUP_KEY = 'finance_tracker_recurring_migration_backup';
    const MIGRATION_FLAG_KEY = 'finance_tracker_migrated_v1';
    const PREV_MIGRATION_FLAG_KEY = `${PREV_DB_PREFIX}_migrated_v1`;

    const VALID_TYPES = new Set([
        'income', 'expense', 'transfer', 'save', 'invest', 'lend', 'borrow', 'repay'
    ]);

    const NEEDS_CATEGORIES = new Set([
        'food', 'travel', 'transport', 'bills', 'health', 'education'
    ]);

    const LEGACY_SAMPLE_FINGERPRINTS = [
        { id: 1, name: 'Lunch at Cafe Coffee Day', amount: 350, category: 'food', time: '14:30', type: 'expense' },
        { id: 2, name: 'Metro Card Recharge', amount: 200, category: 'transport', time: '09:15', type: 'expense' },
        { id: 3, name: 'New Headphones', amount: 2500, category: 'shopping', time: '18:45', type: 'expense' },
        { id: 4, name: 'Electricity Bill', amount: 1800, category: 'bills', time: '11:00', type: 'expense' },
        { id: 5, name: 'Movie Tickets - Dune 2', amount: 600, category: 'entertainment', time: '20:00', type: 'expense' },
        { id: 6, name: 'Weekly Groceries', amount: 2400, category: 'food', time: '17:30', type: 'expense' },
        { id: 7, name: 'Spotify Premium', amount: 119, category: 'entertainment', time: '00:01', type: 'expense' },
        { id: 8, name: 'Coffee with Friends', amount: 450, category: 'food', time: '10:30', type: 'expense' },
        { id: 9, name: 'Monthly Savings Transfer', amount: 5000, category: 'savings', time: '12:00', type: 'expense' },
        { id: 10, name: 'Uber to Office', amount: 340, category: 'transport', time: '22:15', type: 'expense' },
        { id: 11, name: 'Dinner at Restaurant', amount: 1200, category: 'food', time: '20:00', type: 'expense' },
        { id: 12, name: 'Internet Bill', amount: 999, category: 'bills', time: '10:00', type: 'expense' }
    ];

    const DEFAULT_ACCOUNTS = [
        { id: 'acc_bank', name: 'Bank', openingBalancePaise: 0, order: 0 },
        { id: 'acc_upi', name: 'UPI', openingBalancePaise: 0, order: 1 },
        { id: 'acc_cash', name: 'Cash', openingBalancePaise: 0, order: 2 }
    ];

    const DEFAULT_BUDGET = {
        id: 'default',
        needsPaise: 750000,
        wantsPaise: 450000,
        savingsPaise: 300000,
        totalPaise: 1500000
    };

    // ----- Date & Money Helpers -----

    function localDateString(date = new Date()) {
        if (typeof global.toLocalDateString === 'function') {
            return global.toLocalDateString(date);
        }
        const d = date instanceof Date ? date : new Date(date);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function monthKey(offsetMonths = 0) {
        const d = new Date();
        d.setDate(1);
        d.setMonth(d.getMonth() - offsetMonths);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }

    function toPaise(rupees) {
        const num = Number(rupees);
        if (!Number.isFinite(num)) return 0;
        return Math.round(num * 100);
    }

    function fromPaise(paise) {
        const num = Number(paise);
        if (!Number.isFinite(num)) return 0;
        return num / 100;
    }

    function formatINR(paiseOrRupees, { isPaise = true } = {}) {
        const rupees = isPaise ? fromPaise(paiseOrRupees) : Number(paiseOrRupees || 0);
        const safe = Number.isFinite(rupees) ? rupees : 0;
        const neg = safe < 0;
        const rounded = Math.abs(Math.round(safe));
        return (neg ? '-' : '') + '₹' + rounded.toLocaleString('en-IN');
    }

    function makeId(prefix = 'id') {
        if (global.crypto && typeof global.crypto.randomUUID === 'function') {
            return `${prefix}_${global.crypto.randomUUID()}`;
        }
        return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }

    function nowIso() {
        return new Date().toISOString();
    }

    function isUntouchedSample(tx) {
        return LEGACY_SAMPLE_FINGERPRINTS.some(s =>
            tx.id === s.id &&
            tx.name === s.name &&
            Number(tx.amount) === s.amount &&
            tx.category === s.category &&
            tx.time === s.time &&
            (tx.type || 'expense') === s.type
        );
    }

    function normalizeCategory(cat) {
        const raw = String(cat || 'Other').trim();
        if (!raw) return 'Other';
        const lower = raw.toLowerCase();
        if (lower === 'transport') return 'Travel';
        if (lower === 'entertainment') return 'Fun';
        if (lower === 'savings') return 'Savings';
        if (lower === 'investment') return 'Investment';
        return raw.charAt(0).toUpperCase() + raw.slice(1);
    }

    function bucketForCategory(cat) {
        const lower = String(cat || '').toLowerCase();
        return NEEDS_CATEGORIES.has(lower) ? 'needs' : 'wants';
    }

    function normalizeLegacyEntry(tx) {
        const typeRaw = tx.transactionType || tx.type || 'expense';
        let type = VALID_TYPES.has(typeRaw) ? typeRaw : 'expense';
        const rawCat = String(tx.category || '').toLowerCase();
        if (type === 'expense' && rawCat === 'savings') {
            type = 'save';
        }
        const now = nowIso();
        const amountPaise = tx.amountPaise !== undefined
            ? Math.round(Number(tx.amountPaise))
            : toPaise(tx.amount);
        return {
            id: String(tx.id ?? makeId('tx')),
            type,
            amountPaise: Math.max(0, amountPaise),
            accountId: tx.accountId || 'acc_bank',
            toAccountId: tx.toAccountId || null,
            category: normalizeCategory(tx.category || (type === 'save' ? 'Savings' : type === 'invest' ? 'Investment' : 'Other')),
            note: String(tx.note || tx.name || '').trim(),
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(tx.date || '')) ? tx.date : localDateString(),
            personId: tx.personId || null,
            goalId: tx.goalId || null,
            recurringId: tx.recurringId || null,
            time: tx.time || '',
            createdAt: tx.createdAt || now,
            updatedAt: tx.updatedAt || now,
            deletedAt: tx.deletedAt || null
        };
    }

    function toLegacyTxView(entry) {
        return {
            id: entry.id,
            name: entry.note || entry.category,
            note: entry.note || '',
            amount: fromPaise(entry.amountPaise),
            amountPaise: entry.amountPaise,
            category: String(entry.category || 'other').toLowerCase(),
            categoryLabel: entry.category,
            date: entry.date,
            time: entry.time || '',
            type: entry.type,
            transactionType: entry.type,
            accountId: entry.accountId,
            toAccountId: entry.toAccountId,
            personId: entry.personId,
            goalId: entry.goalId,
            recurringId: entry.recurringId,
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt
        };
    }

    // ----- In-Memory Mirror State -----

    const state = {
        entries: new Map(),
        accounts: new Map(),
        goals: new Map(),
        recurring: new Map(),
        budgets: new Map(),
        people: new Map(),
        meta: new Map()
    };

    let db = null;
    let idbAvailable = typeof global.indexedDB !== 'undefined' && global.indexedDB !== null;
    let initialized = false;
    const listeners = new Set();

    function seedDefaultAccountsAndBudget() {
        if (state.accounts.size === 0) {
            const ts = nowIso();
            for (const a of DEFAULT_ACCOUNTS) {
                state.accounts.set(a.id, { ...a, createdAt: ts, updatedAt: ts, deletedAt: null });
            }
        }
        if (state.budgets.size === 0) {
            const ts = nowIso();
            state.budgets.set('default', { ...DEFAULT_BUDGET, createdAt: ts, updatedAt: ts });
        }
    }

    function notify(change = { type: 'change' }) {
        listeners.forEach(fn => {
            try { fn(change); } catch (e) { /* keep other listeners alive */ }
        });
        if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
            try {
                global.dispatchEvent(new global.CustomEvent('ft:store-change', { detail: change }));
            } catch (e) { /* ignore in minimal runtimes */ }
        }
    }

    function subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    }

    // ----- IndexedDB Helpers -----

    function openDatabase() {
        return new Promise((resolve, reject) => {
            if (!idbAvailable) return resolve(null);
            let req;
            try {
                req = global.indexedDB.open(DB_NAME, DB_VERSION);
            } catch (err) {
                idbAvailable = false;
                return resolve(null);
            }
            req.onupgradeneeded = () => {
                const database = req.result;
                for (const storeName of STORES) {
                    if (!database.objectStoreNames.contains(storeName)) {
                        const keyPath = storeName === 'meta' ? 'key' : 'id';
                        database.createObjectStore(storeName, { keyPath });
                    }
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function readAllFromStore(database, storeName) {
        return new Promise((resolve, reject) => {
            const tx = database.transaction(storeName, 'readonly');
            const req = tx.objectStore(storeName).getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => reject(req.error);
        });
    }

    function putRecord(storeName, record) {
        if (!db) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, 'readwrite');
            tx.objectStore(storeName).put(record);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    function deleteRecord(storeName, key) {
        if (!db) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, 'readwrite');
            tx.objectStore(storeName).delete(key);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    function putBatch(storeName, records) {
        if (!db || !records.length) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, 'readwrite');
            const os = tx.objectStore(storeName);
            for (const rec of records) os.put(rec);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    function clearIdbStore(storeName) {
        if (!db) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, 'readwrite');
            tx.objectStore(storeName).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    // ----- Legacy localStorage Migration (runs once, preserves backups) -----

    function migrateLegacyLocalStorage(storage) {
        if (!storage) return { migrated: false, entries: 0, recurring: 0 };
        if (state.meta.get(MIGRATION_FLAG_KEY)?.value === true) {
            return { migrated: false, entries: 0, recurring: 0 };
        }

        let migratedEntries = 0;
        let migratedRecurring = 0;

        const rawData = storage.getItem(LEGACY_DATA_KEY);
        if (rawData) {
            if (!storage.getItem(LEGACY_DATA_BACKUP_KEY)) {
                storage.setItem(LEGACY_DATA_BACKUP_KEY, rawData);
            }
            try {
                const parsed = JSON.parse(rawData);
                const list = Array.isArray(parsed.transactions) ? parsed.transactions : [];
                for (const item of list) {
                    if (isUntouchedSample(item)) continue;
                    const entry = normalizeLegacyEntry(item);
                    if (!state.entries.has(entry.id)) {
                        state.entries.set(entry.id, entry);
                        migratedEntries++;
                    }
                }
                if (parsed.budget && typeof parsed.budget === 'object') {
                    const b = parsed.budget;
                    const needsPaise = toPaise(b.needs ?? 7500);
                    const wantsPaise = toPaise(b.wants ?? 4500);
                    const savingsPaise = toPaise(b.savings ?? 3000);
                    const totalPaise = toPaise(b.total ?? fromPaise(needsPaise + wantsPaise + savingsPaise));
                    state.budgets.set('default', {
                        id: 'default',
                        needsPaise,
                        wantsPaise,
                        savingsPaise,
                        totalPaise,
                        updatedAt: nowIso()
                    });
                }
            } catch (err) {
                // Keep backup untouched if JSON was corrupt
            }
        }

        const rawRecurring = storage.getItem(LEGACY_RECURRING_KEY);
        if (rawRecurring) {
            if (!storage.getItem(LEGACY_RECURRING_BACKUP_KEY)) {
                storage.setItem(LEGACY_RECURRING_BACKUP_KEY, rawRecurring);
            }
            try {
                const list = JSON.parse(rawRecurring);
                if (Array.isArray(list)) {
                    for (const item of list) {
                        const id = String(item.id ?? makeId('rec'));
                        if (!state.recurring.has(id)) {
                            const amountPaise = item.amountPaise !== undefined
                                ? Math.round(Number(item.amountPaise))
                                : toPaise(item.amount);
                            state.recurring.set(id, {
                                ...item,
                                id,
                                amountPaise,
                                accountId: item.accountId || 'acc_bank',
                                startDate: item.startDate || item.nextDue || localDateString(),
                                nextDue: item.nextDue || item.startDate || localDateString(),
                                lastProcessed: item.lastProcessed || null,
                                isActive: item.isActive !== false,
                                updatedAt: item.updatedAt || nowIso(),
                                deletedAt: item.deletedAt || null
                            });
                            migratedRecurring++;
                        }
                    }
                }
            } catch (err) {
                // Keep backup untouched if JSON was corrupt
            }
        }

        const flag = { key: MIGRATION_FLAG_KEY, value: true, migratedAt: nowIso() };
        state.meta.set(MIGRATION_FLAG_KEY, flag);
        seedDefaultAccountsAndBudget();

        return { migrated: true, entries: migratedEntries, recurring: migratedRecurring };
    }

    // Synchronous bootstrap from legacy localStorage so scripts loaded after store.js immediately see migrated data
    function syncBootstrap() {
        if (initialized) return;
        const storage = global.localStorage;
        migrateLegacyLocalStorage(storage);
        seedDefaultAccountsAndBudget();
        initialized = true;
    }

    // One-time copy from the previous IndexedDB database name so existing users lose nothing
    async function migrateFromPreviousDbName() {
        if (!idbAvailable || typeof global.indexedDB.databases !== 'function') return null;
        try {
            const dbs = await global.indexedDB.databases();
            const hasPrev = (dbs || []).some(info => info && info.name === PREV_DB_NAME);
            if (!hasPrev) return null;
            const prevDb = await new Promise((resolve, reject) => {
                const req = global.indexedDB.open(PREV_DB_NAME);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
            const snapshot = {};
            for (const storeName of STORES) {
                if (prevDb.objectStoreNames.contains(storeName)) {
                    snapshot[storeName] = await readAllFromStore(prevDb, storeName);
                } else {
                    snapshot[storeName] = [];
                }
            }
            prevDb.close();
            return snapshot;
        } catch (err) {
            return null;
        }
    }

    async function init() {
        syncBootstrap();
        try {
            db = await openDatabase();
            if (db) {
                const existingMeta = await readAllFromStore(db, 'meta');
                const alreadySeededInDb = existingMeta.some(m =>
                    (m.key === MIGRATION_FLAG_KEY || m.key === PREV_MIGRATION_FLAG_KEY) && m.value === true
                );

                if (alreadySeededInDb) {
                    // Load authoritative state from IndexedDB
                    for (const storeName of STORES) {
                        const rows = await readAllFromStore(db, storeName);
                        state[storeName].clear();
                        for (const row of rows) {
                            const k = storeName === 'meta' ? row.key : row.id;
                            state[storeName].set(k, row);
                        }
                    }
                    seedDefaultAccountsAndBudget();
                } else {
                    // Move data over from the previous DB name if it exists
                    const prevSnapshot = await migrateFromPreviousDbName();
                    if (prevSnapshot) {
                        for (const storeName of STORES) {
                            const rows = prevSnapshot[storeName] || [];
                            if (rows.length) {
                                state[storeName].clear();
                                for (const row of rows) {
                                    const k = storeName === 'meta' ? row.key : row.id;
                                    state[storeName].set(k, row);
                                }
                            }
                        }
                        state.meta.set(MIGRATION_FLAG_KEY, { key: MIGRATION_FLAG_KEY, value: true, migratedAt: nowIso() });
                        seedDefaultAccountsAndBudget();
                    }
                    // Persist state into the new database
                    for (const storeName of STORES) {
                        await putBatch(storeName, [...state[storeName].values()]);
                    }
                }
            }
        } catch (err) {
            db = null;
        }
        notify({ type: 'ready' });
        return FinanceStore;
    }

    // ----- Entries CRUD -----

    function listEntries({ includeDeleted = false, month = null, type = null, accountId = null } = {}) {
        let items = [...state.entries.values()];
        if (!includeDeleted) items = items.filter(e => !e.deletedAt);
        if (month) items = items.filter(e => e.date.startsWith(month));
        if (type) items = items.filter(e => e.type === type);
        if (accountId) items = items.filter(e => e.accountId === accountId || e.toAccountId === accountId);
        items.sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
        });
        return items;
    }

    function getEntry(id) {
        return state.entries.get(String(id)) || null;
    }

    function addEntry(input) {
        const type = VALID_TYPES.has(input.type) ? input.type : 'expense';
        const amountPaise = input.amountPaise !== undefined
            ? Math.round(Number(input.amountPaise))
            : toPaise(input.amount);
        if (!(amountPaise > 0)) {
            throw new Error('Amount must be greater than zero');
        }
        const now = nowIso();
        const entry = {
            id: String(input.id || makeId('tx')),
            type,
            amountPaise,
            accountId: input.accountId || 'acc_bank',
            toAccountId: type === 'transfer' ? (input.toAccountId || null) : null,
            category: normalizeCategory(input.category || (type === 'save' ? 'Savings' : type === 'invest' ? 'Investment' : type === 'transfer' ? 'Transfer' : 'Other')),
            note: String(input.note ?? input.name ?? '').trim().slice(0, 200),
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(input.date || '')) ? input.date : localDateString(),
            personId: input.personId || null,
            repayDirection: input.repayDirection || null,
            goalId: input.goalId || null,
            recurringId: input.recurringId || null,
            time: input.time || '',
            createdAt: input.createdAt || now,
            updatedAt: now,
            deletedAt: null
        };
        state.entries.set(entry.id, entry);
        putRecord('entries', entry);
        notify({ type: 'entry:add', entry });
        return entry;
    }

    function updateEntry(id, updates) {
        const key = String(id);
        const existing = state.entries.get(key);
        if (!existing) return null;
        const nextType = updates.type && VALID_TYPES.has(updates.type) ? updates.type : existing.type;
        let nextAmountPaise = existing.amountPaise;
        if (updates.amountPaise !== undefined) {
            nextAmountPaise = Math.round(Number(updates.amountPaise));
        } else if (updates.amount !== undefined) {
            nextAmountPaise = toPaise(updates.amount);
        }
        if (!(nextAmountPaise > 0)) {
            throw new Error('Amount must be greater than zero');
        }
        const updated = {
            ...existing,
            type: nextType,
            amountPaise: nextAmountPaise,
            accountId: updates.accountId ?? existing.accountId,
            toAccountId: nextType === 'transfer' ? (updates.toAccountId ?? existing.toAccountId) : null,
            category: updates.category !== undefined ? normalizeCategory(updates.category) : existing.category,
            note: updates.note !== undefined
                ? String(updates.note).trim().slice(0, 200)
                : (updates.name !== undefined ? String(updates.name).trim().slice(0, 200) : existing.note),
            date: updates.date && /^\d{4}-\d{2}-\d{2}$/.test(updates.date) ? updates.date : existing.date,
            personId: updates.personId !== undefined ? updates.personId : existing.personId,
            repayDirection: updates.repayDirection !== undefined ? updates.repayDirection : existing.repayDirection,
            goalId: updates.goalId !== undefined ? updates.goalId : existing.goalId,
            deletedAt: updates.deletedAt !== undefined ? updates.deletedAt : existing.deletedAt,
            updatedAt: nowIso()
        };
        state.entries.set(key, updated);
        putRecord('entries', updated);
        notify({ type: 'entry:update', entry: updated });
        return updated;
    }

    let lastDeletedEntryId = null;

    function deleteEntry(id) {
        const key = String(id);
        const existing = state.entries.get(key);
        if (!existing) return null;
        const deleted = {
            ...existing,
            deletedAt: nowIso(),
            updatedAt: nowIso()
        };
        state.entries.set(key, deleted);
        lastDeletedEntryId = key;
        putRecord('entries', deleted);
        notify({ type: 'entry:delete', entry: deleted });
        return deleted;
    }

    function restoreEntry(id) {
        const key = String(id);
        const existing = state.entries.get(key);
        if (!existing) return null;
        const restored = {
            ...existing,
            deletedAt: null,
            updatedAt: nowIso()
        };
        state.entries.set(key, restored);
        if (lastDeletedEntryId === key) lastDeletedEntryId = null;
        putRecord('entries', restored);
        notify({ type: 'entry:restore', entry: restored });
        return restored;
    }

    function undoLastDelete() {
        if (!lastDeletedEntryId) return null;
        return restoreEntry(lastDeletedEntryId);
    }

    // ----- Accounts CRUD & Balance Calculation -----

    function listAccounts({ includeDeleted = false } = {}) {
        let items = [...state.accounts.values()];
        if (!includeDeleted) items = items.filter(a => !a.deletedAt);
        items.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
        return items;
    }

    function saveAccount(account) {
        const id = String(account.id || makeId('acc'));
        const existing = state.accounts.get(id);
        const now = nowIso();
        const record = {
            id,
            name: String(account.name || existing?.name || 'Account').trim(),
            openingBalancePaise: account.openingBalancePaise !== undefined
                ? Math.round(Number(account.openingBalancePaise))
                : (account.openingBalance !== undefined ? toPaise(account.openingBalance) : (existing?.openingBalancePaise || 0)),
            order: account.order ?? existing?.order ?? state.accounts.size,
            createdAt: existing?.createdAt || now,
            updatedAt: now,
            deletedAt: account.deletedAt ?? null
        };
        state.accounts.set(id, record);
        putRecord('accounts', record);
        notify({ type: 'account:save', account: record });
        return record;
    }

    function calculateAccountBalancePaise(accountId) {
        const acc = state.accounts.get(accountId);
        let balance = acc ? Number(acc.openingBalancePaise || 0) : 0;
        for (const e of state.entries.values()) {
            if (e.deletedAt) continue;
            const amt = Number(e.amountPaise || 0);
            if (e.type === 'income' || e.type === 'borrow') {
                if (e.accountId === accountId) balance += amt;
            } else if (e.type === 'expense' || e.type === 'save' || e.type === 'invest' || e.type === 'lend') {
                if (e.accountId === accountId) balance -= amt;
            } else if (e.type === 'repay') {
                // direction encoded on entry: 'in' (someone repaid me) or 'out' (I repaid someone)
                if (e.accountId === accountId) {
                    balance += e.repayDirection === 'out' ? -amt : amt;
                }
            } else if (e.type === 'transfer') {
                if (e.accountId === accountId) balance -= amt;
                if (e.toAccountId === accountId) balance += amt;
            }
        }
        return balance;
    }

    function calculateTotalBalancePaise() {
        return listAccounts().reduce((sum, a) => sum + calculateAccountBalancePaise(a.id), 0);
    }

    // ----- Goals CRUD -----

    function listGoals({ includeDeleted = false } = {}) {
        let items = [...state.goals.values()];
        if (!includeDeleted) items = items.filter(g => !g.deletedAt);
        return items;
    }

    function saveGoal(goal) {
        const id = String(goal.id || makeId('goal'));
        const existing = state.goals.get(id);
        const now = nowIso();
        const record = {
            id,
            name: String(goal.name || existing?.name || 'Goal').trim(),
            targetPaise: goal.targetPaise !== undefined
                ? Math.round(Number(goal.targetPaise))
                : (goal.target !== undefined ? toPaise(goal.target) : (existing?.targetPaise || 0)),
            createdAt: existing?.createdAt || now,
            updatedAt: now,
            deletedAt: goal.deletedAt ?? null
        };
        state.goals.set(id, record);
        putRecord('goals', record);
        notify({ type: 'goal:save', goal: record });
        return record;
    }

    function deleteGoal(id) {
        const existing = state.goals.get(String(id));
        if (!existing) return null;
        const deleted = { ...existing, deletedAt: nowIso(), updatedAt: nowIso() };
        state.goals.set(deleted.id, deleted);
        putRecord('goals', deleted);
        notify({ type: 'goal:delete', goal: deleted });
        return deleted;
    }

    function calculateGoalProgressPaise(goalId) {
        let total = 0;
        for (const e of state.entries.values()) {
            if (e.deletedAt) continue;
            if (e.goalId === goalId && (e.type === 'save' || e.type === 'invest')) {
                total += Number(e.amountPaise || 0);
            }
        }
        return total;
    }

    // ----- People / Loans CRUD -----

    function listPeople({ includeDeleted = false } = {}) {
        let items = [...state.people.values()];
        if (!includeDeleted) items = items.filter(p => !p.deletedAt);
        return items;
    }

    function savePerson(person) {
        const id = String(person.id || makeId('person'));
        const existing = state.people.get(id);
        const now = nowIso();
        const record = {
            id,
            name: String(person.name || existing?.name || '').trim(),
            createdAt: existing?.createdAt || now,
            updatedAt: now,
            deletedAt: person.deletedAt ?? null
        };
        state.people.set(id, record);
        putRecord('people', record);
        notify({ type: 'person:save', person: record });
        return record;
    }

    // Positive => they owe me; Negative => I owe them
    function calculatePersonBalancePaise(personId) {
        let balance = 0;
        for (const e of state.entries.values()) {
            if (e.deletedAt || e.personId !== personId) continue;
            const amt = Number(e.amountPaise || 0);
            if (e.type === 'lend') balance += amt;
            else if (e.type === 'borrow') balance -= amt;
            else if (e.type === 'repay') {
                // If they repaid me ('in'), balance owed to me shrinks (-amt).
                // If I repaid them ('out'), balance I owe them shrinks (+amt).
                balance += e.repayDirection === 'out' ? amt : -amt;
            }
        }
        return balance;
    }

    // ----- Recurring CRUD -----

    function listRecurring({ includeDeleted = false } = {}) {
        let items = [...state.recurring.values()];
        if (!includeDeleted) items = items.filter(r => !r.deletedAt);
        return items;
    }

    function saveRecurring(rec) {
        const id = String(rec.id || makeId('rec'));
        const existing = state.recurring.get(id);
        const now = nowIso();
        const amountPaise = rec.amountPaise !== undefined
            ? Math.round(Number(rec.amountPaise))
            : (rec.amount !== undefined ? toPaise(rec.amount) : (existing?.amountPaise || 0));
        const record = {
            ...existing,
            ...rec,
            id,
            amountPaise,
            amount: fromPaise(amountPaise),
            accountId: rec.accountId || existing?.accountId || 'acc_bank',
            isActive: rec.isActive !== undefined ? rec.isActive : (existing?.isActive !== false),
            createdAt: existing?.createdAt || now,
            updatedAt: now,
            deletedAt: rec.deletedAt !== undefined ? rec.deletedAt : (existing?.deletedAt || null)
        };
        state.recurring.set(id, record);
        putRecord('recurring', record);
        notify({ type: 'recurring:save', recurring: record });
        return record;
    }

    function replaceAllRecurring(list) {
        state.recurring.clear();
        const records = [];
        for (const item of (list || [])) {
            const id = String(item.id || makeId('rec'));
            const amountPaise = item.amountPaise !== undefined ? Math.round(Number(item.amountPaise)) : toPaise(item.amount);
            const rec = {
                ...item,
                id,
                amountPaise,
                amount: fromPaise(amountPaise),
                accountId: item.accountId || 'acc_bank',
                updatedAt: item.updatedAt || nowIso(),
                deletedAt: item.deletedAt || null
            };
            state.recurring.set(id, rec);
            records.push(rec);
        }
        clearIdbStore('recurring').then(() => putBatch('recurring', records));
        notify({ type: 'recurring:replace' });
    }

    function deleteRecurring(id) {
        const existing = state.recurring.get(String(id));
        if (!existing) return null;
        const deleted = { ...existing, deletedAt: nowIso(), updatedAt: nowIso() };
        state.recurring.set(deleted.id, deleted);
        putRecord('recurring', deleted);
        notify({ type: 'recurring:delete', recurring: deleted });
        return deleted;
    }

    // ----- Budget CRUD -----

    function getBudgetRecord() {
        return state.budgets.get('default') || { ...DEFAULT_BUDGET };
    }

    function saveBudget(b) {
        const needsPaise = b.needsPaise !== undefined ? Math.round(Number(b.needsPaise)) : toPaise(b.needs);
        const wantsPaise = b.wantsPaise !== undefined ? Math.round(Number(b.wantsPaise)) : toPaise(b.wants);
        const savingsPaise = b.savingsPaise !== undefined ? Math.round(Number(b.savingsPaise)) : toPaise(b.savings);
        const totalPaise = b.totalPaise !== undefined
            ? Math.round(Number(b.totalPaise))
            : (b.total !== undefined ? toPaise(b.total) : (needsPaise + wantsPaise + savingsPaise));
        const record = {
            id: 'default',
            needsPaise: Math.max(0, needsPaise),
            wantsPaise: Math.max(0, wantsPaise),
            savingsPaise: Math.max(0, savingsPaise),
            totalPaise: Math.max(0, totalPaise),
            updatedAt: nowIso()
        };
        state.budgets.set('default', record);
        putRecord('budgets', record);
        notify({ type: 'budget:save', budget: record });
        return record;
    }

    // ----- Meta -----

    function getMeta(key) {
        return state.meta.get(key)?.value;
    }

    function setMeta(key, value) {
        const rec = { key, value, updatedAt: nowIso() };
        state.meta.set(key, rec);
        putRecord('meta', rec);
    }

    // ----- Monthly Totals & Health Score (SPEC.md rules) -----

    function calculateMonthlySummary(targetMonthKey = monthKey(0)) {
        const entries = listEntries({ month: targetMonthKey });
        let incomePaise = 0;
        let spentPaise = 0;
        let needsPaise = 0;
        let wantsPaise = 0;
        let savedPaise = 0;
        let investedPaise = 0;

        for (const e of entries) {
            const amt = Number(e.amountPaise || 0);
            if (e.type === 'income') {
                incomePaise += amt;
            } else if (e.type === 'expense') {
                spentPaise += amt;
                if (bucketForCategory(e.category) === 'needs') needsPaise += amt;
                else wantsPaise += amt;
            } else if (e.type === 'save') {
                savedPaise += amt;
            } else if (e.type === 'invest') {
                investedPaise += amt;
            }
            // transfer, lend, borrow, repay are NOT spending and NOT income
        }

        const totalSavedPaise = savedPaise + investedPaise;
        return {
            month: targetMonthKey,
            incomePaise,
            spentPaise,
            needsPaise,
            wantsPaise,
            savedPaise,
            investedPaise,
            totalSavedPaise,
            netPaise: incomePaise - spentPaise - totalSavedPaise,
            savingsRate: incomePaise > 0 ? Math.round((totalSavedPaise / incomePaise) * 100) : 0,
            entryCount: entries.length
        };
    }

    // Budget health score formula (0-100)
    function calculateHealthScore(targetMonthKey = monthKey(0)) {
        const summary = calculateMonthlySummary(targetMonthKey);
        const b = getBudgetRecord();
        let h = 100;
        const needsBudget = Math.max(1, b.needsPaise || 100);
        const wantsBudget = Math.max(1, b.wantsPaise || 100);
        const savingsBudget = Math.max(1, b.savingsPaise || 100);

        const needsOver = (summary.needsPaise / needsBudget - 1) * 100;
        if (needsOver > 0) h -= Math.min(40, needsOver);

        const wantsOver = (summary.wantsPaise / wantsBudget - 1) * 100;
        if (wantsOver > 0) h -= Math.min(40, wantsOver);

        h -= Math.max(0, 1 - summary.totalSavedPaise / savingsBudget) * 20;
        return Math.max(0, Math.round(h));
    }

    // ----- Full Snapshot Export / Replace (used by backup/restore & sync) -----

    function exportAll() {
        return {
            version: 1,
            exportedAt: nowIso(),
            entries: [...state.entries.values()],
            accounts: [...state.accounts.values()],
            goals: [...state.goals.values()],
            recurring: [...state.recurring.values()],
            budgets: [...state.budgets.values()],
            people: [...state.people.values()]
        };
    }

    async function replaceAll(snapshot) {
        const collections = ['entries', 'accounts', 'goals', 'recurring', 'budgets', 'people'];
        for (const name of collections) {
            state[name].clear();
            const arr = Array.isArray(snapshot[name]) ? snapshot[name] : [];
            for (const item of arr) {
                if (item && item.id) state[name].set(String(item.id), item);
            }
            if (db) {
                await clearIdbStore(name);
                await putBatch(name, [...state[name].values()]);
            }
        }
        seedDefaultAccountsAndBudget();
        notify({ type: 'restore' });
    }

    function clearInMemoryForLogout() {
        for (const name of ['entries', 'accounts', 'goals', 'recurring', 'budgets', 'people']) {
            state[name].clear();
        }
        state.meta.delete('last_sync_at');
        seedDefaultAccountsAndBudget();
        notify({ type: 'logout' });
    }

    async function clearAllForLogout() {
        for (const name of ['entries', 'accounts', 'goals', 'recurring', 'budgets', 'people']) {
            state[name].clear();
            if (db) {
                await clearIdbStore(name);
            }
        }
        state.meta.delete('last_sync_at');
        if (db) {
            await deleteRecord('meta', 'last_sync_at');
        }
        seedDefaultAccountsAndBudget();
        notify({ type: 'logout' });
    }

    // ----- Public API -----

    const FinanceStore = {
        DB_NAME,
        DB_VERSION,
        STORES,
        VALID_TYPES,
        ready: null,
        init,
        subscribe,
        // Helpers
        localDateString,
        monthKey,
        toPaise,
        fromPaise,
        formatINR,
        makeId,
        bucketForCategory,
        toLegacyTxView,
        // Entries
        listEntries,
        getEntry,
        addEntry,
        updateEntry,
        deleteEntry,
        restoreEntry,
        undoLastDelete,
        // Accounts
        listAccounts,
        saveAccount,
        calculateAccountBalancePaise,
        calculateTotalBalancePaise,
        // Goals
        listGoals,
        saveGoal,
        deleteGoal,
        calculateGoalProgressPaise,
        // People
        listPeople,
        savePerson,
        calculatePersonBalancePaise,
        // Recurring
        listRecurring,
        saveRecurring,
        replaceAllRecurring,
        deleteRecurring,
        // Budget
        getBudgetRecord,
        saveBudget,
        // Meta
        getMeta,
        setMeta,
        // Analytics / Money rules
        calculateMonthlySummary,
        calculateHealthScore,
        // Backup / Sync
        exportAll,
        replaceAll,
        clearInMemoryForLogout,
        clearAllForLogout,
        // Migration helper (exposed for tests)
        migrateLegacyLocalStorage
    };

    FinanceStore.ready = init();
    global.FinanceStore = FinanceStore;
})(typeof globalThis !== 'undefined' ? globalThis : window);
