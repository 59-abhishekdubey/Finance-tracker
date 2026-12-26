const { test, expect } = require('@playwright/test');
const path = require('node:path');
const fs = require('node:fs');

async function mockApi(page) {
  await page.route('**/api/**', async route => {
    const url = route.request().url();
    if (url.includes('/api/auth/me')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          user: { id: 'u1', name: 'Test User', email: 'test@example.com' }
        })
      });
    }
    if (url.includes('/api/sync')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, serverTime: new Date().toISOString() })
      });
    }
    if (url.includes('/api/ai/chat')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          mode: 'basic',
          reply: 'Education, not investment advice. Keep an emergency fund first.'
        })
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true })
    });
  });
}

async function seedAuth(page) {
  await page.addInitScript(() => {
    localStorage.setItem('finance_tracker_token', 'fake-token');
    localStorage.setItem('finance_tracker_tour_done', 'true');
    localStorage.setItem('finance_tracker_user', JSON.stringify({
      id: 'u1', name: 'Test User', email: 'test@example.com'
    }));
  });
}

test('opens every Finance Tracker screen at 390x844 (Asia/Kolkata) with no console errors or horizontal overflow', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', err => pageErrors.push(String(err)));

  await mockApi(page);
  await page.goto('/');

  // Auth screens
  await expect(page.locator('#auth-form')).toBeVisible();
  await page.click('[data-a="auth-switch:register"]');
  await expect(page.locator('#auth-name')).toBeVisible();
  await page.click('[data-a="auth-switch:login"]');

  // Logged in
  await page.evaluate(() => {
    localStorage.setItem('finance_tracker_token', 'fake-token');
    localStorage.setItem('finance_tracker_user', JSON.stringify({
      id: 'u1', name: 'Test User', email: 'test@example.com'
    }));
    FinanceUI.render();
  });

  // No "Sample data" badge allowed
  await expect(page.locator('.pill-demo')).toHaveCount(0);
  await expect(page.locator('#sync-badge')).toBeVisible();

  const routes = [
    ['home', ''],
    ['add', ''],
    ['history', ''],
    ['review', ''],
    ['review', 'year'],
    ['more', ''],
    ['more', 'accounts'],
    ['more', 'goals'],
    ['more', 'debts'],
    ['more', 'recurring'],
    ['more', 'advice'],
    ['more', 'chat'],
    ['more', 'import'],
    ['more', 'settings']
  ];

  for (const [tab, sub] of routes) {
    await page.evaluate(([t, s]) => FinanceUI.navigate(t, s), [tab, sub]);
    await expect(page.locator('#app')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `Horizontal overflow on ${tab}/${sub} at 390x844`).toBe(false);
  }

  expect(pageErrors, `Page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
});

test('theme toggle persists across reload and captures light/dark screenshots at 390x844 and 1280x800', async ({ page }) => {
  const shotsDir = path.resolve(__dirname, '../../agent-kit/shots');
  fs.mkdirSync(shotsDir, { recursive: true });

  await mockApi(page);
  await seedAuth(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('finance_tracker_theme', 'light');
    document.documentElement.dataset.theme = 'light';
    FinanceUI.render();
  });
  await page.screenshot({ path: path.join(shotsDir, 'app-home-mobile-light.png'), fullPage: true });

  // Switch to dark via UI button and reload to confirm persistence
  await page.click('header.top [data-a="theme"]');
  const saved = await page.evaluate(() => localStorage.getItem('finance_tracker_theme'));
  expect(saved).toBe('dark');
  await page.reload();
  const afterReload = await page.evaluate(() => document.documentElement.dataset.theme);
  expect(afterReload).toBe('dark');
  await page.screenshot({ path: path.join(shotsDir, 'app-home-mobile-dark.png'), fullPage: true });

  // Desktop 1280x800 dark + light
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => FinanceUI.navigate('home'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false);
  await page.screenshot({ path: path.join(shotsDir, 'app-home-desktop-dark.png'), fullPage: true });

  await page.click('header.top [data-a="theme"]');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  await page.screenshot({ path: path.join(shotsDir, 'app-home-desktop-light.png'), fullPage: true });

  // Compare mock screenshots (light mobile + desktop)
  await page.goto('file:///' + path.resolve(__dirname, '../../agent-kit/design', fs.readdirSync(path.resolve(__dirname, '../../agent-kit/design')).find(f => f.endsWith('.html'))).replace(/\\/g, '/'));
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(shotsDir, 'mock-home-mobile-light.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: path.join(shotsDir, 'mock-home-desktop-light.png'), fullPage: true });
});
