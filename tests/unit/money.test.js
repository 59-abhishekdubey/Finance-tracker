const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createMockLocalStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
    key(i) { return [...map.keys()][i] ?? null; },
    get length() { return map.size; }
  };
}

function loadAppScripts(files = ['js/utils.js', 'js/store.js', 'js/data.js'], existingStorage = null) {
  const localStorage = existingStorage || createMockLocalStorage();
  const context = {
    console: { log() {}, warn() {}, error() {} },
    localStorage,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Set,
    Map,
    RegExp,
    parseFloat,
    parseInt,
    isNaN,
    URLSearchParams,
    document: {
      addEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; }
    },
    window: {},
    globalThis: null
  };
  context.globalThis = context;
  vm.createContext(context);

  const root = path.resolve(__dirname, '../..');
  for (const rel of files) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInContext(code, context, { filename: rel });
  }
  return context;
}

test('formatCurrency formats INR with Indian digit grouping', () => {
  const ctx = loadAppScripts(['js/utils.js']);
  assert.equal(ctx.formatCurrency(0), '₹0');
  assert.equal(ctx.formatCurrency(1250), '₹1,250');
  assert.equal(ctx.formatCurrency(125000), '₹1,25,000');
  assert.equal(ctx.formatCurrency(1500000), '₹15,00,000');
  assert.equal(ctx.formatCurrency(undefined), '₹0');
  assert.equal(ctx.formatCurrency(null), '₹0');
  assert.equal(ctx.formatCurrency(NaN), '₹0');
});

test('calculatePercentage handles zero total safely', () => {
  const ctx = loadAppScripts(['js/utils.js']);
  assert.equal(ctx.calculatePercentage(50, 0), 0);
  assert.equal(ctx.calculatePercentage(25, 100), 25);
  assert.equal(ctx.calculatePercentage(1, 3), 33);
});

test('getCategoryType classifies needs, wants, and savings', () => {
  const ctx = loadAppScripts(['js/utils.js']);
  assert.equal(ctx.getCategoryType('food'), 'needs');
  assert.equal(ctx.getCategoryType('bills'), 'needs');
  assert.equal(ctx.getCategoryType('transport'), 'needs');
  assert.equal(ctx.getCategoryType('shopping'), 'wants');
  assert.equal(ctx.getCategoryType('entertainment'), 'wants');
  assert.equal(ctx.getCategoryType('savings'), 'savings');
});

test('addTransaction and deleteTransaction persist in storage', () => {
  const ctx = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js']);
  const before = ctx.getTransactions().length;
  const created = ctx.addTransaction({
    name: 'Tea',
    amount: 30,
    category: 'food',
    date: ctx.getToday()
  });
  assert.equal(ctx.getTransactions().length, before + 1);
  assert.equal(created.amount, 30);
  ctx.deleteTransaction(created.id);
  assert.equal(ctx.getTransactions().length, before);
});

test('getSpendingByCategory sums expense entries only', () => {
  const ctx = loadAppScripts(['js/utils.js']);
  const result = ctx.getSpendingByCategory([
    { type: 'expense', category: 'food', amount: 200 },
    { type: 'expense', category: 'food', amount: 150 },
    { type: 'income', category: 'salary', amount: 10000 },
    { type: 'expense', category: 'transport', amount: 100 }
  ]);
  assert.equal(result.length, 2);
  assert.equal(result[0].category, 'food');
  assert.equal(result[0].amount, 350);
  assert.equal(result[1].category, 'transport');
  assert.equal(result[1].amount, 100);
});

test('entry dated 400 days ago survives 3 reloads', () => {
  const first = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js']);
  const d = new Date();
  d.setDate(d.getDate() - 400);
  const oldDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const added = first.addTransaction({
    name: 'Old Book',
    amount: 450,
    category: 'other',
    date: oldDate
  });
  const storage = first.localStorage;
  const snapshot = first.KoshStore.exportAll();

  for (let i = 0; i < 3; i++) {
    const reloaded = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js'], storage);
    reloaded.KoshStore.replaceAll(snapshot);
    const found = reloaded.getTransactions().find(t => t.id === added.id);
    assert.ok(found, `Entry missing on reload ${i + 1}`);
    assert.equal(found.date, oldDate);
    assert.equal(found.amount, 450);
  }
});

