import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e',
  // These five white-box checks import Vite source modules; production uses the UI tests instead.
  testIgnore: process.env.PUBLIC_SECURITY_TEST === '1' ? ['**/avatar-contact.spec.ts', '**/tracking.spec.ts'] : [],
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:5173',
    channel: 'msedge',
    headless: true,
    viewport: { width: 1440, height: 1000 },
  },
  reporter: 'list',
});
