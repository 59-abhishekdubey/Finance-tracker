const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5055',
    channel: 'chrome',
    viewport: { width: 390, height: 844 },
    timezoneId: 'Asia/Kolkata',
    headless: true
  },
  webServer: {
    command: 'node server.js',
    url: 'http://localhost:5055/health',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      ...process.env,
      PORT: '5055',
      SKIP_DB: 'true',
      NODE_ENV: 'test',
      JWT_SECRET: 'test-jwt-secret-local-only',
      FRONTEND_URL: 'http://localhost:5055'
    }
  }
});
