/** Throwaway (Equoria-dcpyc.12): the one browser spec, with the frontend alone. */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /training-(rows-still|double-tap)\.spec\.ts$/,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5199', screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm --prefix frontend run dev -- --port 5199 --strictPort',
    url: 'http://localhost:5199',
    timeout: 120_000,
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
});
