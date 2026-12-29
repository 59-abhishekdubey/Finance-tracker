const { test, expect } = require('@playwright/test');

async function setupAuthedPage(page) {
  await page.route('**/api/**', async route => {
    const url = route.request().url();
    if (url.includes('/api/sync')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, serverTime: new Date().toISOString() })
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true })
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem('finance_tracker_token', 'fake-token');
    localStorage.setItem('finance_tracker_tour_done', 'true');
    localStorage.setItem('finance_tracker_user', JSON.stringify({
      id: 'u1', name: 'Owner', email: 'owner@example.com'
    }));
  });
  await page.goto('/');
  await expect(page.locator('.hero-card')).toBeVisible();
}

test('T10: Quick entry focuses amount, supports A shortcut, remembers last account/category, saves in 2 taps', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setupAuthedPage(page);

  await page.keyboard.press('a');
  const amtInput = page.locator('#amt');
  await expect(amtInput).toBeFocused();

  await amtInput.fill('180');
  await page.click('.btn-primary[data-a="save"]'); // 1 tap save (preselected category/account)
  await expect(page.locator('.hero-card')).toBeVisible();
  await expect(page.locator('.kpi-val').first()).toHaveText('₹180');
});

test('T11, T12, T13: Transfers, savings/goals, and loans follow SPEC.md money rules', async ({ page }) => {
  await setupAuthedPage(page);

  const results = await page.evaluate(() => {
    const S = FinanceStore;
    const m = S.monthKey(0);
    S.saveAccount({ id: 'acc_bank', name: 'Bank', openingBalancePaise: 1000000 }); // ₹10,000
    S.saveAccount({ id: 'acc_upi', name: 'UPI', openingBalancePaise: 100000 });   // ₹1,000
    S.saveAccount({ id: 'acc_cash', name: 'Cash', openingBalancePaise: 50000 });  // ₹500

    // Income ₹15,000, Expense ₹2,000, Transfer ₹3,000 Bank->UPI
    S.addEntry({ type: 'income', amount: 15000, category: 'Salary', accountId: 'acc_bank', date: `${m}-01` });
    S.addEntry({ type: 'expense', amount: 2000, category: 'Food', accountId: 'acc_upi', date: `${m}-02` });
    S.addEntry({ type: 'transfer', amount: 3000, category: 'Transfer', accountId: 'acc_bank', toAccountId: 'acc_upi', date: `${m}-03` });

    // Goal + Save ₹2,500
    const goal = S.saveGoal({ name: 'Emergency fund', target: 30000 });
    S.addEntry({ type: 'save', amount: 2500, category: 'Savings', accountId: 'acc_bank', goalId: goal.id, date: `${m}-04` });

    // Lend ₹1,000, part repay ₹400
    const p = S.savePerson({ name: 'Ravi' });
    S.addEntry({ type: 'lend', amount: 1000, category: 'Loan', accountId: 'acc_cash', personId: p.id, date: `${m}-05` });
    S.addEntry({ type: 'repay', amount: 400, category: 'Loan', accountId: 'acc_cash', personId: p.id, repayDirection: 'in', date: `${m}-06` });

    const sum = S.calculateMonthlySummary(m);
    return {
      income: sum.incomePaise,
      spent: sum.spentPaise,
      saved: sum.totalSavedPaise,
      bank: S.calculateAccountBalancePaise('acc_bank'),
      upi: S.calculateAccountBalancePaise('acc_upi'),
      cash: S.calculateAccountBalancePaise('acc_cash'),
      goalProg: S.calculateGoalProgressPaise(goal.id),
      raviBal: S.calculatePersonBalancePaise(p.id)
    };
  });

  expect(results.income).toBe(1500000);
  expect(results.spent).toBe(200000);  // transfers, save, loans excluded!
  expect(results.saved).toBe(250000);
  expect(results.bank).toBe(1000000 + 1500000 - 300000 - 250000);
  expect(results.upi).toBe(100000 + 300000 - 200000);
  expect(results.cash).toBe(50000 - 100000 + 40000);
  expect(results.goalProg).toBe(250000);
  expect(results.raviBal).toBe(60000); // ₹600 still owed after ₹400 part repay
});