test('new user starts with 0 entries', () => {
  const ctx = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js']);
  assert.equal(ctx.getTransactions().length, 0);
});

test('upgrade removes untouched sample entries and keeps real entries across version change', () => {
  const storage = createMockLocalStorage();
  storage.setItem('finance_tracker_data', JSON.stringify({
    version: '1.0',
    budget: { total: 20000, needs: 10000, wants: 6000, savings: 4000 },
    transactions: [
      { id: 1, name: 'Lunch at Cafe Coffee Day', amount: 350, category: 'food', date: '2026-12-20', time: '14:30', type: 'expense' },
      { id: 2, name: 'Lunch at Cafe Coffee Day', amount: 350, category: 'food', date: '2026-12-20', time: '14:30', type: 'expense' }, // edited id -> keep
      { id: 1700000001, name: 'Real Groceries', amount: 820, category: 'food', date: '2026-01-10', time: '19:00', type: 'expense' }
    ]
  }));

  const ctx = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js'], storage);
  const txs = ctx.getTransactions();
  assert.equal(txs.length, 2);
  assert.ok(txs.some(t => t.name === 'Real Groceries' && t.amount === 820));
  assert.ok(!txs.some(t => t.id === '1'));
  assert.equal(ctx.getBudget().total, 20000);
  assert.ok(storage.getItem('finance_tracker_data_migration_backup'), 'Expected backup before migration');
});

test('entry added at 2:00 AM IST carries that day local date, not yesterday UTC', () => {
  const { execFileSync } = require('node:child_process');
  const script = `
    const fs = require('node:fs');
    const vm = require('node:vm');
    // 2026-12-26 02:00:00 IST == 2026-12-25 20:30:00 UTC
    const RealDate = Date;
    const fixedMs = new RealDate('2026-12-25T20:30:00.000Z').getTime();
    class FakeDate extends RealDate {
      constructor(...args) { super(...(args.length ? args : [fixedMs])); }
      static now() { return fixedMs; }
    }
    const store = new Map();
    const ctx = {
      Date: FakeDate, Math, Number, String, Array, Object, JSON, Set, Map, RegExp,
      parseFloat, parseInt, isNaN,
      console: { log(){}, warn(){}, error(){} },
      localStorage: {
        getItem: k => store.has(k) ? store.get(k) : null,
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: k => store.delete(k)
      },
      document: { addEventListener(){}, querySelector: () => null, querySelectorAll: () => [] },
      window: {}, globalThis: null
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync('js/utils.js', 'utf8'), ctx);
    vm.runInContext(fs.readFileSync('js/store.js', 'utf8'), ctx);
    vm.runInContext(fs.readFileSync('js/data.js', 'utf8'), ctx);
    const tx = ctx.addTransaction({ name: 'Late Snack', amount: 80, category: 'food' });
    console.log(JSON.stringify({ today: ctx.getToday(), date: tx.date }));
  `;
  const out = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, TZ: 'Asia/Kolkata' },
    encoding: 'utf8'
  }).trim();
  const parsed = JSON.parse(out);
  assert.equal(parsed.today, '2026-12-26');
  assert.equal(parsed.date, '2026-12-26');
});

test('KoshStore migration keeps backup and converts old savings expenses to save type', () => {
  const storage = createMockLocalStorage();
  storage.setItem('finance_tracker_data', JSON.stringify({
    version: '1.1',
    budget: { total: 15000, needs: 7500, wants: 4500, savings: 3000 },
    transactions: [
      { id: 101, name: 'RD deposit', amount: 2500.5, category: 'savings', date: '2026-12-01', type: 'expense' },
      { id: 102, name: 'Lunch', amount: 180, category: 'food', date: '2026-12-02', type: 'expense' }
    ]
  }));
  const ctx = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js'], storage);
  const rd = ctx.KoshStore.getEntry('101');
  assert.equal(rd.type, 'save');
  assert.equal(rd.amountPaise, 250050);
  const summary = ctx.KoshStore.calculateMonthlySummary('2026-12');
  assert.equal(summary.spentPaise, 18000);
  assert.equal(summary.savedPaise, 250050);
  assert.ok(storage.getItem('finance_tracker_data_migration_backup'));
});

