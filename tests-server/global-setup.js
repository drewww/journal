import { startServer } from './server.js';

let server;
export async function setup({ provide }) {
  server = await startServer({ port: 8790 });
  provide('serverUrl', server.url);
}
export async function teardown() {
  server?.stop();
}
