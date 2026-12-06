import { defineConfig, devices } from '@playwright/test';

// Browser tests for cursor/selection behavior (prototype.md T1–T10, T13).
// WebKit stands in for Safari.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5179', viewport: { width: 1000, height: 800 } },
  webServer: [
    { command: 'npx vite --port 5179 --strictPort', url: 'http://localhost:5179', reuseExistingServer: true },
    // The built app on a local Worker + D1, for e2e/server.spec.js.
    { command: 'node tests-server/serve.mjs 8791', url: 'http://localhost:8791', reuseExistingServer: true, timeout: 120000 },
  ],
  projects: [
    { name: 'chromium', testMatch: /(editor|week|move|links)\.spec\.js/, use: { ...devices['Desktop Chrome'], viewport: { width: 1000, height: 800 } } },
    { name: 'webkit', testMatch: /(editor|week|move|links)\.spec\.js/, use: { ...devices['Desktop Safari'], viewport: { width: 1000, height: 800 } } },
    // Touch emulation (Chromium; headless WebKit's touch/mouse coordinates are unreliable here).
    { name: 'touch', testMatch: 'touch.spec.js', use: { ...devices['Pixel 7'] } },
    // Against the real Worker + D1 (two "devices" = two browser contexts).
    { name: 'server', testMatch: 'server.spec.js', fullyParallel: false, use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:8791', viewport: { width: 1000, height: 800 } } },
  ],
});
