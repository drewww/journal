import { defineConfig } from 'vite';
import { existsSync, readFileSync } from 'node:fs';

// The journal's time zone, from your settings (journal.config.json), for
// builds (what you deploy). The dev server, tests and test builds
// (JOURNAL_TEST=1) use the default in src/week/dates.js, so expected dates
// hold on any machine.
function configuredTimeZone(command) {
  if (command !== 'build' || process.env.VITEST || process.env.JOURNAL_TEST) return null;
  const file = process.env.JOURNAL_CONFIG ?? new URL('./journal.config.json', import.meta.url);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).timeZone ?? null : null;
}

export default defineConfig(({ command }) => {
  const timeZone = configuredTimeZone(command);
  return {
    define: timeZone ? { __TIME_ZONE__: JSON.stringify(timeZone) } : {},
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
  };
});