test('KoshStore money rules: transfers, savings, investments and loans are not spending', () => {
  const ctx = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js']);
  const S = ctx.KoshStore;
  const m = S.monthKey(0);
  S.saveAccount({ id: 'acc_bank', name: 'Bank', openingBalancePaise: 1000000 }); // ₹10,000
  S.saveAccount({ id: 'acc_upi', name: 'UPI', openingBalancePaise: 100000 });   // ₹1,000
  S.addEntry({ type: 'income', amount: 5000, category: 'Salary', date: m + '-01', accountId: 'acc_bank' });
  S.addEntry({ type: 'expense', amount: 1200, category: 'Food', date: m + '-02', accountId: 'acc_upi' });
  S.addEntry({ type: 'transfer', amount: 2000, category: 'Transfer', date: m + '-03', accountId: 'acc_bank', toAccountId: 'acc_upi' });
  S.addEntry({ type: 'save', amount: 1000, category: 'Savings', date: m + '-04', accountId: 'acc_bank' });
  S.addEntry({ type: 'invest', amount: 500, category: 'Investment', date: m + '-05', accountId: 'acc_bank' });
  S.addEntry({ type: 'lend', amount: 600, category: 'Loan', date: m + '-06', accountId: 'acc_upi', personId: 'p1' });

  const sum = S.calculateMonthlySummary(m);
  assert.equal(sum.incomePaise, 500000);
  assert.equal(sum.spentPaise, 120000);
  assert.equal(sum.totalSavedPaise, 150000);
  assert.equal(S.calculateAccountBalancePaise('acc_bank'), 1000000 + 500000 - 200000 - 100000 - 50000);
  assert.equal(S.calculateAccountBalancePaise('acc_upi'), 100000 + 200000 - 120000 - 60000);
});

