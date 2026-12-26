import { defineConfig } from '@playwright/test';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error('Set TEST_DATABASE_URL to an empty PostgreSQL database');
}

// Build the API and the screen first: npm run build && npm run build:web
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:3100', channel: 'chrome' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 940 } } },
    {
      name: 'phone',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true },
    },
  ],
  webServer: {
    command: 'npx drizzle-kit migrate && node dist/main',
    cwd: '..',
    url: 'http://localhost:3100/tasks',
    env: {
      DATABASE_URL: databaseUrl,
      JWT_SECRET: 'browser-test-secret',
      PORT: '3100',
    },
  },
});
