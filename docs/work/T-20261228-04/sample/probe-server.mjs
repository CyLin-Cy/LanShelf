import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PROBE_PORT || 8904);

http.createServer((req, res) => {
  const raw = String(req.url || '/').split('?')[0];
  const name = raw === '/' ? 'via-probe.html' : raw.replace(/^\/+/, '');
  const file = path.resolve(here, name);
  if (!file.startsWith(here) || !fs.existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '0.0.0.0', () => {
  console.log('via-probe listening on ' + port);
});
