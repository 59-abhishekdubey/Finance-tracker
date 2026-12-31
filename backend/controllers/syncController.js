const SyncRecord = require('../models/SyncRecord');
const { isDBConnected } = require('../config/db');
const { store } = require('../config/memoryStore');

const COLLECTIONS = ['entries', 'accounts', 'goals', 'recurring', 'budgets', 'people'];
const VALID_TYPES = new Set([
    'income', 'expense', 'transfer', 'save', 'invest', 'lend', 'borrow', 'repay'
]);

function isValidIsoDate(val) {
    return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function safeInt(val, { min = null, max = null, fallback = 0 } = {}) {
    const n = Math.round(Number(val));
    if (!Number.isFinite(n)) return fallback;
    let out = n;
    if (min !== null && out < min) out = min;
    if (max !== null && out > max) out = max;
    return out;
}

function safeNum(val, { min = null, fallback = 0 } = {}) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return min !== null && n < min ? min : n;
}

function safeStr(val, maxLen = 120, fallback = '') {
    if (typeof val === 'string') return val.slice(0, maxLen);
    if (typeof val === 'number' && Number.isFinite(val)) return String(val).slice(0, maxLen);
    return fallback;
}

function stripUnsafeKeys(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    const clean = Object.create(null);
    for (const [k, v] of Object.entries(obj)) {
        if (FORBIDDEN_KEYS.has(k) || k.startsWith('$') || k.includes('.')) continue;
        clean[k] = v;
    }
    return clean;
}

function sanitizeRecord(collectionName, rawInput) {
    if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) return null;
    const raw = stripUnsafeKeys(rawInput);
    const id = typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id).trim() : '';
    if (!id || id.length > 120) return null;

    const now = new Date().toISOString();
    const createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt.slice(0, 40) : now;
    const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt.slice(0, 40) : now;
    const deletedAt = typeof raw.deletedAt === 'string' && raw.deletedAt ? raw.deletedAt.slice(0, 40) : null;

    if (collectionName === 'entries') {
        if (!VALID_TYPES.has(raw.type)) return null;
        const amountPaise = Math.round(Number(raw.amountPaise));
        if (!Number.isFinite(amountPaise) || amountPaise < 0) return null;
        if (!isValidIsoDate(raw.date)) return null;
        return {
            recordId: id,
            updatedAt,
            deletedAt,
            data: {
                id,
                type: raw.type,
                amountPaise,
                accountId: safeStr(raw.accountId, 80, 'acc_bank'),
                toAccountId: raw.type === 'transfer' && raw.toAccountId ? safeStr(raw.toAccountId, 80) : null,
                category: safeStr(raw.category, 60, 'Other'),
                note: safeStr(raw.note, 200, ''),
                date: raw.date,
                personId: raw.personId ? safeStr(raw.personId, 80) : null,
                repayDirection: raw.repayDirection === 'in' || raw.repayDirection === 'out' ? raw.repayDirection : null,
                goalId: raw.goalId ? safeStr(raw.goalId, 80) : null,
                recurringId: raw.recurringId ? safeStr(raw.recurringId, 120) : null,
                time: safeStr(raw.time, 20, ''),
                createdAt,
                updatedAt,
                deletedAt
            }
        };
    }

    if (collectionName === 'accounts') {
        return {
            recordId: id,
            updatedAt,
            deletedAt,
            data: {
                id,
                name: safeStr(raw.name, 80, 'Account'),
                openingBalancePaise: safeInt(raw.openingBalancePaise, { fallback: 0 }),
                order: safeInt(raw.order, { min: 0, max: 1000, fallback: 0 }),
                createdAt,
                updatedAt,
                deletedAt
            }
        };
    }

    if (collectionName === 'goals') {
        return {
            recordId: id,
            updatedAt,
            deletedAt,
            data: {
                id,
                name: safeStr(raw.name, 100, 'Goal'),
                targetPaise: safeInt(raw.targetPaise, { min: 0, fallback: 0 }),
                createdAt,
                updatedAt,
                deletedAt
            }
        };
    }

    if (collectionName === 'people') {
        return {
            recordId: id,
            updatedAt,
            deletedAt,
            data: {
                id,
                name: safeStr(raw.name, 100, ''),
                createdAt,
                updatedAt,
                deletedAt
            }
        };
    }

    if (collectionName === 'budgets') {
        const needsPaise = safeInt(raw.needsPaise, { min: 0, fallback: 0 });
        const wantsPaise = safeInt(raw.wantsPaise, { min: 0, fallback: 0 });
        const savingsPaise = safeInt(raw.savingsPaise, { min: 0, fallback: 0 });
        const totalPaise = raw.totalPaise !== undefined
            ? safeInt(raw.totalPaise, { min: 0, fallback: needsPaise + wantsPaise + savingsPaise })
            : needsPaise + wantsPaise + savingsPaise;
        return {
            recordId: id,
            updatedAt,
            deletedAt,
            data: {
                id,
                needsPaise,
                wantsPaise,
                savingsPaise,
                totalPaise,
                createdAt,
                updatedAt,
                deletedAt
            }
        };
    }

    if (collectionName === 'recurring') {
        const amountPaise = raw.amountPaise !== undefined
            ? safeInt(raw.amountPaise, { min: 0, fallback: 0 })
            : Math.round(safeNum(raw.amount, { min: 0, fallback: 0 }) * 100);
        return {
            recordId: id,
            updatedAt,
            deletedAt,
            data: {
                id,
                name: safeStr(raw.name, 120, ''),
                amountPaise,
                amount: amountPaise / 100,
                category: safeStr(raw.category, 60, 'Other'),
                accountId: safeStr(raw.accountId, 80, 'acc_bank'),
                transactionType: VALID_TYPES.has(raw.transactionType) ? raw.transactionType : 'expense',
                frequency: safeStr(raw.frequency, 24, 'monthly'),
                startDate: isValidIsoDate(raw.startDate) ? raw.startDate : null,
                nextDue: isValidIsoDate(raw.nextDue) ? raw.nextDue : null,
                lastProcessed: isValidIsoDate(raw.lastProcessed) ? raw.lastProcessed : null,
                anchorDay: raw.anchorDay !== undefined ? safeInt(raw.anchorDay, { min: 1, max: 31, fallback: 1 }) : null,
                note: safeStr(raw.note, 200, ''),
                isActive: raw.isActive !== false,
                createdAt,
                updatedAt,
                deletedAt
            }
        };
    }

    return null;
}