test('T15, T16, T18, T19, T24: Backup/restore, CSV dedupe, 1-year perf <1s, print media, XSS escaping', async ({ page }) => {
  await setupAuthedPage(page);

  // T15: Backup -> wipe -> restore gives identical totals
  const backupCheck = await page.evaluate(async () => {
    const S = FinanceStore;
    const m = S.monthKey(0);
    S.addEntry({ type: 'income', amount: 12000, category: 'Salary', date: `${m}-01` });
    S.addEntry({ type: 'expense', amount: 450, category: 'Food', note: '<img src=x onerror="window.__xss=1">', date: `${m}-02` });
    const beforeBal = S.calculateTotalBalancePaise();
    const beforeSum = S.calculateMonthlySummary(m);
    const snap = S.exportAll();
    S.clearInMemoryForLogout();
    await S.replaceAll(snap);
    return {
      sameBal: S.calculateTotalBalancePaise() === beforeBal,
      sameSpent: S.calculateMonthlySummary(m).spentPaise === beforeSum.spentPaise,
      xss: window.__xss || 0
    };
  });
  expect(backupCheck.sameBal).toBe(true);
  expect(backupCheck.sameSpent).toBe(true);
  expect(backupCheck.xss).toBe(0);

  // T24: HTML note renders as escaped literal text in History
  await page.evaluate(() => FinanceUI.navigate('history'));
  await expect(page.locator('.tx-name').first()).toContainText('<img src=x onerror=');
  expect(await page.evaluate(() => window.__xss || 0)).toBe(0);

  // T18: Full year (365 entries) renders 12-month view in under 1 second
  const elapsedMs = await page.evaluate(() => {
    const S = FinanceStore;
    for (let i = 0; i < 365; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      S.addEntry({ type: i % 10 === 0 ? 'income' : 'expense', amount: 150 + (i % 50), category: 'Food', date: S.localDateString(d) });
    }
    const t0 = performance.now();
    FinanceUI.navigate('review', 'year');
    return performance.now() - t0;
  });
  expect(elapsedMs).toBeLessThan(1000);

  // T19: Print styles hide nav/header and keep ticked sections while hiding unticked
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.printonly')).toBeVisible();
  await expect(page.locator('nav#nav')).toBeHidden();
  await expect(page.locator('canvas#ch-trend')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
});

test('T22: App opens and saves an entry while offline', async ({ page, context }) => {
  await setupAuthedPage(page);
  await page.waitForTimeout(300);
  await context.setOffline(true);

  await page.evaluate(() => FinanceUI.navigate('add'));
  await page.locator('#amt').fill('99');
  await page.click('.btn-primary[data-a="save"]');
  await expect(page.locator('#sync-badge')).toContainText('Offline');
  await expect(page.locator('.kpi-val').first()).toHaveText('₹99');

  await context.setOffline(false);
});

test('T16: Importing the same CSV file twice adds nothing the second time', async ({ page }) => {
  await setupAuthedPage(page);
  await page.evaluate(() => FinanceUI.navigate('more', 'import'));

  const csvContent = 'Date,Amount,Description,Type\n2026-12-10,250,Coffee Shop,Debit\n2026-12-11,1500,Freelance Gig,Credit\n';
  const filePayload = { name: 'HDFC-dec.csv', mimeType: 'text/csv', buffer: Buffer.from(csvContent) };

  await page.setInputFiles('#csv-file', filePayload);
  await expect(page.locator('[data-a="csv-import-confirm"]')).toContainText('Import selected (2)');
  await page.click('[data-a="csv-import-confirm"]');
  expect(await page.evaluate(() => FinanceStore.listEntries().length)).toBe(2);

  // Import the exact same file a second time -> 0 selected (both flagged Duplicate)
  await page.setInputFiles('#csv-file', filePayload);
  await expect(page.locator('[data-a="csv-import-confirm"]')).toContainText('Import selected (0)');
  await page.click('[data-a="csv-import-confirm"]');
  expect(await page.evaluate(() => FinanceStore.listEntries().length)).toBe(2);
});

test('Phase 1-3 Audit: CSP headers, multi-viewport responsiveness (1440/1280/820/768/375), onboarding tour, and corrupt restore rejection', async ({ page }) => {
  const cspViolations = [];
  page.on('console', msg => {
    if (/content security policy|refused to/i.test(msg.text())) cspViolations.push(msg.text());
  });
  await page.route('**/api/**', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ success: true })
  }));
  await page.addInitScript(() => {
    localStorage.setItem('finance_tracker_token', 'fake-token');
    localStorage.setItem('finance_tracker_user', JSON.stringify({ id: 'u1', name: 'Owner', email: 'owner@example.com' }));
  });

  const resp = await page.goto('/');
  const headers = resp.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['strict-transport-security']).toContain('max-age=63072000');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['content-security-policy']).not.toMatch(/script-src[^;]*unsafe-inline/);

  // Onboarding tour auto-shows once for new signed-in user
  await expect(page.locator('#tour-modal')).toBeVisible();
  await page.click('#tour-next');
  await expect(page.locator('#tour-modal')).toContainText('Step 2 of 5');
  await page.click('#tour-skip');
  await expect(page.locator('#tour-modal')).toBeHidden();
  await page.reload();
  await expect(page.locator('#tour-modal')).toBeHidden();

  // Replay tour from Settings
  await page.evaluate(() => FinanceUI.navigate('more', 'settings'));
  await page.click('[data-a="tour"]');
  await expect(page.locator('#tour-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#tour-modal')).toBeHidden();

  // Multi-viewport overflow audit (1440, 1280, 820, 768, 375)
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 820, height: 1180 },
    { width: 768, height: 1024 },
    { width: 375, height: 812 }
  ]) {
    await page.setViewportSize(vp);
    await page.evaluate(() => FinanceUI.navigate('home'));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `Overflow at ${vp.width}x${vp.height}`).toBe(false);
  }

  // Corrupt JSON restore must fail gracefully without crashing
  await page.evaluate(() => FinanceUI.navigate('more', 'settings'));
  await page.setInputFiles('#restore-file', {
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{not-valid-json')
  });
  await expect(page.locator('#toast')).toContainText('Could not read JSON backup');

  // Verify zero CSP violations across entire session
  expect(cspViolations, `CSP violations: ${cspViolations.join('\n')}`).toEqual([]);
});

