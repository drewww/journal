// Integration tests against a local Worker (wrangler dev + local D1).
// Run: npm run test:server
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests-server/**/*.test.js'],
    globalSetup: ['tests-server/global-setup.js'],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
