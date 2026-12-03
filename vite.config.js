import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';

const commit = (() => {
  try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'nogit'; }
})();

export default defineConfig({
  // Shown in the debug panel, so you can tell which build a device is running.
  define: { __BUILD__: JSON.stringify(`${commit} ${new Date().toISOString().slice(5, 16).replace('T', ' ')}`) },
  server: {
    host: true,
    // npm run dev:server: send /api to the local Worker (wrangler dev on 8787).
    // The Worker refuses writes whose Origin isn't its own, so present ours as its.
    proxy: process.env.VITE_BACKEND === 'server' ? {
      '/api': {
        target: 'http://localhost:8787',
        configure: (proxy) => proxy.on('proxyReq', (req) => {
          if (req.getHeader('origin')) req.setHeader('origin', 'http://localhost:8787');
        }),
      },
    } : undefined,
  },
  test: {
    include: ['tests/**/*.test.js'],
  },
});
