// ========== FINANCE TRACKER APPLICATION UI (js/ui.js) ==========
// All money reads/writes go exclusively through FinanceStore (js/store.js).

(function (global) {
    'use strict';

    const THEME_KEY = 'finance_tracker_theme';
    const LAST_ACC_KEY = 'finance_tracker_last_account';
    const LAST_CAT_KEY = 'finance_tracker_last_category';
    const TOUR_DONE_KEY = 'finance_tracker_tour_done';
    const GUEST_MODE_KEY = 'finance_tracker_guest_mode';

    const TOUR_STEPS = [
        { title: 'Welcome to Finance Tracker', body: 'Your total liquid balance, monthly surplus, and account split (Bank, UPI, Cash) live on Home. Everything stays local-first on your device and syncs when signed in.' },
        { title: 'Quick Add (+ or A key)', body: 'Tap the + button (or press A on desktop) to log expenses, income, savings, or investments in two taps. Your last account and category are preselected.' },
        { title: 'History & Search', body: 'Filter by type, search notes, categories, or accounts, and see day totals including saved and invested amounts. Edit or delete any entry with Undo.' },
        { title: 'Review & Reports', body: 'Switch between Monthly and 12 Months for cashflow charts, daily spending, category donut, insights, and clean PDF or CSV reports.' },
        { title: 'More Tools & Backups', body: 'Manage accounts & transfers, savings goals, lent & borrowed balances, recurring bills, SIP guide, advisor, CSV import, JSON backups, and theme from More.' }
    ];

    // One-time rename migration from previous working-name localStorage keys
    (function migrateRenamedUiKeys() {
        const prev = String.fromCharCode(107, 111, 115, 104);
        const pairs = [
            [`${prev}-theme`, THEME_KEY],
            [`${prev}-last-account`, LAST_ACC_KEY],
            [`${prev}-last-category`, LAST_CAT_KEY]
        ];
        try {
            for (const [oldKey, newKey] of pairs) {
                const val = localStorage.getItem(oldKey);
                if (val !== null && localStorage.getItem(newKey) === null) {
                    localStorage.setItem(newKey, val);
                }
            }
        } catch (e) { /* ignore storage errors */ }
    })();
    const CSV_MAP_META_KEY = 'csv_column_maps';
    const LAST_BACKUP_META_KEY = 'last_backup_at';

    const EXPENSE_CATS = ['Food', 'Travel', 'Bills', 'Shopping', 'Fun', 'Health', 'Education', 'Other'];
    const INCOME_CATS = ['Salary', 'Freelance', 'Gift', 'Other'];

    const $ = s => document.querySelector(s);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
    const ico = (name, size = 18) => global.appIcon(name, size);
    const catIcon = cat => global.appCatIcon(cat);

    function S() { return global.FinanceStore; }
    function inr(paise) { return S().formatINR(paise, { isPaise: true }); }
    function inrR(rupees) { return S().formatINR(rupees, { isPaise: false }); }

    function monthName(offset = 0) {
        const [y, m] = S().monthKey(offset).split('-').map(Number);
        return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    }

    function shortDate(isoDate) {
        const today = S().localDateString();
        const yestD = new Date();
        yestD.setDate(yestD.getDate() - 1);
        const yest = S().localDateString(yestD);
        if (isoDate === today) return 'Today';
        if (isoDate === yest) return 'Yesterday';
        const [y, m, d] = String(isoDate).split('-').map(Number);
        if (!y || !m || !d) return esc(isoDate);
        return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    }

    function getAccountName(accountId) {
        const acc = S().listAccounts({ includeDeleted: true }).find(a => a.id === accountId);
        return acc ? acc.name : 'Bank';
    }

    function getPersonName(personId) {
        const p = S().listPeople({ includeDeleted: true }).find(x => x.id === personId);
        return p ? p.name : 'Person';
    }

    function getStoredTheme() {
        try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
    }

    function applySavedTheme() {
        const saved = getStoredTheme();
        if (saved === 'light' || saved === 'dark') {
            document.documentElement.dataset.theme = saved;
        } else {
            delete document.documentElement.dataset.theme;
        }
    }

    function isDark() {
        const t = document.documentElement.dataset.theme;
        if (t === 'dark') return true;
        if (t === 'light') return false;
        return Boolean(global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches);
    }

    function toggleTheme() {
        const next = isDark() ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
    }

    function getSyncStatus() {
        if (!navigator.onLine) return { label: 'Offline', cls: 'offline' };
        if (state.syncing) return { label: 'Syncing…', cls: 'syncing' };
        if (typeof global.getAuthToken === 'function' && global.getAuthToken()) {
            return { label: state.lastSyncLabel || 'Synced', cls: '' };
        }
        return { label: 'Local only', cls: 'offline' };
    }

    function hasFullMonthData() {
        const entries = S().listEntries();
        if (!entries.length) return false;
        const dates = entries.map(e => e.date).sort();
        const [ey, em, ed] = dates[0].split('-').map(Number);
        const earliest = new Date(ey, em - 1, ed);
        const days = Math.floor((Date.now() - earliest.getTime()) / 86400000);
        return days >= 28;
    }

    function escapeCsvCell(value) {
        const str = String(value ?? '');
        const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
        return `"${safe.replace(/"/g, '""')}"`;
    }

    function entriesToCsv(entries) {
        const header = 'date,type,category,account,to_account,amount,note';
        const rows = entries.map(e => [
            escapeCsvCell(e.date),
            escapeCsvCell(e.type),
            escapeCsvCell(e.category),
            escapeCsvCell(getAccountName(e.accountId)),
            escapeCsvCell(e.toAccountId ? getAccountName(e.toAccountId) : ''),
            (e.amountPaise / 100).toFixed(2),
            escapeCsvCell(e.note || '')
        ].join(','));
        return [header, ...rows].join('\n');
    }

    function downloadText(filename, text, mime = 'text/plain') {
        const url = URL.createObjectURL(new Blob([text], { type: mime }));
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function computeSip(amt, yrs, rate) {
        const n = yrs * 12;
        const r = rate / 1200;
        const fv = r ? amt * ((Math.pow(1 + r, n) - 1) / r) * (1 + r) : amt * n;
        const invested = amt * n;
        return { invested, gain: fv - invested, fv };
    }

    // Pure CSV line parser (handles quoted commas)
    function parseCsvLine(line) {
        const out = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (inQuotes) {
                if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
                else if (ch === '"') inQuotes = false;
                else cur += ch;
            } else {
                if (ch === '"') inQuotes = true;
                else if (ch === ',') { out.push(cur.trim()); cur = ''; }
                else cur += ch;
            }
        }
        out.push(cur.trim());
        return out;
    }

    function parseRupeeNumber(text) {
        const cleaned = String(text ?? '').replace(/[₹,\s]/g, '').replace(/[^\d.-]/g, '');
        const num = parseFloat(cleaned);
        return Number.isFinite(num) ? num : NaN;
    }

    // ----- App State -----

    const savedLastAcc = (() => { try { return localStorage.getItem(LAST_ACC_KEY); } catch (e) { return null; } })();
    const savedLastCat = (() => { try { return localStorage.getItem(LAST_CAT_KEY); } catch (e) { return null; } })();

    const state = {
        authView: 'login', // 'login' | 'register'
        authError: '',
        authFieldErrors: {},
        authLoading: false,
        showPass: false,
        forceAuth: false,
        tab: 'home',
        sub: '',
        kind: 'all',
        q: '',
        mo: 0,
        range: 7,
        inc: { Summary: true, Statistics: true, Analytics: true },
        form: {
            type: 'expense',
            cat: savedLastCat || 'Food',
            accountId: savedLastAcc || 'acc_upi',
            goalId: '',
            editId: null
        },
        recEditId: null,
        sip: { amt: 1000, yrs: 5, rate: 11 },
        chat: [{
            role: 'bot',
            tag: '',
            text: 'Ask me about your spending, savings rate, biggest expense, or how much budget is left this month.'
        }],
        csvImport: null, // { bankName, headers, rows, map, selected: Set }
        restorePreview: null, // { snapshot, counts }
        syncing: false,
        lastSyncLabel: '',
        updateReady: false
    };

    // ----- Toast & Modal -----

    let toastTimer = null;
    function toast(msg, actionLabel, actionFn, ms = 2600) {
        const el = $('#toast');
        if (!el) return;
        el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button type="button" id="toast-act">${esc(actionLabel)}</button>` : ''}`;
        el.classList.add('show');
        if (actionLabel && typeof actionFn === 'function') {
            $('#toast-act').onclick = () => {
                actionFn();
                el.classList.remove('show');
            };
        }
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), ms);
    }

    function closeModal() {
        const root = $('#modal-root');
        if (root) root.classList.remove('open');
    }

    function openConfirm(title, body, confirmLabel, onConfirm) {
        const root = $('#modal-root');
        if (!root) return;
        root.innerHTML = `<div class="modal-card">
            <h3>${esc(title)}</h3>
            <p>${esc(body)}</p>
            <div class="modal-actions">
                <button class="btn" id="m-cancel" type="button">Cancel</button>
                <button class="btn btn-danger" id="m-ok" type="button">${esc(confirmLabel)}</button>
            </div>
        </div>`;
        root.classList.add('open');
        $('#m-cancel').onclick = closeModal;
        $('#m-ok').onclick = () => { closeModal(); onConfirm(); };
        root.onclick = e => { if (e.target === root) closeModal(); };
    }

    let tourStep = 0;
    function markTourDone() {
        try { localStorage.setItem(TOUR_DONE_KEY, 'true'); } catch (e) { /* ignore */ }
    }

    function openTour(step = 0) {
        const root = $('#modal-root');
        if (!root) return;
        tourStep = Math.max(0, Math.min(TOUR_STEPS.length - 1, step));
        const item = TOUR_STEPS[tourStep];
        const isLast = tourStep === TOUR_STEPS.length - 1;
        root.innerHTML = `<div class="modal-card" id="tour-modal">
            <div class="small mute" style="margin-bottom:6px">Step ${tourStep + 1} of ${TOUR_STEPS.length}</div>
            <h3>${esc(item.title)}</h3>
            <p>${esc(item.body)}</p>
            <div class="modal-actions" style="justify-content:space-between">
                <button class="btn btn-ghost btn-sm" id="tour-skip" type="button">Skip</button>
                <div style="display:flex;gap:8px">
                    ${tourStep > 0 ? '<button class="btn btn-sm" id="tour-prev" type="button">Back</button>' : ''}
                    <button class="btn btn-primary btn-sm" style="width:auto" id="tour-next" type="button">${isLast ? 'Done' : 'Next'}</button>
                </div>
            </div>
        </div>`;
        root.classList.add('open');
        $('#tour-skip').onclick = () => { markTourDone(); closeModal(); };
        if ($('#tour-prev')) $('#tour-prev').onclick = () => openTour(tourStep - 1);
        $('#tour-next').onclick = () => {
            if (isLast) { markTourDone(); closeModal(); }
            else openTour(tourStep + 1);
        };
        root.onclick = e => { if (e.target === root) { markTourDone(); closeModal(); } };
    }

    // ----- Shared UI Components -----

    function healthRing(score) {
        const r = 22;
        const c = 2 * Math.PI * r;
        const clamped = Math.max(0, Math.min(100, score));
        const off = c - (clamped / 100) * c;
        const col = score >= 75 ? 'var(--good)' : score >= 50 ? 'var(--warn)' : 'var(--bad)';
        return `<div class="ring-wrap">
            <svg width="54" height="54" viewBox="0 0 54 54">
                <circle cx="27" cy="27" r="${r}" fill="none" stroke="var(--bg-subtle)" stroke-width="5"/>
                <circle cx="27" cy="27" r="${r}" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" style="transition:stroke-dashoffset 600ms var(--ease)"/>
            </svg>
            <div class="ring-center num" style="color:${col}">${score}</div>
        </div>`;
    }

    function budgetBars(summary) {
        const b = S().getBudgetRecord();
        const rows = [
            ['Needs', summary.needsPaise, b.needsPaise, false],
            ['Wants', summary.wantsPaise, b.wantsPaise, false],
            ['Savings', summary.totalSavedPaise, b.savingsPaise, true]
        ];
        return rows.map(([label, val, cap, isSav]) => {
            const safeCap = Math.max(1, cap || 100);
            const pct = Math.round((val / safeCap) * 100);
            const col = isSav
                ? (pct >= 100 ? 'var(--good)' : 'var(--c-saved)')
                : (pct > 100 ? 'var(--bad)' : pct >= 82 ? 'var(--warn)' : 'var(--brand)');
            const rem = safeCap - val;
            const status = isSav
                ? (rem > 0 ? `${inr(rem)} left to hit target` : `${inr(Math.abs(rem))} ahead of target`)
                : (rem >= 0 ? `${inr(rem)} remaining` : `${inr(Math.abs(rem))} over budget`);
            return `<div class="budget-row">
                <div class="budget-meta"><b>${label}</b><small class="num">${inr(val)} / ${inr(safeCap)} · ${pct}%</small></div>
                <div class="bar"><i style="width:${Math.min(100, pct)}%;background:${col}"></i></div>
                <div class="budget-foot ${!isSav && rem < 0 ? 'bad' : isSav && rem <= 0 ? 'good' : ''}">${status}</div>
            </div>`;
        }).join('');
    }

    function entryDisplaySign(e) {
        if (e.type === 'income' || e.type === 'borrow') return '+';
        if (e.type === 'transfer') return '';
        if (e.type === 'repay') return e.repayDirection === 'out' ? '−' : '+';
        return '−';
    }

    function entryAmountClass(e) {
        if (e.type === 'income' || e.type === 'borrow') return 'good';
        if (e.type === 'repay' && e.repayDirection !== 'out') return 'good';
        return '';
    }

    function txRow(e) {
        const sign = entryDisplaySign(e);
        const amtCls = entryAmountClass(e);
        const accLabel = e.type === 'transfer'
            ? `${getAccountName(e.accountId)} → ${getAccountName(e.toAccountId)}`
            : getAccountName(e.accountId);
        const metaExtra = e.personId ? `·<span>${esc(getPersonName(e.personId))}</span>` : '';
        return `<div class="tx-row" data-entry-id="${esc(e.id)}">
            <div class="tx-ico ${esc(e.type)}">${ico(catIcon(e.category), 17)}</div>
            <div class="tx-main">
                <div class="tx-name">${esc(e.note || e.category)}</div>
                <div class="tx-meta"><span>${esc(e.category)}</span>·<span>${esc(accLabel)}</span>${metaExtra}·<span>${shortDate(e.date)}</span></div>
            </div>
            <div class="tx-right">
                <span class="tx-amt num ${amtCls}">${sign}${inr(e.amountPaise)}</span>
                <div class="tx-acts">
                    <button class="tx-act" type="button" data-a="edit:${esc(e.id)}" title="Edit" aria-label="Edit entry">${ico('edit', 14)}</button>
                    <button class="tx-act del" type="button" data-a="del:${esc(e.id)}" title="Delete" aria-label="Delete entry">${ico('trash', 14)}</button>
                </div>
            </div>
        </div>`;
    }

    function summaryTiles(summary) {
        const rate = summary.incomePaise > 0 ? `${summary.savingsRate}%` : '—';
        return `<section class="kpi-grid">${[
            ['Income', inr(summary.incomePaise), 'good'],
            ['Spent', inr(summary.spentPaise), ''],
            ['Saved & Invested', inr(summary.totalSavedPaise), ''],
            ['Savings Rate', rate, summary.incomePaise > 0 && summary.savingsRate >= 20 ? 'good' : '']
        ].map(([l, v, cls]) => `<div class="kpi"><div class="kpi-label">${l}</div><div class="kpi-val num ${cls}">${v}</div></div>`).join('')}</section>`;
    }

    function part(name, html) {
        return `<div class="${state.inc[name] ? '' : 'noprint'}">${html}</div>`;
    }

    // ----- Auth Views -----

    function isGuestMode() {
        try { return localStorage.getItem(GUEST_MODE_KEY) === 'true'; } catch (e) { return false; }
    }

    function setGuestMode(val) {
        try {
            if (val) localStorage.setItem(GUEST_MODE_KEY, 'true');
            else localStorage.removeItem(GUEST_MODE_KEY);
        } catch (e) { /* ignore */ }
    }

    function renderAuthScreen() {
        const isReg = state.authView === 'register';
        const app = $('#app');
        $('#nav').classList.add('hidden');
        app.className = 'auth-only';
        const fe = state.authFieldErrors || {};
        const btnLabel = state.authLoading
            ? (isReg ? 'Creating account…' : 'Signing in…')
            : (isReg ? 'Create account' : 'Sign in');

        app.innerHTML = `<div class="auth-wrap">
            <div class="auth-card">
                <div class="auth-brand">
                    <div class="nav-logo">₹</div>
                    <div><b>Finance Tracker</b><small>Personal Ledger</small></div>
                </div>
                <div class="seg" role="tablist" aria-label="Account mode">
                    <button type="button" role="tab" aria-selected="${!isReg}" class="${!isReg ? 'on' : ''}" data-a="auth-switch:login">Login</button>
                    <button type="button" role="tab" aria-selected="${isReg}" class="${isReg ? 'on' : ''}" data-a="auth-switch:register">Sign Up</button>
                </div>
                <h2 style="font-size:20px;font-weight:700;margin-bottom:4px">${isReg ? 'Create your account' : 'Welcome back'}</h2>
                <p class="small mute" style="margin-bottom:14px">${isReg ? 'Start backing up your spending securely.' : 'Sign in to access your synced spending data.'}</p>
                <div class="auth-note">${ico('cloud', 16)}<span>Signing in backs up and syncs your entries, budgets, goals, debts, and recurring bills across all your devices.</span></div>
                <div class="auth-err ${state.authError ? 'show' : ''}" id="auth-err" role="alert">${esc(state.authError)}</div>
                <form id="auth-form" novalidate>
                    ${isReg ? `<div class="field">
                        <label class="fl" for="auth-name">Name</label>
                        <input id="auth-name" autocomplete="name" placeholder="Your name" value="${esc(state.authDraftName || '')}">
                        ${fe.name ? `<div class="field-err">${esc(fe.name)}</div>` : ''}
                    </div>` : ''}
                    <div class="field">
                        <label class="fl" for="auth-email">Email</label>
                        <input id="auth-email" type="email" autocomplete="email" placeholder="you@example.com" value="${esc(state.authDraftEmail || '')}">
                        ${fe.email ? `<div class="field-err">${esc(fe.email)}</div>` : ''}
                    </div>
                    <div class="field">
                        <label class="fl" for="auth-pass">Password</label>
                        <div class="pass-wrap">
                            <input id="auth-pass" type="${state.showPass ? 'text' : 'password'}" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="At least 6 characters" value="${esc(state.authDraftPass || '')}">
                            <button type="button" class="pass-toggle" data-a="toggle-pass" aria-label="${state.showPass ? 'Hide password' : 'Show password'}">${ico(state.showPass ? 'eyeOff' : 'eye', 17)}</button>
                        </div>
                        ${fe.password ? `<div class="field-err">${esc(fe.password)}</div>` : ''}
                    </div>
                    <button class="btn btn-primary" type="submit" ${state.authLoading ? 'disabled' : ''}>${btnLabel}</button>
                </form>
                <div class="auth-divider">or</div>
                <button class="btn auth-guest" type="button" data-a="guest-mode">${ico('wallet', 15)} Continue without account (offline)</button>
                <div style="text-align:center;margin-top:12px">
                    <button class="btn btn-ghost btn-sm" type="button" data-a="theme">${isDark() ? ico('sun', 14) + ' Light mode' : ico('moon', 14) + ' Dark mode'}</button>
                </div>
            </div>
        </div>`;
    }

    // ----- Main Views -----

    const Views = {
        home() {
            const sum = S().calculateMonthlySummary(S().monthKey(0));
            const h = S().calculateHealthScore(S().monthKey(0));
            const tot = S().calculateTotalBalancePaise();
            const accounts = S().listAccounts();
            const accColors = ['#3CB385', '#E5A84B', '#7DA8C4', '#9B82C4'];
            const recent = S().listEntries().slice(0, 5);
            const sumPosBal = accounts.reduce((s, a) => s + Math.max(0, S().calculateAccountBalancePaise(a.id)), 0);

            const lastBackup = S().getMeta(LAST_BACKUP_META_KEY);
            const showBackupRemind = S().listEntries().length > 0 && (!lastBackup || (Date.now() - new Date(lastBackup).getTime()) > 30 * 86400000);
            const remindHtml = showBackupRemind
                ? `<div class="banner-remind noprint"><span>Monthly backup reminder: export a JSON copy of your data.</span><button class="btn btn-sm" type="button" data-a="backup">Backup</button></div>`
                : '';

            const hero = `<section class="hero-card">
                <div class="hero-top">
                    <div>
                        <div class="hero-label">Total liquid balance</div>
                        <div class="hero-amount num">${inr(tot)}</div>
                        <div class="hero-delta num">${sum.netPaise >= 0 ? 'Net surplus +' + inr(sum.netPaise) : 'Net outflow ' + inr(sum.netPaise)} this month</div>
                    </div>
                    <div class="hero-actions">
                        <button class="hero-btn" type="button" data-a="tab:add">${ico('plus', 14)} Add</button>
                        <button class="hero-btn" type="button" data-a="jump:accounts">${ico('swap', 14)} Move</button>
                    </div>
                </div>
                <div class="hero-bar">${accounts.slice(0, 3).map((a, i) => {
                    const bal = Math.max(0, S().calculateAccountBalancePaise(a.id));
                    const w = sumPosBal > 0 ? Math.max(4, (bal / sumPosBal) * 100) : 33;
                    return `<span style="width:${w}%;background:${accColors[i % accColors.length]}"></span>`;
                }).join('')}</div>
                <div class="acc-strip">
                    ${accounts.slice(0, 3).map((a, i) => `<div class="acc-item"><small><span class="dot" style="background:${accColors[i % accColors.length]}"></span>${esc(a.name)}</small><b class="num">${inr(S().calculateAccountBalancePaise(a.id))}</b></div>`).join('')}
                </div>
            </section>`;

            const kpis = `<section class="kpi-grid">
                <div class="kpi">
                    <div class="kpi-label"><span>Spent</span>${ico('arrowUpRight', 15)}</div>
                    <div class="kpi-val num">${inr(sum.spentPaise)}</div>
                    <div class="kpi-sub">${sum.incomePaise ? Math.round((sum.spentPaise / sum.incomePaise) * 100) + '% of income' : 'This month'}</div>
                </div>
                <div class="kpi">
                    <div class="kpi-label"><span>Earned</span>${ico('arrowDownLeft', 15)}</div>
                    <div class="kpi-val num good">${inr(sum.incomePaise)}</div>
                    <div class="kpi-sub">${monthName(0).split(' ')[0]} inflow</div>
                </div>
                <div class="kpi">
                    <div class="kpi-label"><span>Saved & Invested</span>${ico('save', 15)}</div>
                    <div class="kpi-val num">${inr(sum.totalSavedPaise)}</div>
                    <div class="kpi-sub">${sum.incomePaise ? sum.savingsRate + '% savings rate' : 'No income yet'}</div>
                </div>
                <div class="kpi kpi-health">
                    ${healthRing(h)}
                    <div>
                        <div class="kpi-label">Health</div>
                        <div class="kpi-sub" style="margin-top:2px;font-weight:600;color:var(--ink)">${h >= 75 ? 'On track' : h >= 50 ? 'Watch wants' : 'Tight month'}</div>
                        <div class="kpi-sub">Out of 100</div>
                    </div>
                </div>
            </section>`;

            return remindHtml + hero + kpis + `<div class="two-col">
                <section class="card">
                    <div class="card-head"><span class="card-title">Monthly Budget</span><button class="card-link" type="button" data-a="jump:settings">Adjust</button></div>
                    ${budgetBars(sum)}
                </section>
                <section class="card">
                    <div class="card-head"><span class="card-title">Recent Activity</span><button class="card-link" type="button" data-a="tab:history">See all</button></div>
                    ${recent.length ? recent.map(txRow).join('') : `<div class="empty-state">No entries yet. Tap Add to record your first entry.</div>`}
                </section>
            </div>`;
        },

        add() {
            const f = state.form;
            const editing = f.editId ? S().getEntry(f.editId) : null;
            const accounts = S().listAccounts();
            if (!accounts.some(a => a.id === f.accountId) && accounts[0]) {
                f.accountId = accounts[0].id;
            }
            const cats = f.type === 'income' ? INCOME_CATS
                : f.type === 'invest' ? ['Investment']
                : f.type === 'save' ? ['Savings']
                : EXPENSE_CATS;
            if (!cats.includes(f.cat)) f.cat = cats[0];

            const goals = (f.type === 'save' || f.type === 'invest') ? S().listGoals() : [];

            const typeSeg = `<div class="seg">
                ${[['expense', 'Spent'], ['income', 'Got'], ['save', 'Saved'], ['invest', 'Invested']].map(([k, l]) =>
                    `<button type="button" class="${f.type === k ? 'on' : ''}" data-a="set:type:${k}">${l}</button>`
                ).join('')}
            </div>`;

            const goalSelect = goals.length
                ? `<div class="field"><label class="fl" for="goal-link">Link to goal (optional)</label><select id="goal-link"><option value="">No goal</option>${goals.map(g => `<option value="${esc(g.id)}" ${f.goalId === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>`
                : '';

            return `<section class="card">
                ${typeSeg}
                <div class="amt-box">
                    <span>₹</span>
                    <input id="amt" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0" value="${editing ? (editing.amountPaise / 100) : ''}" aria-label="Amount in rupees">
                </div>
                <div class="quick-amts">
                    ${[100, 250, 500, 1000, 2000].map(v => `<button type="button" data-a="addamt:${v}">+₹${v.toLocaleString('en-IN')}</button>`).join('')}
                </div>
                <div class="field">
                    <label class="fl">Category</label>
                    <div class="chips">${cats.map(c => `<button type="button" class="chip ${f.cat === c ? 'on' : ''}" data-a="set:cat:${c}">${ico(catIcon(c), 14)}${c}</button>`).join('')}</div>
                </div>
                <div class="field">
                    <label class="fl">Account</label>
                    <div class="chips">${accounts.map(a => `<button type="button" class="chip ${f.accountId === a.id ? 'on' : ''}" data-a="set:accountId:${esc(a.id)}">${esc(a.name)} <small class="num">${inr(S().calculateAccountBalancePaise(a.id))}</small></button>`).join('')}</div>
                </div>
                ${goalSelect}
                <div class="row-2">
                    <div class="field"><label class="fl" for="note">Note</label><input id="note" placeholder="e.g. Canteen lunch" value="${editing ? esc(editing.note) : ''}"></div>
                    <div class="field"><label class="fl" for="date">Date</label><input id="date" type="date" value="${editing ? esc(editing.date) : S().localDateString()}"></div>
                </div>
                <button class="btn btn-primary" type="button" data-a="save">${ico('check', 16)} ${editing ? 'Update entry' : 'Save entry'}</button>
                ${editing ? `<button class="btn btn-ghost" style="width:100%;margin-top:8px" type="button" data-a="cancel-edit">Cancel edit</button>` : ''}
            </section>`;
        },

        history() {
            const all = S().listEntries();
            const counts = { all: all.length, expense: 0, income: 0, save: 0, invest: 0, transfer: 0, loan: 0 };
            all.forEach(e => {
                if (e.type === 'lend' || e.type === 'borrow' || e.type === 'repay') counts.loan++;
                else if (counts[e.type] !== undefined) counts[e.type]++;
            });
            return `<div class="search-wrap">
                ${ico('search', 16)}
                <input id="q" placeholder="Search notes, categories, or accounts…" value="${esc(state.q)}">
                ${state.q ? `<button class="search-clear" type="button" data-a="clear-q" aria-label="Clear search">${ico('x', 13)}</button>` : ''}
            </div>
            <div class="chips">${[
                ['all', 'All'], ['expense', 'Spent'], ['income', 'Got'],
                ['save', 'Saved'], ['invest', 'Invested'], ['transfer', 'Transfers'], ['loan', 'Loans']
            ].map(([k, l]) => `<button type="button" class="chip ${state.kind === k ? 'on' : ''}" data-a="kind:${k}">${l} <small>${counts[k]}</small></button>`).join('')}</div>
            <div id="hist-body">${renderHistoryBody()}</div>`;
        },

        review() {
            const seg = `<div class="seg" style="max-width:260px">
                <button type="button" class="${state.sub !== 'year' ? 'on' : ''}" data-a="sub:">Monthly</button>
                <button type="button" class="${state.sub === 'year' ? 'on' : ''}" data-a="sub:year">12 Months</button>
            </div>`;
            return seg + (state.sub === 'year' ? renderYearView() : renderMonthView()) + renderExportBox();
        },

        more() {
            if (state.sub) {
                return `<button class="btn btn-sm noprint" type="button" data-a="sub:" style="margin-bottom:14px">${ico('back', 15)} Back to More</button>`
                    + (MoreViews[state.sub] ? MoreViews[state.sub]() : '');
            }
            const accounts = S().listAccounts();
            const goals = S().listGoals();
            const people = S().listPeople();
            const netDebtPaise = people.reduce((s, p) => s + S().calculatePersonBalancePaise(p.id), 0);
            const activeRec = S().listRecurring().filter(r => r.isActive);
            const recSumPaise = activeRec.reduce((s, r) => s + (r.amountPaise || 0), 0);
            const tiles = [
                ['accounts', 'wallet', '', 'Accounts & Transfers', `${inr(S().calculateTotalBalancePaise())} across ${accounts.length} accounts`],
                ['goals', 'target', 'gold', 'Savings Goals', `${goals.length} active goal${goals.length === 1 ? '' : 's'}`],
                ['debts', 'users', 'warm', 'Lent & Borrowed', netDebtPaise === 0 ? 'All settled' : (netDebtPaise > 0 ? `Net +${inr(netDebtPaise)} owed` : `Net ${inr(netDebtPaise)}`)],
                ['recurring', 'repeat', '', 'Recurring', `${inr(recSumPaise)}/mo · ${activeRec.length} active`],
                ['advice', 'trend', 'gold', 'SIP & Saving Guide', 'Interactive projection'],
                ['chat', 'chat', '', 'Ask the Advisor', 'Summary-based guidance'],
                ['import', 'upload', 'warm', 'Import Statement', 'Local CSV mapping & preview'],
                ['settings', 'settings', '', 'Settings & Backup', 'Budgets, JSON, CSV & sync']
            ];
            return `<div class="hub-grid">${tiles.map(([k, ic, tone, title, sub]) =>
                `<button type="button" class="hub-tile" data-a="sub:${k}">
                    <div class="hub-ico ${tone}">${ico(ic, 19)}</div>
                    <div><b>${title}</b><small class="num">${esc(sub)}</small></div>
                </button>`
            ).join('')}</div>`;
        }
    };

    function renderHistoryBody() {
        const needle = state.q.toLowerCase();
        const filtered = S().listEntries().filter(e => {
            if (state.kind === 'loan') {
                if (!['lend', 'borrow', 'repay'].includes(e.type)) return false;
            } else if (state.kind !== 'all' && e.type !== state.kind) {
                return false;
            }
            if (!needle) return true;
            const hay = `${e.note} ${e.category} ${getAccountName(e.accountId)} ${e.toAccountId ? getAccountName(e.toAccountId) : ''} ${e.personId ? getPersonName(e.personId) : ''}`.toLowerCase();
            return hay.includes(needle);
        });

        let tIn = 0, tOut = 0, tSv = 0;
        filtered.forEach(e => {
            if (e.type === 'income') tIn += e.amountPaise;
            else if (e.type === 'expense') tOut += e.amountPaise;
            else if (e.type === 'save' || e.type === 'invest') tSv += e.amountPaise;
        });

        const strip = `<div class="sum-strip">
            <div><small>Inflow</small><b class="num good">+${inr(tIn)}</b></div>
            <div><small>Spent</small><b class="num bad">−${inr(tOut)}</b></div>
            <div><small>Saved / Inv.</small><b class="num">${inr(tSv)}</b></div>
        </div>`;

        if (!filtered.length) return strip + `<div class="card empty-state">No entries match your filter.</div>`;

        const groups = {};
        filtered.forEach(e => { (groups[e.date] = groups[e.date] || []).push(e); });
        const html = Object.entries(groups).map(([date, items]) => {
            // Day total includes income minus expense, save and invest (fixes mock bug where saved/invested showed +₹0)
            let dayNet = 0;
            items.forEach(e => {
                if (e.type === 'income') dayNet += e.amountPaise;
                else if (e.type === 'expense' || e.type === 'save' || e.type === 'invest') dayNet -= e.amountPaise;
            });
            return `<div class="tx-group-title"><span>${shortDate(date)}</span><span class="num">${dayNet >= 0 ? '+' : ''}${inr(dayNet)}</span></div>` + items.map(txRow).join('');
        }).join('');
        return strip + `<section class="card" style="padding-top:10px">${html}</section>`;
    }

    function categoryBreakdown(entries) {
        const map = new Map();
        entries.forEach(e => {
            if (e.type !== 'expense') return;
            map.set(e.category, (map.get(e.category) || 0) + e.amountPaise);
        });
        return [...map.entries()].sort((a, b) => b[1] - a[1]);
    }

    function renderMonthView() {
        const mk = S().monthKey(state.mo);
        const prevMk = S().monthKey(state.mo + 1);
        const sum = S().calculateMonthlySummary(mk);
        const prevSum = S().calculateMonthlySummary(prevMk);
        const mEntries = S().listEntries({ month: mk });
        const pEntries = S().listEntries({ month: prevMk });
        const cats = categoryBreakdown(mEntries);
        const prevCats = categoryBreakdown(pEntries);
        const big = mEntries.filter(e => e.type === 'expense').sort((a, b) => b.amountPaise - a.amountPaise)[0];
        const rise = cats.map(([k, v]) => [k, v - (prevCats.find(x => x[0] === k)?.[1] || 0)]).sort((a, b) => b[1] - a[1])[0];
        const diff = sum.spentPaise - prevSum.spentPaise;

        return `<div class="month-pick noprint">
            <button class="icon-btn" type="button" data-a="mo:1" aria-label="Earlier month">${ico('chevLeft', 16)}</button>
            <b>${monthName(state.mo)}</b>
            <button class="icon-btn" type="button" data-a="mo:-1" ${state.mo ? '' : 'disabled style="opacity:.35;cursor:not-allowed"'} aria-label="Later month">${ico('chevRight', 16)}</button>
        </div>
        <h1 class="printonly">Finance Tracker Report — ${monthName(state.mo)}</h1>`
        + part('Summary', summaryTiles(sum))
        + `<div class="two-col even">
            ${part('Statistics', `
                <section class="card">
                    <div class="card-head"><span class="card-title">Cashflow Trend (6 mo)</span></div>
                    <div class="chart-box"><canvas id="ch-trend"></canvas></div>
                </section>
                <section class="card">
                    <div class="card-head">
                        <span class="card-title">Daily Spending</span>
                        <div class="chips noprint" style="margin:0">${[7, 14, 30].map(n => `<button type="button" class="chip ${state.range === n ? 'on' : ''}" style="padding:4px 9px;font-size:11px" data-a="range:${n}">${n}d</button>`).join('')}</div>
                    </div>
                    <div class="chart-box-sm"><canvas id="ch-daily"></canvas></div>
                    <div id="daily-meta" class="small mute" style="display:flex;justify-content:space-between;margin-top:10px"></div>
                </section>
            `)}
            ${part('Analytics', `
                <section class="card">
                    <div class="card-head"><span class="card-title">Spending by Category</span></div>
                    ${cats.length ? `<div class="donut-layout">
                        <div style="position:relative;height:150px"><canvas id="ch-donut"></canvas></div>
                        <div>${cats.map(([k, v]) => {
                            const pct = sum.spentPaise ? Math.round((v / sum.spentPaise) * 100) : 0;
                            return `<div class="budget-row" style="margin-bottom:9px"><div class="budget-meta"><span style="font-weight:550">${esc(k)}</span><small class="num">${inr(v)} · ${pct}%</small></div><div class="bar" style="height:6px"><i style="width:${pct}%;background:var(--c-spent)"></i></div></div>`;
                        }).join('')}</div>
                    </div>` : `<div class="empty-state">No expenses recorded in ${monthName(state.mo)}.</div>`}
                </section>
                <section class="card">
                    <div class="card-head"><span class="card-title">Key Insights</span></div>
                    <div class="insight-item"><span>vs ${state.mo ? 'previous month' : 'last month'}</span><b class="num ${prevSum.spentPaise && diff > 0 ? 'bad' : 'good'}">${prevSum.spentPaise ? `${inr(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'}` : 'No data'}</b></div>
                    <div class="insight-item"><span>Biggest expense</span><b class="num">${big ? `${esc(big.note || big.category)} · ${inr(big.amountPaise)}` : '—'}</b></div>
                    <div class="insight-item"><span>Biggest rise</span><b class="num warn">${rise && rise[1] > 0 && prevSum.spentPaise ? `${esc(rise[0])} (+${inr(rise[1])})` : '—'}</b></div>
                    <div class="insight-item"><span>10% trim opportunity</span><b class="num good">${cats[0] ? `${esc(cats[0][0])} saves ${inr(Math.round(cats[0][1] * 0.1))}` : '—'}</b></div>
                </section>
                <section class="card">
                    <div class="card-head"><span class="card-title">Spending by Weekday</span></div>
                    <div class="chart-box-sm"><canvas id="ch-week"></canvas></div>
                </section>
                <section class="card">
                    <div class="card-head"><span class="card-title">Budget Status</span><span class="small mute num">Health ${S().calculateHealthScore(mk)}/100</span></div>
                    ${budgetBars(sum)}
                </section>
            `)}
        </div>`;
    }

    function renderYearView() {
        const months = Array.from({ length: 12 }, (_, i) => S().monthKey(i));
        const monthSet = new Set(months);
        const list = S().listEntries().filter(e => monthSet.has(e.date.slice(0, 7)));
        let incomePaise = 0, spentPaise = 0, totalSavedPaise = 0;
        list.forEach(e => {
            if (e.type === 'income') incomePaise += e.amountPaise;
            else if (e.type === 'expense') spentPaise += e.amountPaise;
            else if (e.type === 'save' || e.type === 'invest') totalSavedPaise += e.amountPaise;
        });
        const yearSum = {
            incomePaise, spentPaise, totalSavedPaise,
            savingsRate: incomePaise > 0 ? Math.round((totalSavedPaise / incomePaise) * 100) : 0
        };
        const cats = categoryBreakdown(list);

        return `<h1 class="printonly">Finance Tracker Report — Last 12 Months</h1>`
            + part('Summary', summaryTiles(yearSum))
            + `<div class="two-col even">
                ${part('Statistics', `<section class="card"><div class="card-head"><span class="card-title">12-Month Cashflow Trend</span></div><div class="chart-box"><canvas id="ch-trend"></canvas></div></section>`)}
                ${part('Analytics', `<section class="card"><div class="card-head"><span class="card-title">Top Categories</span></div>
                    ${cats.length ? `<div class="donut-layout"><div style="position:relative;height:150px"><canvas id="ch-donut"></canvas></div><div>${cats.slice(0, 6).map(([k, v]) => {
                        const pct = spentPaise ? Math.round((v / spentPaise) * 100) : 0;
                        return `<div class="budget-row" style="margin-bottom:9px"><div class="budget-meta"><span style="font-weight:550">${esc(k)}</span><small class="num">${inr(v)} · ${pct}%</small></div><div class="bar" style="height:6px"><i style="width:${pct}%;background:var(--c-spent)"></i></div></div>`;
                    }).join('')}</div></div>` : '<div class="empty-state">No expenses yet.</div>'}
                </section>`)}
            </div>`;
    }

    function renderExportBox() {
        return `<section class="card noprint">
            <div class="card-head"><span class="card-title">Export Report</span></div>
            <div class="checks">${Object.keys(state.inc).map(k => `<label><input type="checkbox" data-inc="${k}" ${state.inc[k] ? 'checked' : ''}>${k}</label>`).join('')}</div>
            <div style="display:flex;gap:10px;flex-wrap:wrap">
                <button class="btn btn-primary" style="flex:1;min-width:160px" type="button" data-a="pdf">${ico('printer', 15)} Save as PDF</button>
                <button class="btn" style="flex:1;min-width:160px" type="button" data-a="rcsv">${ico('download', 15)} Export CSV</button>
            </div>
        </section>`;
    }

    // ----- More Sub-Views -----

    const MoreViews = {
        accounts() {
            const accounts = S().listAccounts();
            const opts = accounts.map(a => `<option value="${esc(a.id)}">${esc(a.name)} (${inr(S().calculateAccountBalancePaise(a.id))})</option>`).join('');
            return `<div class="two-col even">
                <section class="card">
                    <div class="card-head"><span class="card-title">Balances</span><span class="small mute num">Total ${inr(S().calculateTotalBalancePaise())}</span></div>
                    ${accounts.map(a => `<div class="lrow">
                        <div><b>${esc(a.name)}</b><div class="small mute num">Opening ${inr(a.openingBalancePaise)}</div></div>
                        <div style="display:flex;align-items:center;gap:8px">
                            <b class="num">${inr(S().calculateAccountBalancePaise(a.id))}</b>
                            <button class="btn btn-sm" type="button" data-a="edit-opening:${esc(a.id)}">Opening</button>
                        </div>
                    </div>`).join('')}
                </section>
                <section class="card">
                    <div class="card-head"><span class="card-title">Transfer between accounts</span></div>
                    <p class="small mute" style="margin-bottom:12px">Internal transfers do not count toward spending or income.</p>
                    <div class="row-2">
                        <div class="field"><label class="fl" for="from">From</label><select id="from">${opts}</select></div>
                        <div class="field"><label class="fl" for="to">To</label><select id="to">${opts}</select></div>
                    </div>
                    <div class="row-2">
                        <div class="field"><label class="fl" for="tamt">Amount (₹)</label><input id="tamt" type="number" min="0.01" step="0.01" placeholder="500"></div>
                        <div class="field"><label class="fl" for="tdate">Date</label><input id="tdate" type="date" value="${S().localDateString()}"></div>
                    </div>
                    <div class="field"><label class="fl" for="tnote">Note (optional)</label><input id="tnote" placeholder="e.g. ATM withdrawal"></div>
                    <button class="btn btn-primary" type="button" data-a="transfer">${ico('swap', 15)} Transfer funds</button>
                </section>
            </div>`;
        },

        goals() {
            const goals = S().listGoals();
            const accounts = S().listAccounts();
            const accOpts = accounts.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
            return `<div class="two-col even">
                <div>${goals.length ? goals.map(g => {
                    const have = S().calculateGoalProgressPaise(g.id);
                    const pct = Math.min(100, Math.round((have / Math.max(1, g.targetPaise)) * 100));
                    const gEntries = S().listEntries().filter(e => e.goalId === g.id && (e.type === 'save' || e.type === 'invest'));
                    return `<section class="card">
                        <div class="card-head"><span class="card-title">${esc(g.name)}</span><span class="small num ${pct >= 100 ? 'good' : 'mute'}">${pct}%</span></div>
                        <div style="font-size:20px;font-weight:750;margin-bottom:8px" class="num">${inr(have)} <span class="small mute" style="font-weight:500">of ${inr(g.targetPaise)}</span></div>
                        <div class="bar" style="height:9px;margin-bottom:12px"><i style="width:${pct}%;background:${pct >= 100 ? 'var(--good)' : 'var(--brand)'}"></i></div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:${gEntries.length ? '10px' : '0'}">
                            <select id="gacc-${esc(g.id)}" style="width:auto;padding:6px 10px;font-size:12px">${accOpts}</select>
                            <button class="btn btn-sm" type="button" data-a="goal:${esc(g.id)}:500">+₹500</button>
                            <button class="btn btn-sm" type="button" data-a="goal:${esc(g.id)}:2000">+₹2,000</button>
                            <button class="btn btn-sm btn-ghost" style="margin-left:auto" type="button" data-a="del-goal:${esc(g.id)}">Remove</button>
                        </div>
                        ${gEntries.slice(0, 3).map(e => `<div class="small mute" style="display:flex;justify-content:space-between;padding:4px 0;border-top:1px solid var(--line)"><span>${shortDate(e.date)} · ${esc(e.note || e.category)}</span><span class="num">${inr(e.amountPaise)}</span></div>`).join('')}
                    </section>`;
                }).join('') : `<section class="card empty-state">No savings goals yet. Create one to track progress from real Save/Invest entries.</section>`}</div>
                <section class="card">
                    <div class="card-head"><span class="card-title">Create new goal</span></div>
                    <div class="field"><label class="fl" for="gn">Goal name</label><input id="gn" placeholder="e.g. Emergency fund"></div>
                    <div class="field"><label class="fl" for="gt">Target amount (₹)</label><input id="gt" type="number" min="1" placeholder="30000"></div>
                    <button class="btn btn-primary" type="button" data-a="newgoal">${ico('plus', 15)} Add goal</button>
                </section>
            </div>`;
        },

        debts() {
            const people = S().listPeople();
            const accounts = S().listAccounts();
            const accOpts = accounts.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
            let lentPaise = 0, owedPaise = 0;
            people.forEach(p => {
                const bal = S().calculatePersonBalancePaise(p.id);
                if (bal > 0) lentPaise += bal;
                else if (bal < 0) owedPaise += -bal;
            });
            return `<div class="sum-strip" style="margin-bottom:14px">
                <div><small>Owed to you</small><b class="num good">${inr(lentPaise)}</b></div>
                <div><small>You owe</small><b class="num bad">${inr(owedPaise)}</b></div>
                <div><small>Net position</small><b class="num">${lentPaise - owedPaise >= 0 ? '+' : ''}${inr(lentPaise - owedPaise)}</b></div>
            </div>
            <div class="two-col even">
                <section class="card">
                    <div class="card-head"><span class="card-title">Open Balances</span></div>
                    ${people.length ? people.map(p => {
                        const bal = S().calculatePersonBalancePaise(p.id);
                        return `<div class="lrow" style="flex-wrap:wrap">
                            <div><b>${esc(p.name)}</b><div class="small mute">${bal === 0 ? 'settled' : bal > 0 ? 'owes you' : 'you owe'}</div></div>
                            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                                <b class="num ${bal > 0 ? 'good' : bal < 0 ? 'bad' : 'mute'}">${inr(Math.abs(bal))}</b>
                                ${bal !== 0 ? `<button class="btn btn-sm" type="button" data-a="repay:${esc(p.id)}">Part repay</button><button class="btn btn-sm" type="button" data-a="settle:${esc(p.id)}">Settle</button>` : ''}
                            </div>
                        </div>`;
                    }).join('') : '<div class="empty-state">All settled up.</div>'}
                </section>
                <section class="card">
                    <div class="card-head"><span class="card-title">Record Loan</span></div>
                    <p class="small mute" style="margin-bottom:12px">Loans and repayments do not count as spending or income.</p>
                    <div class="field"><label class="fl" for="who">Person</label><input id="who" placeholder="Name"></div>
                    <div class="row-2">
                        <div class="field"><label class="fl" for="damt">Amount (₹)</label><input id="damt" type="number" min="1" step="0.01" placeholder="500"></div>
                        <div class="field"><label class="fl" for="dir">Type</label><select id="dir"><option value="lend">I lent</option><option value="borrow">I borrowed</option></select></div>
                    </div>
                    <div class="row-2">
                        <div class="field"><label class="fl" for="dacc">Account</label><select id="dacc">${accOpts}</select></div>
                        <div class="field"><label class="fl" for="ddate">Date</label><input id="ddate" type="date" value="${S().localDateString()}"></div>
                    </div>
                    <button class="btn btn-primary" type="button" data-a="newdebt">${ico('plus', 15)} Add record</button>
                </section>
            </div>`;
        },

        recurring() {
            const list = S().listRecurring();
            const active = list.filter(r => r.isActive);
            const editRec = state.recEditId ? list.find(r => r.id === state.recEditId) : null;
            const accounts = S().listAccounts();
            const accOpts = accounts.map(a => `<option value="${esc(a.id)}" ${editRec && editRec.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
            return `<div class="two-col even">
                <section class="card">
                    <div class="card-head"><span class="card-title">Recurring Payments</span><span class="small mute num">${inr(active.reduce((s, r) => s + (r.amountPaise || 0), 0))}/mo active</span></div>
                    ${list.length ? list.map(r => `<div class="lrow" style="flex-wrap:wrap">
                        <div><b style="${r.isActive ? '' : 'opacity:.5'}">${esc(r.name)}</b><div class="small mute">${inr(r.amountPaise)} · ${esc(r.frequency || 'monthly')} · Next ${esc(r.nextDue || '')}${r.isActive ? '' : ' · Paused'}</div></div>
                        <div style="display:flex;gap:6px">
                            <button class="btn btn-sm" type="button" data-a="rec-toggle:${esc(r.id)}">${r.isActive ? 'Pause' : 'Resume'}</button>
                            <button class="btn btn-sm" type="button" data-a="rec-edit:${esc(r.id)}">Edit</button>
                            <button class="btn btn-sm btn-danger" type="button" data-a="rec-del:${esc(r.id)}">Delete</button>
                        </div>
                    </div>`).join('') : '<div class="empty-state">No recurring payments yet.</div>'}
                </section>
                <section class="card">
                    <div class="card-head"><span class="card-title">${editRec ? 'Edit recurring' : 'Add recurring'}</span></div>
                    <div class="field"><label class="fl" for="rn">Name</label><input id="rn" placeholder="e.g. Mobile recharge" value="${editRec ? esc(editRec.name) : ''}"></div>
                    <div class="row-2">
                        <div class="field"><label class="fl" for="ramt">Amount (₹)</label><input id="ramt" type="number" min="1" step="0.01" value="${editRec ? (editRec.amountPaise / 100) : ''}" placeholder="499"></div>
                        <div class="field"><label class="fl" for="rfreq">Frequency</label><select id="rfreq">
                            ${['monthly', 'weekly', 'biweekly', 'quarterly', 'yearly', 'daily'].map(fq => `<option value="${fq}" ${editRec && editRec.frequency === fq ? 'selected' : ''}>${fq}</option>`).join('')}
                        </select></div>
                    </div>
                    <div class="row-2">
                        <div class="field"><label class="fl" for="rcat">Category</label><select id="rcat">
                            ${EXPENSE_CATS.concat(INCOME_CATS).filter((v, i, a) => a.indexOf(v) === i).map(c => `<option value="${c}" ${editRec && editRec.category === c ? 'selected' : ''}>${c}</option>`).join('')}
                        </select></div>
                        <div class="field"><label class="fl" for="racc">Account</label><select id="racc">${accOpts}</select></div>
                    </div>
                    <div class="row-2">
                        <div class="field"><label class="fl" for="rtype">Type</label><select id="rtype">
                            <option value="expense" ${!editRec || editRec.transactionType !== 'income' ? 'selected' : ''}>Expense</option>
                            <option value="income" ${editRec && editRec.transactionType === 'income' ? 'selected' : ''}>Income</option>
                        </select></div>
                        <div class="field"><label class="fl" for="rstart">Start date</label><input id="rstart" type="date" value="${editRec ? esc(editRec.startDate || editRec.nextDue) : S().localDateString()}"></div>
                    </div>
                    <button class="btn btn-primary" type="button" data-a="rec-save">${ico('check', 15)} ${editRec ? 'Update recurring' : 'Add recurring'}</button>
                    ${editRec ? `<button class="btn btn-ghost" style="width:100%;margin-top:8px" type="button" data-a="rec-cancel">Cancel</button>` : ''}
                </section>
            </div>`;
        },

        advice() {
            const fullMonth = hasFullMonthData();
            const prevSum = S().calculateMonthlySummary(S().monthKey(1));
            const curSum = S().calculateMonthlySummary(S().monthKey(0));
            const refSum = prevSum.entryCount > 0 ? prevSum : curSum;
            const leftoverPaise = Math.max(0, refSum.incomePaise - refSum.spentPaise);
            const monthlyNeedPaise = Math.max(100000, refSum.spentPaise);
            const efTargetPaise = monthlyNeedPaise * 3;
            const efGoals = S().listGoals().filter(g => g.name.toLowerCase().includes('emergency'));
            const efGoal = efGoals[0];
            const efHavePaise = efGoal ? S().calculateGoalProgressPaise(efGoal.id) : 0;
            const efPct = efTargetPaise > 0 ? Math.min(100, Math.round((efHavePaise / efTargetPaise) * 100)) : 0;

            const { amt, yrs, rate } = state.sip;
            const { invested, gain, fv } = computeSip(amt, yrs, rate);

            return `<div class="banner-remind"><span><b>Education, not investment advice.</b> No specific share or fund is recommended here.</span></div>
            <div class="two-col even">
                <div>
                    <section class="card">
                        <div class="card-head"><span class="card-title">Priority Order</span></div>
                        <div class="insight-item"><span>1. Clear costly debt</span><b>High-interest first</b></div>
                        <div class="insight-item"><span>2. Emergency fund (3–6 mo)</span><b class="num">${efPct}% built (${inr(efHavePaise)} / ${inr(efTargetPaise)})</b></div>
                        <div class="insight-item"><span>3. Consistent SIP from leftover</span><b class="num ${fullMonth ? 'good' : 'mute'}">${fullMonth ? inr(leftoverPaise) + ' left/mo' : 'Needs 1 full month of data'}</b></div>
                    </section>
                    <section class="card">
                        <div class="card-head"><span class="card-title">SIP Calculator</span></div>
                        <div class="field">
                            <div class="slider-head"><span>Monthly investment</span><b class="num" id="sip-amt-lbl">${inrR(amt)}</b></div>
                            <input id="sip-amt" type="range" min="500" max="25000" step="500" value="${amt}">
                        </div>
                        <div class="field">
                            <div class="slider-head"><span>Duration</span><b class="num" id="sip-yrs-lbl">${yrs} years</b></div>
                            <input id="sip-yrs" type="range" min="1" max="25" step="1" value="${yrs}">
                        </div>
                        <div class="field">
                            <div class="slider-head"><span>Assumed annual return</span><b class="num" id="sip-rate-lbl">${rate}%</b></div>
                            <input id="sip-rate" type="range" min="4" max="18" step="0.5" value="${rate}">
                        </div>
                        <p class="small mute">Assumed return you can change — illustrative estimate only, never a guarantee.</p>
                    </section>
                </div>
                <section class="card">
                    <div class="card-head"><span class="card-title">Projected Growth</span></div>
                    <div class="sum-strip">
                        <div><small>Invested</small><b class="num" id="sip-inv">${inrR(invested)}</b></div>
                        <div><small>Est. Returns</small><b class="num good" id="sip-gain">${inrR(gain)}</b></div>
                        <div><small>Total Value</small><b class="num" id="sip-fv">${inrR(fv)}</b></div>
                    </div>
                    <div class="chart-box"><canvas id="ch-sip"></canvas></div>
                </section>
            </div>`;
        },

        chat() {
            const prompts = ['Where did my money go?', 'How is my budget?', 'What is my savings rate?', 'Biggest expense?'];
            return `<section class="card">
                <div class="card-head"><span class="card-title">Money Advisor</span><span class="small mute">Education, not investment advice</span></div>
                <div class="chips">${prompts.map(p => `<button type="button" class="chip" data-a="quick-chat:${esc(p)}">${esc(p)}</button>`).join('')}</div>
                <div class="chat-log" id="chat-log">
                    ${state.chat.map(m => `<div class="bubble ${m.role}">${m.tag ? `<div class="small mute" style="font-size:10.5px;margin-bottom:2px;font-weight:700">${esc(m.tag)}</div>` : ''}${esc(m.text)}</div>`).join('')}
                </div>
                <form class="chat-form" id="chat-form">
                    <input id="chat-msg" placeholder="Ask about your finances…" autocomplete="off">
                    <button class="btn btn-primary" style="width:auto;padding:0 16px" type="submit" aria-label="Send">${ico('send', 15)}</button>
                </form>
            </section>`;
        },

        import() {
            const ci = state.csvImport;
            let body = '';
            if (ci) {
                const hdrOpts = (sel) => ci.headers.map((h, i) => `<option value="${i}" ${Number(sel) === i ? 'selected' : ''}>${esc(h)}</option>`).join('');
                const dupCount = ci.rows.filter(r => r.isDuplicate).length;
                body = `<div class="row-2" style="margin-top:12px">
                    <div class="field"><label class="fl" for="csv-bank">Bank / format name</label><input id="csv-bank" value="${esc(ci.bankName)}" placeholder="e.g. My Bank"></div>
                    <div class="field"><label class="fl" for="csv-acc">Import into account</label><select id="csv-acc">${S().listAccounts().map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></div>
                </div>
                <div class="row-2">
                    <div class="field"><label class="fl" for="map-date">Date column</label><select id="map-date">${hdrOpts(ci.map.date)}</select></div>
                    <div class="field"><label class="fl" for="map-amt">Amount column</label><select id="map-amt">${hdrOpts(ci.map.amount)}</select></div>
                </div>
                <div class="row-2">
                    <div class="field"><label class="fl" for="map-note">Note / description</label><select id="map-note">${hdrOpts(ci.map.note)}</select></div>
                    <div class="field"><label class="fl" for="map-type">Type (optional)</label><select id="map-type"><option value="-1">Infer from sign</option>${hdrOpts(ci.map.type)}</select></div>
                </div>
                <p class="small mute" style="margin-bottom:10px">${ci.rows.length} rows parsed · ${dupCount} likely duplicate${dupCount === 1 ? '' : 's'} unchecked.</p>
                <div class="table-wrap" style="margin-bottom:12px"><table>
                    <thead><tr><th>Import</th><th>Date</th><th>Amount</th><th>Note</th><th>Status</th></tr></thead>
                    <tbody>${ci.rows.slice(0, 50).map((r, i) => `<tr>
                        <td><input type="checkbox" data-csv-row="${i}" ${ci.selected.has(i) ? 'checked' : ''} style="width:16px;height:16px"></td>
                        <td>${esc(r.date)}</td>
                        <td class="num">${inrR(Math.abs(r.amount))}</td>
                        <td>${esc(r.note)}</td>
                        <td>${r.isDuplicate ? '<span class="warn">Duplicate</span>' : '<span class="good">New</span>'}</td>
                    </tr>`).join('')}</tbody>
                </table></div>
                <div style="display:flex;gap:8px">
                    <button class="btn btn-primary" type="button" data-a="csv-import-confirm">Import selected (${ci.selected.size})</button>
                    <button class="btn" type="button" data-a="csv-import-clear">Clear</button>
                </div>`;
            }
            return `<section class="card">
                <div class="card-head"><span class="card-title">Import Bank Statement (CSV)</span></div>
                <label class="dropzone" for="csv-file">
                    <div style="color:var(--brand);margin-bottom:6px">${ico('upload', 26)}</div>
                    <b style="display:block;font-size:14px">Choose a CSV file to preview</b>
                    <span class="small mute">Processed locally in your browser; nothing leaves your device.</span>
                    <input type="file" id="csv-file" accept=".csv" style="display:none">
                </label>
                <div id="csv-prev">${body}</div>
            </section>`;
        },

        settings() {
            const b = S().getBudgetRecord();
            const sync = getSyncStatus();
            const loggedIn = typeof global.getAuthToken === 'function' && Boolean(global.getAuthToken());
            const previewHtml = state.restorePreview
                ? `<div class="card" style="margin-top:12px;background:var(--bg-subtle)">
                    <div class="small" style="margin-bottom:8px"><b>Restore preview:</b> ${state.restorePreview.counts.entries} entries, ${state.restorePreview.counts.accounts} accounts, ${state.restorePreview.counts.goals} goals, ${state.restorePreview.counts.recurring} recurring.</div>
                    <div style="display:flex;gap:8px">
                        <button class="btn btn-primary btn-sm" type="button" data-a="restore-confirm">Restore backup</button>
                        <button class="btn btn-sm" type="button" data-a="restore-cancel">Cancel</button>
                    </div>
                </div>`
                : '';

            return `<div class="two-col even">
                <section class="card">
                    <div class="card-head"><span class="card-title">Monthly Budget Targets</span><span class="small mute num">Total ${inr(b.totalPaise)}</span></div>
                    <div class="field"><label class="fl" for="b-needs">Needs (₹)</label><input id="b-needs" type="number" min="1" value="${b.needsPaise / 100}"></div>
                    <div class="field"><label class="fl" for="b-wants">Wants (₹)</label><input id="b-wants" type="number" min="1" value="${b.wantsPaise / 100}"></div>
                    <div class="field"><label class="fl" for="b-savings">Savings (₹)</label><input id="b-savings" type="number" min="1" value="${b.savingsPaise / 100}"></div>
                    <button class="btn btn-primary" type="button" data-a="budget">Save budget targets</button>
                </section>
                <section class="card">
                    <div class="card-head"><span class="card-title">Data & Backup</span></div>
                    <div class="lrow">
                        <span>Cloud sync</span>
                        <div style="display:flex;align-items:center;gap:8px">
                            <b class="small ${sync.cls === 'offline' ? 'warn' : 'good'}">${esc(sync.label)}</b>
                            ${loggedIn ? `<button class="btn btn-sm" type="button" data-a="sync-now">Sync</button>` : `<button class="btn btn-sm" type="button" data-a="open-auth">Sign in to sync</button>`}
                        </div>
                    </div>
                    <div class="lrow"><span>Full backup</span><button class="btn btn-sm" type="button" data-a="backup">${ico('download', 13)} JSON</button></div>
                    <div class="lrow"><span>Restore backup</span><label class="btn btn-sm" for="restore-file" style="cursor:pointer">${ico('upload', 13)} Restore<input type="file" id="restore-file" accept=".json" style="display:none"></label></div>
                    <div class="lrow"><span>All entries</span><button class="btn btn-sm" type="button" data-a="csv">${ico('download', 13)} CSV</button></div>
                    <div class="lrow"><span>Appearance</span><button class="btn btn-sm" type="button" data-a="theme">${isDark() ? ico('sun', 13) + ' Light' : ico('moon', 13) + ' Dark'}</button></div>
                    <div class="lrow"><span>Walkthrough</span><button class="btn btn-sm" type="button" data-a="tour">? Take tour</button></div>
                    ${loggedIn ? `<div class="lrow"><span>Account</span><button class="btn btn-sm btn-danger" type="button" data-a="logout">${ico('logout', 13)} Log out</button></div>` : ''}
                    ${previewHtml}
                </section>
            </div>`;
        }
    };

    // ----- Local Basic Advisor Reply -----

    function buildBasicAdvisorReply(question) {
        const s = String(question || '').toLowerCase();
        const mk = S().monthKey(0);
        const sum = S().calculateMonthlySummary(mk);
        const b = S().getBudgetRecord();
        const entries = S().listEntries({ month: mk, type: 'expense' });
        const cats = categoryBreakdown(entries);

        if (s.includes('big') || s.includes('largest')) {
            const big = entries.sort((a, b2) => b2.amountPaise - a.amountPaise)[0];
            return big ? `Your largest expense this month is ${big.note || big.category} at ${inr(big.amountPaise)} (${big.category}).` : 'No expenses recorded yet this month.';
        }
        if (s.includes('rate') || s.includes('sav')) {
            return sum.incomePaise
                ? `You've saved or invested ${inr(sum.totalSavedPaise)} this month — a ${sum.savingsRate}% savings rate against your ${inr(b.savingsPaise)} target.`
                : `You've saved ${inr(sum.totalSavedPaise)} this month.`;
        }
        if (s.includes('budget') || s.includes('left')) {
            const nr = b.needsPaise - sum.needsPaise;
            const wr = b.wantsPaise - sum.wantsPaise;
            return `Health score is ${S().calculateHealthScore(mk)}/100. Needs: ${nr >= 0 ? inr(nr) + ' left' : inr(-nr) + ' over'}. Wants: ${wr >= 0 ? inr(wr) + ' left' : inr(-wr) + ' over'}.`;
        }
        if (cats[0]) {
            const pct = sum.spentPaise ? Math.round((cats[0][1] / sum.spentPaise) * 100) : 0;
            return `You've spent ${inr(sum.spentPaise)} so far in ${monthName(0)}. Top category is ${cats[0][0]} at ${inr(cats[0][1])} (${pct}%). Trimming it by 10% frees up ${inr(Math.round(cats[0][1] * 0.1))}.`;
        }
        return `You currently have ${inr(S().calculateTotalBalancePaise())} across your accounts. Education, not investment advice.`;
    }

    // Send ONLY summary numbers (no raw notes or personal data) to server advisor endpoint
    async function askAdvisor(question) {
        state.chat.push({ role: 'user', text: question });
        render();
        const log = $('#chat-log');
        if (log) log.scrollTop = log.scrollHeight;

        const mk = S().monthKey(0);
        const sum = S().calculateMonthlySummary(mk);
        const b = S().getBudgetRecord();
        const summaryPayload = {
            month: mk,
            income: S().fromPaise(sum.incomePaise),
            spent: S().fromPaise(sum.spentPaise),
            saved: S().fromPaise(sum.totalSavedPaise),
            needsBudget: S().fromPaise(b.needsPaise),
            wantsBudget: S().fromPaise(b.wantsPaise),
            savingsBudget: S().fromPaise(b.savingsPaise),
            healthScore: S().calculateHealthScore(mk)
        };

        try {
            const token = typeof global.getAuthToken === 'function' ? global.getAuthToken() : null;
            if (!navigator.onLine || !token) throw new Error('offline');
            const res = await fetch('/api/ai/chat', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ message: question, summary: summaryPayload })
            });
            const data = await res.json();
            if (!res.ok || !data.reply) throw new Error('fallback');
            state.chat.push({
                role: 'bot',
                tag: data.mode === 'basic' ? 'Basic reply' : 'Advisor',
                text: data.reply
            });
        } catch (err) {
            state.chat.push({
                role: 'bot',
                tag: 'Basic reply',
                text: buildBasicAdvisorReply(question)
            });
        }

        render();
        const logAfter = $('#chat-log');
        if (logAfter) logAfter.scrollTop = logAfter.scrollHeight;
    }

    // ----- Main Render -----

    function render() {
        const loggedIn = typeof global.isLoggedIn === 'function' ? global.isLoggedIn() : false;
        const guest = !loggedIn && isGuestMode();
        const user = loggedIn && typeof global.getCurrentUser === 'function' ? global.getCurrentUser() : null;
        const app = $('#app');
        const nav = $('#nav');
        if (!app || !nav) return;

        if (state.forceAuth || (!loggedIn && !guest)) {
            if (global.FinanceCharts) global.FinanceCharts.destroy();
            renderAuthScreen();
            return;
        }

        nav.classList.remove('hidden');

        const titles = {
            home: ['Finance Tracker', `${monthName(0)} snapshot`],
            add: [state.form.editId ? 'Edit entry' : 'Quick add', 'Log income, spending, or savings'],
            history: ['History', `${S().listEntries().length} total entries recorded`],
            review: ['Review', state.sub === 'year' ? 'Last 12 months overview' : `${monthName(state.mo)} report`],
            more: [state.sub ? ({
                accounts: 'Accounts',
                goals: 'Savings Goals',
                debts: 'Lent & Borrowed',
                recurring: 'Recurring',
                advice: 'Saving & SIP Guide',
                chat: 'Advisor',
                import: 'Import CSV',
                settings: 'Settings'
            }[state.sub] || 'More') : 'More', 'Tools, planning, and data']
        };
        const [title, sub] = titles[state.tab] || titles.home;
        const sync = getSyncStatus();

        nav.innerHTML = `
            <div class="nav-brand">
                <div class="nav-logo">₹</div>
                <div><b>Finance Tracker</b><small>Personal Ledger</small></div>
            </div>
            ${[['home', 'home', 'Home'], ['history', 'history', 'History']].map(([k, ic, l]) =>
                `<button type="button" class="${state.tab === k ? 'on' : ''}" data-a="tab:${k}">${ico(ic, 19)}<span>${l}</span></button>`
            ).join('')}
            <button type="button" class="add-btn" data-a="tab:add" aria-label="Add entry"><span class="fab">${ico('plus', 21)}</span><span class="lbl">Quick Add</span></button>
            ${[['review', 'review', 'Review'], ['more', 'more', 'More']].map(([k, ic, l]) =>
                `<button type="button" class="${state.tab === k ? 'on' : ''}" data-a="tab:${k}">${ico(ic, 19)}<span>${l}</span></button>`
            ).join('')}
            <div class="nav-balance"><small>Total Balance</small><b class="num">${inr(S().calculateTotalBalancePaise())}</b></div>
            <div class="nav-account">
                ${loggedIn
                    ? `<div class="acct-info"><b>${esc(user?.name || 'Account')}</b><small>${esc(user?.email || 'Synced')}</small></div>
                       <button type="button" class="acct-btn" data-a="logout" aria-label="Log out">${ico('logout', 13)} Logout</button>`
                    : `<button type="button" class="acct-signin" data-a="open-auth">${ico('cloud', 14)} Sign in to sync</button>`
                }
            </div>
            <div class="nav-hint"><span>Quick add</span><span class="kbd">A</span></div>
        `;

        const updateBanner = state.updateReady
            ? `<div class="banner-update noprint"><span>New version ready</span><button type="button" data-a="sw-reload">Reload</button></div>`
            : '';

        const headerAction = loggedIn
            ? `<span class="pill-status ${sync.cls}" id="sync-badge">${esc(sync.label)}</span>`
            : `<button class="pill-btn" id="sync-badge" type="button" data-a="open-auth">${ico('cloud', 13)} Sign in to sync</button>`;

        app.className = (state.tab === 'add' || (state.tab === 'more' && (state.sub === 'chat' || state.sub === 'import'))) ? 'narrow' : '';
        app.innerHTML = `${updateBanner}<header class="top">
            <div class="title-wrap"><h1>${title}</h1><p>${sub}</p></div>
            <div class="head-actions">
                ${headerAction}
                <button class="icon-btn" type="button" data-a="theme" aria-label="Switch theme">${isDark() ? ico('sun', 16) : ico('moon', 16)}</button>
            </div>
        </header><div class="view-enter">${Views[state.tab]()}</div>`;

        if (state.tab === 'add') {
            const amtEl = $('#amt');
            if (amtEl) amtEl.focus();
        }

        if (global.FinanceCharts) global.FinanceCharts.render(state);
    }

    // ----- CSV Helpers -----

    function rebuildCsvRows() {
        const ci = state.csvImport;
        if (!ci) return;
        const existing = S().listEntries();
        const sigs = new Set(existing.map(e => `${e.date}|${e.amountPaise}|${String(e.note).toLowerCase()}`));
        ci.rows = ci.rawRows.map(cols => {
            const rawDate = cols[ci.map.date] || '';
            let iso = rawDate;
            if (/^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)) {
                const [dd, mm, yyyy] = rawDate.split('/');
                iso = `${yyyy}-${mm}-${dd}`;
            } else if (/^\d{2}-\d{2}-\d{4}$/.test(rawDate)) {
                const [dd, mm, yyyy] = rawDate.split('-');
                iso = `${yyyy}-${mm}-${dd}`;
            } else if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
                iso = S().localDateString();
            }
            const amount = parseRupeeNumber(cols[ci.map.amount]);
            const typeRaw = ci.map.type >= 0 ? String(cols[ci.map.type] || '').toLowerCase() : '';
            const isIncome = typeRaw ? (typeRaw.includes('cr') || typeRaw.includes('inc')) : amount > 0;
            const note = String(cols[ci.map.note] || '').trim().slice(0, 120);
            const amountPaise = Math.round(Math.abs(amount || 0) * 100);
            const isDuplicate = amountPaise > 0 && sigs.has(`${iso}|${amountPaise}|${note.toLowerCase()}`);
            return { date: iso, amount: Number.isFinite(amount) ? amount : 0, amountPaise, type: isIncome ? 'income' : 'expense', note, isDuplicate };
        }).filter(r => r.amountPaise > 0);
        ci.selected = new Set(ci.rows.map((r, i) => r.isDuplicate ? -1 : i).filter(i => i >= 0));
    }

    // ----- Cloud Sync (T14 hooks cleanly here) -----

    let autoSyncTimer = null;
    let isApplyingRemote = false;

    function scheduleAutoSync() {
        if (isApplyingRemote) return;
        if (!navigator.onLine) return;
        const token = typeof global.getAuthToken === 'function' ? global.getAuthToken() : null;
        if (!token) return;
        clearTimeout(autoSyncTimer);
        autoSyncTimer = setTimeout(() => { syncWithServer(); }, 450);
    }

    async function syncWithServer({ pullFirst = false } = {}) {
        if (!navigator.onLine) return;
        const token = typeof global.getAuthToken === 'function' ? global.getAuthToken() : null;
        if (!token || state.syncing) return;
        state.syncing = true;
        render();
        try {
            let res;
            const localEmpty = S().listEntries({ includeDeleted: true }).length === 0
                && S().listGoals({ includeDeleted: true }).length === 0
                && S().listPeople({ includeDeleted: true }).length === 0
                && S().listRecurring({ includeDeleted: true }).length === 0;

            if (pullFirst || (localEmpty && !S().getMeta('last_sync_at'))) {
                res = await fetch('/api/sync', {
                    method: 'GET',
                    headers: { Authorization: `Bearer ${token}` }
                });
            } else {
                const payload = S().exportAll();
                res = await fetch('/api/sync', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        since: S().getMeta('last_sync_at') || null,
                        ...payload
                    })
                });
            }
            if (res.ok) {
                const data = await res.json();
                if (data && data.snapshot) {
                    const hasCloudData = ['entries', 'accounts', 'goals', 'recurring', 'budgets', 'people']
                        .some(k => Array.isArray(data.snapshot[k]) && data.snapshot[k].length > 0);
                    if (hasCloudData) {
                        isApplyingRemote = true;
                        try {
                            await S().replaceAll(data.snapshot);
                        } finally {
                            isApplyingRemote = false;
                        }
                    }
                }
                S().setMeta('last_sync_at', data.serverTime || new Date().toISOString());
                state.lastSyncLabel = 'Synced';
            } else {
                state.lastSyncLabel = 'Sync failed';
            }
        } catch (err) {
            state.lastSyncLabel = 'Offline';
        } finally {
            state.syncing = false;
            render();
        }
    }

    // ----- Event Handling -----

    function bindEvents() {
        document.addEventListener('click', e => {
            const el = e.target.closest('[data-a]');
            if (!el) return;
            const parts = el.dataset.a.split(':');
            const [a, x, y] = parts;

            if (a === 'auth-switch') {
                state.authDraftName = $('#auth-name')?.value ?? state.authDraftName ?? '';
                state.authDraftEmail = $('#auth-email')?.value ?? state.authDraftEmail ?? '';
                state.authDraftPass = $('#auth-pass')?.value ?? state.authDraftPass ?? '';
                state.authView = x;
                state.authError = '';
                state.authFieldErrors = {};
                render();
                return;
            }
            if (a === 'toggle-pass') {
                state.authDraftName = $('#auth-name')?.value ?? state.authDraftName ?? '';
                state.authDraftEmail = $('#auth-email')?.value ?? state.authDraftEmail ?? '';
                state.authDraftPass = $('#auth-pass')?.value ?? state.authDraftPass ?? '';
                state.showPass = !state.showPass;
                render();
                return;
            }
            if (a === 'guest-mode') {
                setGuestMode(true);
                state.forceAuth = false;
                state.authError = '';
                state.authFieldErrors = {};
                state.tab = 'home';
                render();
                return;
            }
            if (a === 'open-auth') {
                state.forceAuth = true;
                state.authView = 'login';
                state.authError = '';
                state.authFieldErrors = {};
                render();
                return;
            }
            if (a === 'tab') {
                state.tab = x;
                state.sub = '';
                state.mo = 0;
                if (x !== 'add') state.form.editId = null;
            } else if (a === 'jump') {
                state.tab = 'more';
                state.sub = x;
            } else if (a === 'sub') {
                state.sub = x || '';
                state.recEditId = null;
            } else if (a === 'kind') {
                state.kind = x;
            } else if (a === 'clear-q') {
                state.q = '';
            } else if (a === 'theme') {
                toggleTheme();
            } else if (a === 'tour') {
                openTour(0);
                return;
            } else if (a === 'sw-reload') {
                if (global.__ftWaitingSW) global.__ftWaitingSW.postMessage({ type: 'SKIP_WAITING' });
                return;
            } else if (a === 'set') {
                const amt = $('#amt')?.value;
                const note = $('#note')?.value;
                const dt = $('#date')?.value;
                state.form[x] = y;
                render();
                if ($('#amt')) $('#amt').value = amt || '';
                if ($('#note')) $('#note').value = note || '';
                if ($('#date')) $('#date').value = dt || S().localDateString();
                return;
            } else if (a === 'addamt') {
                const inp = $('#amt');
                if (inp) {
                    inp.value = (Number(inp.value) || 0) + Number(x);
                    inp.focus();
                }
                return;
            } else if (a === 'save') {
                const amt = Number($('#amt')?.value);
                if (!(amt > 0)) return toast('Enter a valid amount');
                const note = ($('#note')?.value || '').trim();
                const date = $('#date')?.value || S().localDateString();
                const goalId = $('#goal-link')?.value || null;
                try {
                    localStorage.setItem(LAST_ACC_KEY, state.form.accountId);
                    localStorage.setItem(LAST_CAT_KEY, state.form.cat);
                } catch (err) { /* ignore */ }

                if (state.form.editId) {
                    S().updateEntry(state.form.editId, {
                        type: state.form.type,
                        amount: amt,
                        category: state.form.cat,
                        accountId: state.form.accountId,
                        goalId,
                        note,
                        date
                    });
                    state.form.editId = null;
                    state.tab = 'home';
                    toast('Entry updated');
                } else {
                    S().addEntry({
                        type: state.form.type,
                        amount: amt,
                        category: state.form.cat,
                        accountId: state.form.accountId,
                        goalId,
                        note,
                        date
                    });
                    state.tab = 'home';
                    toast('Entry saved');
                }
            } else if (a === 'cancel-edit') {
                state.form.editId = null;
                state.tab = 'history';
            } else if (a === 'edit') {
                const entry = S().getEntry(parts.slice(1).join(':'));
                if (!entry) return;
                state.form = {
                    type: ['expense', 'income', 'save', 'invest'].includes(entry.type) ? entry.type : 'expense',
                    cat: entry.category,
                    accountId: entry.accountId,
                    goalId: entry.goalId || '',
                    editId: entry.id
                };
                state.tab = 'add';
                state.sub = '';
            } else if (a === 'del') {
                const id = parts.slice(1).join(':');
                const deleted = S().deleteEntry(id);
                if (!deleted) return;
                toast('Deleted', 'Undo', () => {
                    S().restoreEntry(id);
                    render();
                }, 5000);
            } else if (a === 'edit-opening') {
                const acc = S().listAccounts().find(v => v.id === x);
                if (!acc) return;
                const val = global.prompt(`Opening balance for ${acc.name} (₹):`, String(acc.openingBalancePaise / 100));
                if (val === null) return;
                const num = parseFloat(val);
                if (!Number.isFinite(num)) return toast('Enter a valid amount');
                S().saveAccount({ ...acc, openingBalancePaise: S().toPaise(num) });
                toast('Opening balance updated');
            } else if (a === 'transfer') {
                const from = $('#from')?.value;
                const to = $('#to')?.value;
                const amt = Number($('#tamt')?.value);
                const date = $('#tdate')?.value || S().localDateString();
                const note = ($('#tnote')?.value || '').trim() || 'Transfer';
                if (!from || !to || from === to) return toast('Choose two different accounts');
                if (!(amt > 0)) return toast('Enter a valid transfer amount');
                S().addEntry({
                    type: 'transfer',
                    amount: amt,
                    accountId: from,
                    toAccountId: to,
                    category: 'Transfer',
                    note,
                    date
                });
                toast(`Transferred ${inrR(amt)}`);
            } else if (a === 'newgoal') {
                const name = ($('#gn')?.value || '').trim();
                const target = Number($('#gt')?.value);
                if (!name || !(target > 0)) return toast('Enter a name and target amount');
                S().saveGoal({ name, target });
                toast('Goal created');
            } else if (a === 'goal') {
                const goalId = x;
                const amt = Number(y);
                const goal = S().listGoals().find(g => g.id === goalId);
                const accId = $(`#gacc-${goalId}`)?.value || S().listAccounts()[0]?.id || 'acc_bank';
                if (!goal || !(amt > 0)) return;
                S().addEntry({
                    type: 'save',
                    amount: amt,
                    category: 'Savings',
                    accountId: accId,
                    goalId: goal.id,
                    note: goal.name,
                    date: S().localDateString()
                });
                toast(`Added ${inrR(amt)} to ${goal.name}`);
            } else if (a === 'del-goal') {
                const goal = S().listGoals().find(g => g.id === x);
                if (!goal) return;
                return openConfirm('Remove goal?', `Remove "${goal.name}" from your savings goals? Linked save entries remain in history.`, 'Remove', () => {
                    S().deleteGoal(goal.id);
                    render();
                    toast('Goal removed');
                });
            } else if (a === 'newdebt') {
                const name = ($('#who')?.value || '').trim();
                const amt = Number($('#damt')?.value);
                const dir = $('#dir')?.value || 'lend';
                const accId = $('#dacc')?.value || 'acc_bank';
                const date = $('#ddate')?.value || S().localDateString();
                if (!name || !(amt > 0)) return toast('Enter a person and amount');
                let person = S().listPeople().find(p => p.name.toLowerCase() === name.toLowerCase());
                if (!person) person = S().savePerson({ name });
                S().addEntry({
                    type: dir === 'borrow' ? 'borrow' : 'lend',
                    amount: amt,
                    category: 'Loan',
                    accountId: accId,
                    personId: person.id,
                    note: `${dir === 'borrow' ? 'Borrowed from' : 'Lent to'} ${person.name}`,
                    date
                });
                toast('Loan recorded');
            } else if (a === 'repay') {
                const person = S().listPeople().find(p => p.id === x);
                if (!person) return;
                const balPaise = S().calculatePersonBalancePaise(person.id);
                if (balPaise === 0) return;
                const raw = global.prompt(`Repayment amount with ${person.name} (₹, max ${Math.abs(balPaise) / 100}):`, String(Math.abs(balPaise) / 100));
                if (raw === null) return;
                const amt = Number(raw);
                if (!(amt > 0)) return toast('Enter a valid amount');
                S().addEntry({
                    type: 'repay',
                    amount: amt,
                    category: 'Loan',
                    accountId: S().listAccounts()[0]?.id || 'acc_bank',
                    personId: person.id,
                    repayDirection: balPaise > 0 ? 'in' : 'out',
                    note: `Repayment · ${person.name}`,
                    date: S().localDateString()
                });
                toast('Repayment recorded');
            } else if (a === 'settle') {
                const person = S().listPeople().find(p => p.id === x);
                if (!person) return;
                const balPaise = S().calculatePersonBalancePaise(person.id);
                if (balPaise === 0) return;
                S().addEntry({
                    type: 'repay',
                    amount: Math.abs(balPaise) / 100,
                    category: 'Loan',
                    accountId: S().listAccounts()[0]?.id || 'acc_bank',
                    personId: person.id,
                    repayDirection: balPaise > 0 ? 'in' : 'out',
                    note: `Settled · ${person.name}`,
                    date: S().localDateString()
                });
                toast(`Settled with ${person.name}`);
            } else if (a === 'rec-toggle') {
                if (typeof global.toggleRecurringActive === 'function') {
                    const updated = global.toggleRecurringActive(x);
                    if (updated) toast(updated.isActive ? 'Resumed' : 'Paused');
                }
            } else if (a === 'rec-edit') {
                state.recEditId = x;
            } else if (a === 'rec-cancel') {
                state.recEditId = null;
            } else if (a === 'rec-del') {
                if (typeof global.deleteRecurringTransaction === 'function') {
                    global.deleteRecurringTransaction(x);
                    toast('Recurring deleted');
                }
            } else if (a === 'rec-save') {
                const name = ($('#rn')?.value || '').trim();
                const amount = Number($('#ramt')?.value);
                const frequency = $('#rfreq')?.value || 'monthly';
                const category = $('#rcat')?.value || 'Bills';
                const accountId = $('#racc')?.value || 'acc_bank';
                const transactionType = $('#rtype')?.value || 'expense';
                const startDate = $('#rstart')?.value || S().localDateString();
                if (!name || !(amount > 0)) return toast('Enter a name and valid amount');
                if (state.recEditId) {
                    global.updateRecurringTransaction(state.recEditId, { name, amount, frequency, category, accountId, transactionType, startDate });
                    state.recEditId = null;
                    toast('Recurring updated');
                } else {
                    global.addRecurringTransaction({ name, amount, frequency, category, accountId, transactionType, startDate });
                    toast('Recurring added');
                }
            } else if (a === 'mo') {
                state.mo = Math.max(0, state.mo + Number(x));
            } else if (a === 'range') {
                state.range = Number(x);
            } else if (a === 'budget') {
                const needs = Math.max(1, Number($('#b-needs')?.value) || 0);
                const wants = Math.max(1, Number($('#b-wants')?.value) || 0);
                const savings = Math.max(1, Number($('#b-savings')?.value) || 0);
                S().saveBudget({ needs, wants, savings, total: needs + wants + savings });
                toast('Budget targets saved');
            } else if (a === 'backup') {
                downloadText(`finance-tracker-backup-${S().localDateString()}.json`, JSON.stringify(S().exportAll(), null, 2), 'application/json');
                S().setMeta(LAST_BACKUP_META_KEY, new Date().toISOString());
                toast('Backup downloaded');
                render();
                return;
            } else if (a === 'restore-confirm') {
                if (state.restorePreview) {
                    const snap = state.restorePreview.snapshot;
                    state.restorePreview = null;
                    S().replaceAll(snap).then(() => {
                        toast('Backup restored');
                        render();
                    });
                }
                return;
            } else if (a === 'restore-cancel') {
                state.restorePreview = null;
            } else if (a === 'csv') {
                downloadText(`finance-tracker-entries-${S().localDateString()}.csv`, entriesToCsv(S().listEntries()), 'text/csv');
                return toast('CSV exported');
            } else if (a === 'rcsv') {
                const arr = state.sub === 'year'
                    ? S().listEntries().filter(en => en.date >= S().monthKey(11))
                    : S().listEntries({ month: S().monthKey(state.mo) });
                downloadText(`finance-tracker-report-${S().localDateString()}.csv`, entriesToCsv(arr), 'text/csv');
                return toast('Report CSV exported');
            } else if (a === 'pdf') {
                if (global.FinanceCharts) global.FinanceCharts.render(state);
                setTimeout(() => global.print(), 80);
                return;
            } else if (a === 'csv-import-confirm') {
                const ci = state.csvImport;
                if (!ci) return;
                const bankName = ($('#csv-bank')?.value || '').trim() || 'Default';
                const maps = S().getMeta(CSV_MAP_META_KEY) || {};
                maps[bankName] = ci.map;
                S().setMeta(CSV_MAP_META_KEY, maps);
                const accId = $('#csv-acc')?.value || S().listAccounts()[0]?.id || 'acc_bank';
                let imported = 0;
                ci.rows.forEach((r, i) => {
                    if (!ci.selected.has(i)) return;
                    S().addEntry({
                        type: r.type,
                        amountPaise: r.amountPaise,
                        category: r.type === 'income' ? 'Salary' : 'Other',
                        accountId: accId,
                        note: r.note || 'Imported',
                        date: r.date
                    });
                    imported++;
                });
                state.csvImport = null;
                toast(`Imported ${imported} entr${imported === 1 ? 'y' : 'ies'}`);
            } else if (a === 'csv-import-clear') {
                state.csvImport = null;
            } else if (a === 'sync-now') {
                syncWithServer();
                return;
            } else if (a === 'logout') {
                if (typeof global.apiLogout === 'function') global.apiLogout();
                setGuestMode(false);
                state.forceAuth = false;
                state.authView = 'login';
                state.authError = '';
                state.authFieldErrors = {};
                state.authDraftName = '';
                state.authDraftEmail = '';
                state.authDraftPass = '';
                state.lastSyncLabel = '';
                state.tab = 'home';
                const done = typeof S().clearAllForLogout === 'function'
                    ? S().clearAllForLogout()
                    : Promise.resolve(S().clearInMemoryForLogout());
                done.then(() => {
                    toast('Signed out');
                    render();
                });
                return;
            } else if (a === 'quick-chat') {
                askAdvisor(parts.slice(1).join(':'));
                return;
            }

            render();
        });

        document.addEventListener('submit', async e => {
            if (e.target.id === 'chat-form') {
                e.preventDefault();
                const inp = $('#chat-msg');
                const q = (inp?.value || '').trim();
                if (!q) return;
                inp.value = '';
                askAdvisor(q);
                return;
            }
            if (e.target.id === 'auth-form') {
                e.preventDefault();
                if (state.authLoading) return;
                const name = ($('#auth-name')?.value || '').trim();
                const email = ($('#auth-email')?.value || '').trim().toLowerCase();
                const password = $('#auth-pass')?.value || '';
                state.authDraftName = name;
                state.authDraftEmail = email;
                state.authDraftPass = password;
                state.authError = '';
                state.authFieldErrors = {};

                if (state.authView === 'register' && !name) {
                    state.authFieldErrors.name = 'Please enter your name.';
                }
                if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    state.authFieldErrors.email = 'Please enter a valid email address.';
                }
                if (!password || password.length < 6) {
                    state.authFieldErrors.password = 'Password must be at least 6 characters.';
                }
                if (Object.keys(state.authFieldErrors).length > 0) {
                    render();
                    return;
                }

                state.authLoading = true;
                render();
                let res;
                try {
                    res = state.authView === 'register'
                        ? await global.registerUser(name, email, password)
                        : await global.loginUser(email, password);
                } finally {
                    state.authLoading = false;
                }
                if (!res || !res.success) {
                    state.authError = res?.error || (state.authView === 'register' ? 'Registration failed' : 'Invalid email or password');
                    render();
                    return;
                }
                const wasRegister = state.authView === 'register';
                setGuestMode(false);
                state.forceAuth = false;
                state.authDraftPass = '';
                state.tab = 'home';
                render();
                // On Login, pull authoritative MongoDB data first so blank defaults never overwrite cloud data
                await syncWithServer({ pullFirst: !wasRegister });
                if (wasRegister && S().listEntries({ includeDeleted: true }).length > 0) {
                    await syncWithServer({ pullFirst: false });
                }
            }
        });

        document.addEventListener('input', e => {
            if (e.target.id === 'q') {
                state.q = e.target.value;
                const body = $('#hist-body');
                if (body) body.innerHTML = renderHistoryBody();
            }
            if (e.target.id === 'sip-amt' || e.target.id === 'sip-yrs' || e.target.id === 'sip-rate') {
                state.sip.amt = Number($('#sip-amt').value);
                state.sip.yrs = Number($('#sip-yrs').value);
                state.sip.rate = Number($('#sip-rate').value);
                $('#sip-amt-lbl').textContent = inrR(state.sip.amt);
                $('#sip-yrs-lbl').textContent = `${state.sip.yrs} years`;
                $('#sip-rate-lbl').textContent = `${state.sip.rate}%`;
                const { invested, gain, fv } = computeSip(state.sip.amt, state.sip.yrs, state.sip.rate);
                $('#sip-inv').textContent = inrR(invested);
                $('#sip-gain').textContent = inrR(gain);
                $('#sip-fv').textContent = inrR(fv);
                if (global.FinanceCharts) global.FinanceCharts.render(state);
            }
        });

        document.addEventListener('change', e => {
            if (e.target.dataset.inc) {
                state.inc[e.target.dataset.inc] = e.target.checked;
                render();
                return;
            }
            if (e.target.dataset.csvRow !== undefined && state.csvImport) {
                const idx = Number(e.target.dataset.csvRow);
                if (e.target.checked) state.csvImport.selected.add(idx);
                else state.csvImport.selected.delete(idx);
                render();
                return;
            }
            if (['map-date', 'map-amt', 'map-note', 'map-type'].includes(e.target.id) && state.csvImport) {
                state.csvImport.map = {
                    date: Number($('#map-date').value),
                    amount: Number($('#map-amt').value),
                    note: Number($('#map-note').value),
                    type: Number($('#map-type').value)
                };
                rebuildCsvRows();
                render();
                return;
            }
            if (e.target.id === 'csv-file' && e.target.files?.[0]) {
                const file = e.target.files[0];
                file.text().then(txt => {
                    const cleaned = txt.replace(/^\uFEFF/, '');
                    const lines = cleaned.trim().split(/\r?\n/).filter(Boolean);
                    if (lines.length < 2) return toast('CSV has no data rows');
                    const headers = parseCsvLine(lines[0]);
                    const rawRows = lines.slice(1).map(parseCsvLine);
                    const maps = S().getMeta(CSV_MAP_META_KEY) || {};
                    const bankGuess = file.name.replace(/\.csv$/i, '').split(/[-_\s]/)[0] || 'Default';
                    const savedMap = maps[bankGuess];
                    const findIdx = (re, fallback) => {
                        const i = headers.findIndex(h => re.test(h));
                        return i >= 0 ? i : fallback;
                    };
                    state.csvImport = {
                        bankName: bankGuess,
                        headers,
                        rawRows,
                        map: savedMap || {
                            date: findIdx(/date/i, 0),
                            amount: findIdx(/amount|amt|value/i, Math.min(1, headers.length - 1)),
                            note: findIdx(/desc|narration|note|detail|particular/i, Math.min(2, headers.length - 1)),
                            type: findIdx(/type|cr|dr/i, -1)
                        },
                        rows: [],
                        selected: new Set()
                    };
                    rebuildCsvRows();
                    render();
                });
                return;
            }
            if (e.target.id === 'restore-file' && e.target.files?.[0]) {
                e.target.files[0].text().then(txt => {
                    try {
                        const snapshot = JSON.parse(txt);
                        if (!snapshot || !Array.isArray(snapshot.entries)) {
                            return toast('Invalid backup file');
                        }
                        const validEntries = snapshot.entries.filter(en =>
                            en && en.id &&
                            S().VALID_TYPES.has(en.type) &&
                            Number.isFinite(Number(en.amountPaise)) && Number(en.amountPaise) >= 0 &&
                            /^\d{4}-\d{2}-\d{2}$/.test(String(en.date || ''))
                        );
                        if (snapshot.entries.length > 0 && validEntries.length === 0) {
                            return toast('Backup contains no valid entries');
                        }
                        const safeSnap = { ...snapshot, entries: validEntries };
                        state.restorePreview = {
                            snapshot: safeSnap,
                            counts: {
                                entries: validEntries.length,
                                accounts: Array.isArray(snapshot.accounts) ? snapshot.accounts.length : 0,
                                goals: Array.isArray(snapshot.goals) ? snapshot.goals.length : 0,
                                recurring: Array.isArray(snapshot.recurring) ? snapshot.recurring.length : 0
                            }
                        };
                        render();
                    } catch (err) {
                        toast('Could not read JSON backup');
                    }
                });
            }
        });

        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
                if ($('#tour-modal')) markTourDone();
                closeModal();
            }
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
            if (e.key.toLowerCase() === 'a' && typeof global.isLoggedIn === 'function' && global.isLoggedIn()) {
                state.tab = 'add';
                state.sub = '';
                state.form.editId = null;
                render();
            }
        });

        global.addEventListener('online', () => { render(); syncWithServer(); });
        global.addEventListener('offline', () => render());
    }

    async function boot() {
        // T21: remove any legacy browser-stored AI API key/settings
        try { localStorage.removeItem('finance_tracker_ai_settings'); } catch (e) { /* ignore */ }
        applySavedTheme();
        bindEvents();
        if (S() && S().ready) {
            await S().ready;
        }
        if (S() && typeof S().subscribe === 'function') {
            S().subscribe(ev => {
                if (ev && ['entry:add', 'entry:update', 'entry:delete', 'entry:restore', 'account:save', 'goal:save', 'goal:delete', 'person:save', 'recurring:save', 'recurring:replace', 'recurring:delete', 'budget:save'].includes(ev.type)) {
                    scheduleAutoSync();
                }
            });
        }
        if (typeof global.processDueRecurring === 'function') {
            global.processDueRecurring();
        }
        render();
        // Pull latest cloud state when already signed in on load
        if (typeof global.isLoggedIn === 'function' && global.isLoggedIn() && navigator.onLine) {
            syncWithServer({ pullFirst: S().listEntries({ includeDeleted: true }).length === 0 });
        }
        // Auto-show lightweight walkthrough once for signed-in first-time users
        try {
            if (typeof global.isLoggedIn === 'function' && global.isLoggedIn() && !localStorage.getItem(TOUR_DONE_KEY)) {
                openTour(0);
            }
        } catch (e) { /* ignore */ }
        // Register service worker (enabled by T22)
        if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
            const hadController = Boolean(navigator.serviceWorker.controller);
            navigator.serviceWorker.register('/sw.js').then(reg => {
                reg.addEventListener('updatefound', () => {
                    const nw = reg.installing;
                    if (!nw) return;
                    nw.addEventListener('statechange', () => {
                        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                            global.__ftWaitingSW = nw;
                            state.updateReady = true;
                            render();
                        }
                    });
                });
            }).catch(() => { /* ignore in tests/unsupported env */ });
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (hadController && !global.__ftReloading) {
                    global.__ftReloading = true;
                    location.reload();
                }
            });
        }
    }

    // Export minimal public API for tests & router compatibility
    global.FinanceUI = {
        state,
        render,
        toast,
        boot,
        openTour,
        computeSip,
        escapeCsvCell,
        entriesToCsv,
        parseCsvLine,
        parseRupeeNumber,
        buildBasicAdvisorReply,
        syncWithServer,
        navigate(tab, sub = '') {
            state.tab = tab;
            state.sub = sub;
            render();
        },
        showAuth(view = 'login') {
            state.authView = view;
            render();
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