exports.sanitizeRecord = sanitizeRecord;

function getUserMemMap(userId) {
    const key = String(userId);
    if (!store.syncRecords.has(key)) {
        store.syncRecords.set(key, new Map());
    }
    return store.syncRecords.get(key);
}

// @route   POST /api/sync
// @desc    Two-way sync using updatedAt last-write-wins + soft deletes, strictly per user
// @access  Private
exports.sync = async (req, res) => {
    try {
        const userId = String(req.userId);
        const body = req.body || {};
        const useDb = isDBConnected();
        const serverTime = new Date().toISOString();

        if (useDb) {
            for (const col of COLLECTIONS) {
                const incoming = Array.isArray(body[col]) ? body[col] : [];
                for (const item of incoming) {
                    const clean = sanitizeRecord(col, item);
                    if (!clean) continue;
                    const existing = await SyncRecord.findOne({
                        userId: req.userId,
                        collectionName: col,
                        recordId: clean.recordId
                    });
                    if (!existing || clean.updatedAt >= existing.updatedAt) {
                        await SyncRecord.findOneAndUpdate(
                            { userId: req.userId, collectionName: col, recordId: clean.recordId },
                            {
                                userId: req.userId,
                                collectionName: col,
                                recordId: clean.recordId,
                                updatedAt: clean.updatedAt,
                                deletedAt: clean.deletedAt,
                                data: clean.data
                            },
                            { upsert: true, returnDocument: 'after' }
                        );
                    }
                }
            }

            const all = await SyncRecord.find({ userId: req.userId }).lean();
            const snapshot = {};
            for (const col of COLLECTIONS) snapshot[col] = [];
            for (const row of all) {
                if (snapshot[row.collectionName]) {
                    snapshot[row.collectionName].push(row.data);
                }
            }

            return res.json({ success: true, serverTime, snapshot });
        }

        // In-memory mode (tests / local dev without MongoDB)
        const userMap = getUserMemMap(userId);
        for (const col of COLLECTIONS) {
            const incoming = Array.isArray(body[col]) ? body[col] : [];
            for (const item of incoming) {
                const clean = sanitizeRecord(col, item);
                if (!clean) continue;
                const mapKey = `${col}:${clean.recordId}`;
                const existing = userMap.get(mapKey);
                if (!existing || clean.updatedAt >= existing.updatedAt) {
                    userMap.set(mapKey, { collectionName: col, ...clean });
                }
            }
        }

        const snapshot = {};
        for (const col of COLLECTIONS) snapshot[col] = [];
        for (const row of userMap.values()) {
            if (snapshot[row.collectionName]) {
                snapshot[row.collectionName].push(row.data);
            }
        }

        return res.json({ success: true, serverTime, snapshot });
    } catch (error) {
        console.error('Sync Error:', error);
        return res.status(500).json({
            success: false,
            error: process.env.NODE_ENV === 'production' ? 'Sync failed' : error.message
        });
    }
};

// @route   GET /api/sync
// @desc    Pull full snapshot for authenticated user
// @access  Private
exports.pull = async (req, res) => {
    req.body = {};
    return exports.sync(req, res);
};
