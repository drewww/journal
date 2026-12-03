import { defineConfig, devices } from '@playwright/test';

// Browser tests for cursor/selection behavior (prototype.md T1–T10, T13).
// WebKit stands in for Safari.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5179', viewport: { width: 1000, height: 800 } },
  webServer: {
    command: 'npx vite --port 5179 --strictPort',
    url: 'http://localhost:5179',
    reuseExistingServer: true,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1000, height: 800 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1000, height: 800 } } },
  ],
});
