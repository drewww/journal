// Serve the built app + Worker locally for the browser tests against the
// real server (Playwright starts this). Stops on SIGTERM.
import { startServer } from './server.js';

const port = Number(process.argv[2] ?? 8791);
const server = await startServer({ port, build: true });
console.log(`journal test server on ${server.url}`);
const stop = () => { server.stop(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
setInterval(() => {}, 1 << 30);
