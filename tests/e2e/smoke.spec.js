const { test, expect } = require('@playwright/test');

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
    if (url.includes('/api/transactions')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, count: 0, transactions: [] })
      });
    }
    if (url.includes('/api/budget')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          budget: { total: 15000, needs: 7500, wants: 4500, savings: 3000, savingsGoal: 3000 }
        })
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true })
    });
  });

  // Provide a lightweight Chart.js stub so offline smoke tests work until T22 self-hosts Chart.js
  await page.route('https://cdn.jsdelivr.net/**', route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: 'window.Chart = class Chart { constructor() {} destroy() {} update() {} }; Chart.defaults = { font: {}, color: "" };'
  }));
}

test('opens every screen at 390x844 (Asia/Kolkata) with no console errors', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore network abort messages for blocked external CDN
      if (text.includes('ERR_FAILED') && text.includes('jsdelivr')) return;
      consoleErrors.push(text);
    }
  });
  page.on('pageerror', err => pageErrors.push(String(err)));

  await mockApi(page);
  await page.goto('/');

  // Public screens
  await expect(page.locator('#landing-page')).toBeVisible();
  await page.evaluate(() => navigateTo('login'));
  await expect(page.locator('#login-page')).toBeVisible();
  await page.evaluate(() => navigateTo('register'));
  await expect(page.locator('#register-page')).toBeVisible();

  // Simulate logged-in session
  await page.evaluate(() => {
    localStorage.setItem('finance_tracker_token', 'fake-token');
    localStorage.setItem('finance_tracker_user', JSON.stringify({
      id: 'u1',
      name: 'Test User',
      email: 'test@example.com'
    }));
    showAppLayout();
  });

  const appScreens = ['home', 'stats', 'analytics', 'income', 'reports', 'recurring', 'ai', 'settings', 'profile'];
  for (const screen of appScreens) {
    await page.evaluate(s => navigateTo(s), screen);
    await page.waitForTimeout(1100);
    await expect(page.locator('#app')).toBeVisible();
  }

  expect(pageErrors, `Page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `Console errors: ${consoleErrors.join('\n')}`).toEqual([]);
});
