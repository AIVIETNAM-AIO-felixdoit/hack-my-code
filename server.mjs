// Local server: static files from public/ plus the functions in api/ (the same files Vercel runs).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch { /* no .env: AI buttons fall back */ }

const root = fileURLToPath(new URL('public', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml' };
const apis = new Set(['explain', 'debrief', 'adapt']);
const port = Number(process.env.PORT) || 3050;

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const api = pathname.match(/^\/api\/(\w+)$/)?.[1];
  if (api && apis.has(api)) {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 50000) return res.writeHead(413).end();
    }
    try { req.body = JSON.parse(raw || '{}'); } catch { return res.writeHead(400).end(); }
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (data) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
    const { default: handler } = await import(`./api/${api}.js`);
    return handler(req, res);
  }
  const file = normalize(join(root, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(root + sep)) return res.writeHead(403).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, () => console.log(`Hack My Code: http://localhost:${port}`));
