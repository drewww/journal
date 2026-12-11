import { defineConfig, devices } from '@playwright/test';

// Browser tests for cursor/selection behavior and the rest of the app.
// WebKit stands in for Safari.
//
// A server already running on these ports is reused, whichever checkout
// started it. So when two worktrees run tests at once, give each its own:
//   E2E_PORT=5279 E2E_SERVER_PORT=8891 npm run test:browser
const port = Number(process.env.E2E_PORT ?? 5179);              // vite (the app, sample data)
const serverPort = Number(process.env.E2E_SERVER_PORT ?? 8791); // the built app on a local Worker + D1
const app = `http://localhost:${port}`;
const server = `http://localhost:${serverPort}`;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: app, viewport: { width: 1000, height: 800 } },
  webServer: [
    { command: `npx vite --port ${port} --strictPort`, url: app, reuseExistingServer: true },
    // For e2e/server.spec.js.
    { command: `node tests-server/serve.mjs ${serverPort}`, url: server, reuseExistingServer: true, timeout: 120000 },
  ],
  projects: [
    { name: 'chromium', testMatch: /(editor|week|move|links|calendar|collapse|search|mentions|people)\.spec\.js/, use: { ...devices['Desktop Chrome'], viewport: { width: 1000, height: 800 } } },
    { name: 'webkit', testMatch: /(editor|week|move|links|calendar|collapse|search|mentions|people)\.spec\.js/, use: { ...devices['Desktop Safari'], viewport: { width: 1000, height: 800 } } },
    // Touch emulation (Chromium; headless WebKit's touch/mouse coordinates are unreliable here).
    { name: 'touch', testMatch: /touch\.spec\.js/, use: { ...devices['Pixel 7'] } },
    // Against the real Worker + D1 (two "devices" = two browser contexts).
    { name: 'server', testMatch: 'server.spec.js', fullyParallel: false, use: { ...devices['Desktop Chrome'], baseURL: server, viewport: { width: 1000, height: 800 } } },
  ],
});
