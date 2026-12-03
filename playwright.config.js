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
    { name: 'chromium', testMatch: /(editor|week)\.spec\.js/, use: { ...devices['Desktop Chrome'], viewport: { width: 1000, height: 800 } } },
    { name: 'webkit', testMatch: /(editor|week)\.spec\.js/, use: { ...devices['Desktop Safari'], viewport: { width: 1000, height: 800 } } },
    // Touch emulation (Chromium; headless WebKit's touch/mouse coordinates are unreliable here).
    { name: 'touch', testMatch: 'touch.spec.js', use: { ...devices['Pixel 7'] } },
  ],
});