test('Auth UX & cross-device sync: inline validation, password toggle, guest mode, Register -> Add -> wipe IndexedDB/localStorage -> Login restores data, Logout isolates accounts', async ({ page }) => {
  const consoleErrors = [];
  const cspViolations = [];
  page.on('console', msg => {
    const txt = msg.text();
    if (/content security policy|refused to/i.test(txt)) cspViolations.push(txt);
    else if (msg.type() === 'error') consoleErrors.push(txt);
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  // Auth screen polish checks
  await expect(page.locator('#auth-form')).toBeVisible();
  await expect(page.locator('.auth-note')).toContainText('syncs');

  // Switch to Sign Up tab and test inline validation
  await page.click('[data-a="auth-switch:register"]');
  await page.click('#auth-form button[type="submit"]');
  await expect(page.locator('.field-err').first()).toBeVisible();

  // Password show/hide toggle
  await expect(page.locator('#auth-pass')).toHaveAttribute('type', 'password');
  await page.click('[data-a="toggle-pass"]');
  await expect(page.locator('#auth-pass')).toHaveAttribute('type', 'text');
  await page.click('[data-a="toggle-pass"]');
  await expect(page.locator('#auth-pass')).toHaveAttribute('type', 'password');

  // Guest / offline mode stays available and shows "Sign in to sync"
  await page.click('[data-a="guest-mode"]');
  await expect(page.locator('#sync-badge')).toContainText('Sign in to sync');
  await expect(page.locator('.nav-account')).toContainText('Sign in to sync');
  await page.click('#sync-badge');
  await expect(page.locator('#auth-form')).toBeVisible();

  // Register real User 1 against backend
  const email1 = `sync1-${Date.now()}@example.com`;
  await page.click('[data-a="auth-switch:register"]');
  await page.fill('#auth-name', 'Sync One');
  await page.fill('#auth-email', email1);
  await page.fill('#auth-pass', 'password123');
  await page.click('#auth-form button[type="submit"]');
  await expect(page.locator('.hero-card')).toBeVisible();
  // Dismiss onboarding tour if visible
  if (await page.locator('#tour-skip').isVisible()) await page.click('#tour-skip');
  await expect(page.locator('.nav-account')).toContainText('Sync One');

  // Add an expense + goal + loan and wait for auto-sync
  await page.evaluate(() => {
    const S = FinanceStore;
    const m = S.monthKey(0);
    S.addEntry({ type: 'expense', amount: 420, category: 'Food', note: 'Cross-device biryani', date: `${m}-05` });
    const g = S.saveGoal({ name: 'Phone fund', target: 20000 });
    S.addEntry({ type: 'save', amount: 1500, category: 'Savings', goalId: g.id, note: 'Phone stash', date: `${m}-06` });
  });
  await page.waitForTimeout(1000);
  await page.click('[data-a="tab:more"]');
  await page.click('[data-a="sub:settings"]');
  await page.click('[data-a="sync-now"]');
  await expect(page.locator('#sync-badge')).toContainText('Synced');

  // Simulate fresh browser/device: wipe IndexedDB + localStorage and reload
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise(resolve => {
      const req = indexedDB.deleteDatabase('finance_tracker_db');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload();
  await expect(page.locator('#auth-form')).toBeVisible();

  // Login again as User 1 -> must pull entry & goal back from server
  await page.fill('#auth-email', email1);
  await page.fill('#auth-pass', 'password123');
  await page.click('#auth-form button[type="submit"]');
  await expect(page.locator('.hero-card')).toBeVisible();
  if (await page.locator('#tour-skip').isVisible()) await page.click('#tour-skip');
  await expect.poll(async () => {
    return page.evaluate(() => FinanceStore.listEntries().some(e => e.note === 'Cross-device biryani' && e.amountPaise === 42000));
  }, { timeout: 5000 }).toBe(true);
  expect(await page.evaluate(() => FinanceStore.listGoals().some(g => g.name === 'Phone fund'))).toBe(true);

  // Logout clears token & local data; User 2 MUST NOT see User 1's entry
  await page.click('.nav-account [data-a="logout"]');
  await expect(page.locator('#auth-form')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('finance_tracker_token'))).toBeNull();

  const email2 = `sync2-${Date.now()}@example.com`;
  await page.click('[data-a="auth-switch:register"]');
  await page.fill('#auth-name', 'Sync Two');
  await page.fill('#auth-email', email2);
  await page.fill('#auth-pass', 'password123');
  await page.click('#auth-form button[type="submit"]');
  await expect(page.locator('.hero-card')).toBeVisible();
  if (await page.locator('#tour-skip').isVisible()) await page.click('#tour-skip');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => FinanceStore.listEntries().length)).toBe(0);
  expect(await page.evaluate(() => FinanceStore.listGoals().length)).toBe(0);

  expect(cspViolations, `CSP violations: ${cspViolations.join('\n')}`).toEqual([]);
  expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
});

test('Charts: all 4 Review charts render drawn pixels in Light & Dark mode and Y-axis ticks stay unique', async ({ page }) => {
  const cspViolations = [];
  const consoleErrors = [];
  page.on('console', msg => {
    const txt = msg.text();
    if (/content security policy|refused to/i.test(txt)) cspViolations.push(txt);
    else if (msg.type() === 'error') consoleErrors.push(txt);
  });

  await setupAuthedPage(page);
  await page.evaluate(() => {
    const S = FinanceStore;
    const m = S.monthKey(0);
    S.addEntry({ type: 'income', amount: 15000, category: 'Salary', date: `${m}-01` });
    S.addEntry({ type: 'expense', amount: 1200, category: 'Food', date: `${m}-02` });
    S.addEntry({ type: 'expense', amount: 1400, category: 'Travel', date: `${m}-03` });
    S.addEntry({ type: 'save', amount: 3000, category: 'Savings', date: `${m}-04` });
    FinanceUI.navigate('review');
  });

  // Verify Y-axis short formatter produces unique labels (no duplicate ₹1k ticks)
  const ticks = await page.evaluate(() => [0, 500, 1000, 1200, 1400, 1500, 2000, 100000, 150000].map(v => FinanceCharts.inrShort(v)));
  expect(ticks).toEqual(['₹0', '₹500', '₹1k', '₹1.2k', '₹1.4k', '₹1.5k', '₹2k', '₹1L', '₹1.5L']);
  expect(new Set(ticks).size).toBe(ticks.length);

  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => {
      document.documentElement.dataset.theme = t;
      FinanceUI.navigate('review');
    }, theme);
    await page.waitForTimeout(150);
    const stats = await page.evaluate(() => ['ch-trend', 'ch-daily', 'ch-donut', 'ch-week'].map(id => {
      const c = document.getElementById(id);
      if (!c) return { id, drawnPixels: 0 };
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let nonZero = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) nonZero++;
      return { id, drawnPixels: nonZero };
    }));
    for (const s of stats) {
      expect(s.drawnPixels, `Expected non-blank canvas ${s.id} in ${theme} mode`).toBeGreaterThan(500);
    }
  }

  expect(cspViolations).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
