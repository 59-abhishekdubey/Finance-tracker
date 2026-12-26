const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

process.env.SKIP_DB = 'true';
process.env.JWT_SECRET = 'unit-test-jwt-secret';
process.env.NODE_ENV = 'test';
process.env.AUTH_RATE_LIMIT = '4';
delete process.env.OPENAI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.AI_API_KEY;

const aiController = require('../../backend/controllers/aiController');
const app = require('../../server');

function request(server, method, urlPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path: urlPath,
      method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...headers
      }
    }, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch (e) { /* non-json */ }
        resolve({ status: res.statusCode, body: raw, json, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('T21: parseRupeeAmount reads ₹3,000 as 3000 and basic reply obeys SPEC.md', () => {
  assert.equal(aiController.parseRupeeAmount('Can I buy shoes for ₹3,000?'), 3000);
  assert.equal(aiController.parseRupeeAmount('₹1,25,000.50'), 125000.5);
  const reply = aiController.buildBasicReply('Where should I invest SIP?', {
    income: 30000, spent: 18000, saved: 5000,
    needsBudget: 15000, wantsBudget: 9000, savingsBudget: 6000, healthScore: 85
  });
  assert.match(reply, /Education, not investment advice/i);
  assert.match(reply, /debt/i);
  assert.match(reply, /emergency/i);
  assert.doesNotMatch(reply, /Nifty|Sensex|HDFC|SBI|Reliance|TCS/i);
});

test('T20: SIP calculator formula matches annuity-due compounding', () => {
  const ctx = {
    Math, Number, String, Array, Object, JSON, Set, Map, Date, RegExp,
    parseFloat, parseInt, isNaN,
    console: { log() {}, warn() {}, error() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { onLine: false },
    document: { readyState: 'loading', addEventListener() {}, querySelector: () => null },
    addEventListener() {},
    FinanceStore: { listAccounts: () => [{ id: 'acc_bank', name: '=Bank' }] },
    window: {},
    globalThis: null
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../js/ui.js'), 'utf8'), ctx);
  const r = ctx.FinanceUI.computeSip(1000, 5, 12);
  assert.equal(Math.round(r.invested), 60000);
  assert.equal(Math.round(r.fv), 82486); // monthly annuity-due at 1%/mo for 60 months
  assert.equal(Math.round(r.gain), 22486);

  // CSV formula escaping (T15) on all text fields
  assert.equal(ctx.FinanceUI.escapeCsvCell('=SUM(A1)'), `"'=SUM(A1)"`);
  assert.equal(ctx.FinanceUI.escapeCsvCell('+123'), `"'+123"`);
  assert.equal(ctx.FinanceUI.escapeCsvCell('-cmd'), `"'-cmd"`);
  assert.equal(ctx.FinanceUI.escapeCsvCell('@evil'), `"'@evil"`);
  const csvOut = ctx.FinanceUI.entriesToCsv([{
    date: '2026-12-26',
    type: 'expense',
    category: '=HYPERLINK("http://x")',
    accountId: 'acc_bank',
    toAccountId: null,
    amountPaise: 12300,
    note: '+SUM(1,2)'
  }]);
  assert.match(csvOut, /"'=HYPERLINK/);
  assert.match(csvOut, /"'=Bank"/);
  assert.match(csvOut, /"'\+SUM\(1,2\)"/);
});

test('renamed UI localStorage keys migrate existing user preferences without data loss', () => {
  const prev = String.fromCharCode(107, 111, 115, 104);
  const store = new Map([
    [`${prev}-theme`, 'dark'],
    [`${prev}-last-account`, 'acc_upi'],
    [`${prev}-last-category`, 'Food']
  ]);
  const ctx = {
    Math, Number, String, Array, Object, JSON, Set, Map, Date, RegExp,
    parseFloat, parseInt, isNaN,
    console: { log() {}, warn() {}, error() {} },
    localStorage: {
      getItem: k => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    },
    navigator: { onLine: false },
    document: { readyState: 'loading', addEventListener() {}, querySelector: () => null },
    addEventListener() {},
    FinanceStore: { listAccounts: () => [{ id: 'acc_bank', name: '=Bank' }] },
    window: {},
    globalThis: null
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../js/ui.js'), 'utf8'), ctx);
  assert.equal(store.get('finance_tracker_theme'), 'dark');
  assert.equal(store.get('finance_tracker_last_account'), 'acc_upi');
  assert.equal(store.get('finance_tracker_last_category'), 'Food');
});

test('T14 & T24: server sync isolates users, LWW merges, soft deletes, blocks sensitive files, and rate-limits logins', async () => {
  const server = await new Promise(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    // T24: sensitive paths must NOT be served
    for (const p of ['/server.js', '/.env', '/package.json', '/backend/config/db.js']) {
      const r = await request(server, 'GET', p);
      assert.equal(r.status, 404, `Expected 404 for ${p}, got ${r.status}`);
    }

    // Health endpoint
    const h = await request(server, 'GET', '/api/health');
    assert.equal(h.status, 200);
    assert.equal(h.json.success, true);

    // Register User A & User B
    const regA = await request(server, 'POST', '/api/auth/register', { name: 'User A', email: 'a@test.local', password: 'password123' });
    const regB = await request(server, 'POST', '/api/auth/register', { name: 'User B', email: 'b@test.local', password: 'password123' });
    assert.equal(regA.status, 201);
    assert.equal(regB.status, 201);
    const tokenA = regA.json.token;
    const tokenB = regB.json.token;

    // User A syncs an entry (and retries idempotently)
    const entryA = {
      id: 'tx_sync_1', type: 'expense', amountPaise: 30000, accountId: 'acc_upi',
      category: 'Food', note: 'Lunch A', date: '2026-12-26', updatedAt: '2026-12-26T08:00:00.000Z', deletedAt: null
    };
    const s1 = await request(server, 'POST', '/api/sync', { entries: [entryA] }, { Authorization: `Bearer ${tokenA}` });
    const s2 = await request(server, 'POST', '/api/sync', { entries: [entryA] }, { Authorization: `Bearer ${tokenA}` });
    assert.equal(s1.status, 200);
    assert.equal(s2.json.snapshot.entries.length, 1);

    // User B MUST NOT see User A's entry
    const bPull = await request(server, 'GET', '/api/sync', null, { Authorization: `Bearer ${tokenB}` });
    assert.equal(bPull.status, 200);
    assert.equal(bPull.json.snapshot.entries.length, 0);

    // Older update does NOT overwrite newer entry; newer soft delete wins
    const older = { ...entryA, note: 'Stale', updatedAt: '2026-12-26T07:00:00.000Z' };
    const afterStale = await request(server, 'POST', '/api/sync', { entries: [older] }, { Authorization: `Bearer ${tokenA}` });
    assert.equal(afterStale.json.snapshot.entries[0].note, 'Lunch A');

    const del = { ...entryA, updatedAt: '2026-12-26T09:00:00.000Z', deletedAt: '2026-12-26T09:00:00.000Z' };
    const afterDel = await request(server, 'POST', '/api/sync', { entries: [del] }, { Authorization: `Bearer ${tokenA}` });
    assert.equal(afterDel.json.snapshot.entries[0].deletedAt, '2026-12-26T09:00:00.000Z');

    // T21: Advisor without key returns Basic reply
    const aiRes = await request(server, 'POST', '/api/ai/chat', {
      message: 'Can I spend ₹3,000?',
      summary: { income: 20000, spent: 5000, saved: 3000, needsBudget: 10000, wantsBudget: 6000, savingsBudget: 4000, healthScore: 90 }
    }, { Authorization: `Bearer ${tokenA}` });
    assert.equal(aiRes.status, 200);
    assert.equal(aiRes.json.mode, 'basic');
    assert.match(aiRes.json.reply, /Education, not investment advice/i);

    // T24: Repeated wrong logins are blocked with 429
    let lastStatus = 0;
    for (let i = 0; i < 6; i++) {
      const r = await request(server, 'POST', '/api/auth/login', { email: 'a@test.local', password: 'wrong' });
      lastStatus = r.status;
    }
    assert.equal(lastStatus, 429);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
