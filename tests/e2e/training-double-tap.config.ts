/** Throwaway (Equoria-dcpyc.12, review 5). */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /training-double-tap\.spec\.ts$/,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5199', hasTouch: true },
  webServer: {
    command: 'npm --prefix frontend run dev -- --port 5199 --strictPort',
    cwd: '../..',
    url: 'http://localhost:5199',
    timeout: 120_000,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', isMobile: true } },
    { name: 'webkit', use: { browserName: 'webkit', isMobile: true } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
});
