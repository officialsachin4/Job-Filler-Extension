// Serves tests/mocks on http://localhost:5173 so you can try the extension on mock application pages.
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
const root = new URL('./mocks/', import.meta.url).pathname;
createServer((req, res) => {
  const p = req.url === '/' ? '/index.html' : normalize(req.url.split('?')[0]).replace(/^(\.\.[/\\])+/, '');
  try { res.writeHead(200, { 'content-type': extname(p) === '.html' ? 'text/html' : 'text/plain' }); res.end(readFileSync(join(root, p))); }
  catch { res.writeHead(404); res.end('not found'); }
}).listen(5173, () => console.log('Mock pages:', readdirSync(root).map((f) => `http://localhost:5173/${f}`).join('\n  ')));