test('no duplicate top-level function declarations across js/*.js', () => {
  const root = path.resolve(__dirname, '../..');
  const jsDir = path.join(root, 'js');
  const seen = new Map();
  for (const file of fs.readdirSync(jsDir).filter(f => f.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(jsDir, file), 'utf8');
    for (const match of code.matchAll(/^(?:async\s+)?function\s+([a-zA-Z0-9_]+)\s*\(/gm)) {
      const name = match[1];
      if (!seen.has(name)) seen.set(name, []);
      seen.get(name).push(file);
    }
  }
  const dups = [...seen.entries()].filter(([, files]) => files.length > 1);
  assert.deepEqual(dups, [], `Duplicate global functions: ${dups.map(([k, v]) => `${k}: ${v.join(', ')}`).join('; ')}`);
});

test('no file outside js/store.js reads or writes finance_tracker_data or finance_tracker_recurring directly', () => {
  const root = path.resolve(__dirname, '../..');
  const jsDir = path.join(root, 'js');
  const offenders = [];
  for (const file of fs.readdirSync(jsDir).filter(f => f.endsWith('.js') && f !== 'store.js')) {
    const code = fs.readFileSync(path.join(jsDir, file), 'utf8');
    if (/localStorage\.(getItem|setItem|removeItem)\([^)]*(finance_tracker_data|finance_tracker_recurring)/.test(code)) {
      offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], `Direct money localStorage access in: ${offenders.join(', ')}`);
});

test('add, edit, delete and undo work for expense and income and update totals', () => {
  const ctx = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js']);
  const S = ctx.KoshStore;
  const m = S.monthKey(0);

  const exp = ctx.addTransaction({ name: 'Lunch', amount: 250, category: 'food', date: `${m}-05` });
  const inc = ctx.addIncome({ name: 'Freelance', amount: 4000, category: 'freelance', date: `${m}-06` });

  let sum = S.calculateMonthlySummary(m);
  assert.equal(sum.spentPaise, 25000);
  assert.equal(sum.incomePaise, 400000);

  ctx.updateTransaction(exp.id, { name: 'Team Lunch', amount: 500 });
  ctx.updateTransaction(inc.id, { name: 'Freelance Project', amount: 6500 });
  sum = S.calculateMonthlySummary(m);
  assert.equal(sum.spentPaise, 50000);
  assert.equal(sum.incomePaise, 650000);

  ctx.deleteTransaction(exp.id);
  sum = S.calculateMonthlySummary(m);
  assert.equal(sum.spentPaise, 0);

  S.undoLastDelete();
  sum = S.calculateMonthlySummary(m);
  assert.equal(sum.spentPaise, 50000);

  ctx.deleteTransaction(inc.id);
  assert.equal(S.calculateMonthlySummary(m).incomePaise, 0);
  S.restoreEntry(inc.id);
  assert.equal(S.calculateMonthlySummary(m).incomePaise, 650000);
});

test('recurring payments catch up 3 missed months, clamp Jan 31, and create no duplicates', () => {
  const ctx = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js']);
  const rec = ctx.addRecurringTransaction({
    name: 'Rent',
    amount: 5000,
    category: 'Bills',
    frequency: 'monthly',
    startDate: '2026-01-31'
  });

  // 3 missed months: Jan 31, Feb 28 (2026 is not leap), Mar 31
  const created = ctx.processDueRecurring('2026-04-05');
  assert.equal(created, 3);
  const dates = Array.from(ctx.KoshStore.listEntries().map(e => e.date)).sort();
  assert.deepEqual(dates, ['2026-01-31', '2026-02-28', '2026-03-31']);

  // Reopening creates zero duplicates
  assert.equal(ctx.processDueRecurring('2026-04-05'), 0);
  assert.equal(ctx.KoshStore.listEntries().length, 3);

  // Pause prevents future entries
  ctx.toggleRecurringActive(rec.id);
  assert.equal(ctx.processDueRecurring('2026-05-05'), 0);

  // Resume + edit + delete
  ctx.toggleRecurringActive(rec.id);
  ctx.updateRecurringTransaction(rec.id, { amount: 5500 });
  assert.equal(ctx.processDueRecurring('2026-05-05'), 1);
  assert.equal(ctx.KoshStore.listEntries().find(e => e.date === '2026-04-30').amountPaise, 550000);

  ctx.deleteRecurringTransaction(rec.id);
  assert.equal(ctx.getRecurringTransactions().length, 0);
});

test('monthly totals isolate calendar months and overspending lowers health score', () => {
  const ctx = loadAppScripts(['js/utils.js', 'js/store.js', 'js/data.js', 'js/analytics.js']);
  const S = ctx.KoshStore;
  const thisMonth = S.monthKey(0);
  const lastMonth = S.monthKey(1);

  S.saveBudget({ needs: 5000, wants: 3000, savings: 2000, total: 10000 });
  // Huge spend last month should NOT affect this month
  S.addEntry({ type: 'expense', amount: 9000, category: 'Food', date: `${lastMonth}-15` });
  assert.equal(S.calculateMonthlySummary(thisMonth).spentPaise, 0);
  // Zero spend, zero savings this month -> 100 - 20 = 80
  assert.equal(S.calculateHealthScore(thisMonth), 80);

  // Overspend needs by 60% (capped at -40) and wants by 20% (-20), zero savings (-20) -> 20
  S.addEntry({ type: 'expense', amount: 8000, category: 'Food', date: `${thisMonth}-02` });
  S.addEntry({ type: 'expense', amount: 3600, category: 'Shopping', date: `${thisMonth}-03` });
  const score = S.calculateHealthScore(thisMonth);
  assert.equal(score, 20);
  assert.equal(ctx.calculateHealthScore({ needs: 8000, wants: 3600, savings: 0 }, ctx.getBudget()), 20);

  // Meeting savings target restores those 20 points -> 40
  S.addEntry({ type: 'save', amount: 2000, category: 'Savings', date: `${thisMonth}-04` });
  assert.equal(S.calculateHealthScore(thisMonth), 40);
});
