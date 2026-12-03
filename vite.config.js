import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';

const commit = (() => {
  try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'nogit'; }
})();

export default defineConfig({
  // Shown in the debug panel, so you can tell which build a device is running.
  define: { __BUILD__: JSON.stringify(`${commit} ${new Date().toISOString().slice(5, 16).replace('T', ' ')}`) },
  server: { host: true },
  test: {
    include: ['tests/**/*.test.js'],
  },
});
