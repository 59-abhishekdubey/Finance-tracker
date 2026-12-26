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

function loadAppScripts(files = ['js/utils.js', 'js/data.js'], existingStorage = null) {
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
  const ctx = loadAppScripts(['js/utils.js', 'js/data.js']);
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
  const first = loadAppScripts(['js/utils.js', 'js/data.js']);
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

  for (let i = 0; i < 3; i++) {
    const reloaded = loadAppScripts(['js/utils.js', 'js/data.js'], storage);
    const found = reloaded.getTransactions().find(t => t.id === added.id);
    assert.ok(found, `Entry missing on reload ${i + 1}`);
    assert.equal(found.date, oldDate);
    assert.equal(found.amount, 450);
  }
});

test('new user starts with 0 entries', () => {
  const ctx = loadAppScripts(['js/utils.js', 'js/data.js']);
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

  const ctx = loadAppScripts(['js/utils.js', 'js/data.js'], storage);
  const txs = ctx.getTransactions();
  assert.equal(txs.length, 2);
  assert.ok(txs.some(t => t.name === 'Real Groceries' && t.amount === 820));
  assert.ok(!txs.some(t => t.id === 1));
  assert.equal(ctx.getBudget().total, 20000);
  assert.ok(storage.getItem('finance_tracker_data_pre_cleanup_backup'), 'Expected backup before removing sample entries');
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
