// The fake GitHub (tests/fake-github.js) over HTTP, for the local Worker.
// Tests read what was pushed via GET /_files and GET /_log.
import { createServer } from 'node:http';
import { createFakeGitHub } from '../tests/fake-github.js';

export async function startFakeGitHub(options) {
  const gh = createFakeGitHub(options);
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    let out;
    if (req.url === '/_files') out = Response.json(await gh.files());
    else if (req.url === '/_log') out = Response.json(await gh.log());
    else {
      out = await gh.fetch(`http://x${req.url}`, {
        method: req.method, body: body || undefined, headers: { authorization: req.headers.authorization },
      });
    }
    res.writeHead(out.status, { 'content-type': 'application/json' });
    res.end(await out.text());
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, stop: () => server.close() };
}
