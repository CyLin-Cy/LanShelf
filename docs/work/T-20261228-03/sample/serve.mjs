import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = process.env.PROTO_HOST || '0.0.0.0';
const PORT = Number(process.env.PROTO_PORT || 8903);
const ROUTES = new Map([
  ['/', 'via-fs-proto.html'],
  ['/via-fs-proto.html', 'via-fs-proto.html'],
  ['/test.mp4', 'test.mp4'],
]);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mp4': 'video/mp4',
};

function now() {
  return new Date().toISOString().slice(11, 19);
}

const server = http.createServer((req, res) => {
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('method not allowed\n');
    return;
  }
  let pathname = '/';
  try {
    pathname = new URL(String(req.url || '/'), 'http://localhost').pathname;
  } catch (_) {
    pathname = '';
  }
  const name = ROUTES.get(pathname);
  if (!name) {
    console.log(now(), method, pathname || '(bad url)', '404');
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('not found\n');
    return;
  }
  const file = path.join(ROOT, name);
  let stat;
  try {
    stat = fs.statSync(file);
  } catch (err) {
    console.log(now(), method, pathname, 'missing', err.code || err.message);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('fixture missing\n');
    return;
  }
  let start = 0;
  let end = stat.size - 1;
  let status = 200;
  const range = String(req.headers.range || '');
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size });
      res.end();
      return;
    }
    if (m[1] === '' && m[2] !== '') {
      const suffix = Number(m[2]);
      start = Math.max(0, stat.size - suffix);
    } else if (m[1] !== '') {
      start = Number(m[1]);
    }
    if (m[2] !== '' && m[1] !== '') end = Math.min(Number(m[2]), stat.size - 1);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= stat.size || end < start) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size });
      res.end();
      return;
    }
    status = 206;
  }
  const headers = {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (status === 206) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
  console.log(now(), method, pathname, status, start + '-' + end + '/' + stat.size, 'ua=' + String(req.headers['user-agent'] || '').slice(0, 180));
  res.writeHead(status, headers);
  if (method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', (err) => {
    console.log(now(), method, pathname, 'stream-error', err.code || err.message);
    try { res.destroy(); } catch (_) {}
  });
  stream.pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log('[via-fs-proto] listening http://' + HOST + ':' + PORT + '/ root=' + ROOT);
});

function shutdown(signal) {
  console.log('[via-fs-proto] shutdown ' + signal);
  server.close(() => process.exit(0));
  server.closeAllConnections?.();
  setTimeout(() => process.exit(0), 1200).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
