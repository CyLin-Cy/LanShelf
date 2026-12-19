/* 派生文档正文缓存体检 (docacheck, 2026-12-15 建; 架构评测 3.1+3.2 的 A-1b).

   钉住什么 (每次 / 与 /settings 组装 1.35MB / 1.72MB 的活不再每请求做一遍):
     1  命中内容正确: 对 / 与 /settings 先各发一次预热, 再取 200:
        a) 不压正文与"不经缓存"的现成基准逐字节一致? 这里不另写一份组装, 改为
           校验结构不变量: 含 __FB_THEME_ATTRS__ 替换后的 data-theme-pref 属性,
           设置页含 data-page="settings" 与 <style> 内联 app.css 片段;
        b) 带 Accept-Encoding: gzip 时 gunzip 后与不压正文逐字节一致, 两种表示同 ETag,
           Vary: Accept-Encoding;
        c) 304: 拿任一表示的 ETag + If-None-Match 回 304, 正文 0 字节, ETag 相同.
     2  主题变体各自成条且正确: auto / light / dark 三档的 ETag 不同, 每档正文的
        data-theme-pref 与 data-theme 对应, 且重复请求命中同一条 (同 ETag).
     3  缓存是活的: 命中路径 (服务端函数内耗时) 中位 < 0.2ms (草案验收判据).
        - 临时副本里给 serveIndex / serveSettings 埋点, 记录入口到 res.writeHead(200) 之前的耗时;
          仓库里的 server.js 不改.
     4  失效与上界: 改 index.html mtime -> / 与 /settings 的 ETag 都变且正文跟着变;
        改 app.css mtime -> 只有 /settings 变; 缓存条数 (stats caches.derivedDoc) 有界,
        且达到上限后旧条目被淘汰, 新请求仍正确 (条数 <= 12, 命中不增长).
     5  治理: /api/stats 的 caches.derivedDoc 是真数字 (有界, >= 1).

   自起实例 (端口 8806, DCPORT 可覆盖) + 临时数据/缓存目录, 不碰 8787.
   用法: node test/docacheck.mjs      退出码 0 = 全过, 1 = 有失败
   ⚠ 需要 127.0.0.1 的 local.token 通道读 /api/stats (托管在临时 LOCALAPPDATA). */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/docacheck.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.DCPORT || 8806);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-docacheck-'));
const LAPPDATA = path.join(tmp, 'lapp');
const TOKEN_FILE = path.join(LAPPDATA, 'LanShelf', 'local.token');

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function req(pathname, headers = {}) {
  if (!headers['Sec-Fetch-Site'] && !headers['sec-fetch-site']) headers['Sec-Fetch-Site'] = 'same-origin';
  return new Promise((resolve, reject) => {
    const t0 = process.hrtime.bigint();
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode, headers: res.headers, raw: Buffer.concat(chunks),
        ms: Number(process.hrtime.bigint() - t0) / 1e6,
      }));
    });
    r.on('error', reject);
    r.end();
  });
}
const tok = () => { try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch { return ''; } };
const page = { Host: `127.0.0.1:${PORT}`, 'Sec-Fetch-Site': 'same-origin' };
const gz = (p, extra = {}) => req(p, { 'Accept-Encoding': 'gzip', ...extra });
const plain = (p, extra = {}) => req(p, extra);

/* 埋点: 复制 server.js 到临时目录, 给 serveIndex / serveSettings 加两段 hrtime
   (函数入口 -> res.writeHead(200) 之前). 不改仓库里的 server.js. */
const appDir = path.join(tmp, 'app');
fs.mkdirSync(appDir, { recursive: true });
let srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const marker = '  res.writeHead(200, headers);\n  res.end(out);';
const wrap = (name) => {
  const re = new RegExp('function ' + name + '\\(req, res\\) \\{');
  const m = re.exec(srvSrc);
  if (!m) throw new Error('server.js 里找不到 ' + name);
  const end = srvSrc.indexOf('\n}\n', m.index);
  let seg = srvSrc.slice(m.index, end);
  if (!seg.includes(marker)) throw new Error(name + ' 里找不到响尾声');
  seg = seg.replace('function ' + name + '(req, res) {\n', 'function ' + name + '(req, res) {\n  const __t0 = process.hrtime.bigint();\n');
  /* 记录到 res.writeHead(200) 之前: 这是"命中路径的查表成本", 不含写响应的 IO 成本. */
  seg = seg.replace(marker, '  (globalThis.__serveTiming = globalThis.__serveTiming || []).push(Number(process.hrtime.bigint() - __t0) / 1e6);\n' + marker);
  srvSrc = srvSrc.slice(0, m.index) + seg + srvSrc.slice(end);
};
wrap('serveIndex');
wrap('serveSettings');
const reportAnchor = "  const isHead = req.method === 'HEAD';";
if (!srvSrc.includes(reportAnchor)) throw new Error('找不到埋点报告锚点');
srvSrc = srvSrc.replace(reportAnchor, reportAnchor + `
  if (p === '/__timing_report' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(globalThis.__serveTiming || []));
    return;
  }
  if (p === '/__timing_reset' && req.method === 'GET') {
    globalThis.__serveTiming = [];
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }`);
fs.writeFileSync(path.join(appDir, 'server.js'), srvSrc, 'utf8');
/* public/ 复制一份而不是 junction 指回仓库: 第 5/6 节要改 index.html 与 app.css 的 mtime
   制造新 ETag, 在副本上做不碰仓库文件; 也避免 rmSync 撞上 junction. */
fs.cpSync(path.join(ROOT, 'public'), path.join(appDir, 'public'), { recursive: true });
/* T-20261216-03: server.js 现在 require ./src/config-store; 临时 app 目录也要带上 src/, 否则副本起不来. */
fs.cpSync(path.join(ROOT, 'src'), path.join(appDir, 'src'), { recursive: true });

const child = spawn(process.execPath, [path.join(appDir, 'server.js')], {
  cwd: appDir,
  env: {
    ...process.env,
    PORT: String(PORT),
    LOCALAPPDATA: LAPPDATA,
    LANSHELF_DATA: path.join(tmp, 'data'),
    LANSHELF_CACHE: path.join(tmp, 'cache'),
    BROWSE_ROOT: tmp,
    SEARCH_ENGINE: 'index',
    SHARP_DISABLE: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOut = '';
child.stdout.on('data', (d) => { serverOut += d; });
child.stderr.on('data', (d) => { serverOut += d; });
const stop = () => { try { child.kill(); } catch {} };

const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const timing = async () => JSON.parse((await req('/__timing_report')).raw.toString('utf8'));

try {
  let up = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { await req('/favicon.svg'); up = true; break; } catch { /* 还没起 */ }
  }
  if (!up) throw new Error('服务没起来(20s). 输出:\n' + serverOut);

  /* ---------- 1. 命中内容正确 ---------- */
  console.log('\n1 命中内容: gzip 解出来与不压逐字节一致, 两种表示同 ETag + Vary, 304');
  for (const p of ['/', '/settings']) {
    const first = await gz(p);
    const a = await plain(p);
    const g = await gz(p);
    ok(first.status === 200 && g.status === 200, p + ' 预热 + 命中都是 200', first.status + '/' + g.status);
    ok(g.headers['content-encoding'] === 'gzip' && g.headers.vary === 'Accept-Encoding',
      p + ' 命中 gzip 响应带 Content-Encoding: gzip 与 Vary', JSON.stringify([g.headers['content-encoding'], g.headers.vary]));
    let unz = null;
    try { unz = zlib.gunzipSync(g.raw); } catch (_) {}
    ok(!!unz && unz.equals(a.raw), p + ' 命中 gzip 解压后与不压正文逐字节一致', unz ? unz.length + ' vs ' + a.raw.length : 'gunzip 失败');
    ok(g.headers.etag === a.headers.etag && !!g.headers.etag, p + ' 命中两种表示同 ETag', String(g.headers.etag));
    const body = a.raw.toString('utf8');
    ok(body.includes('data-theme-pref="auto"') && body.includes('data-theme-src="default"'),
      p + ' 正文含主题注入属性 (默认主题, src=default)', body.match(/data-theme-pref="[a-z]+"/) ? body.match(/data-theme-pref="[a-z]+"/)[0] : '缺');
    if (p === '/settings') ok(body.includes('data-page="settings"') && body.includes('<style>\n'),
      p + ' 正文含 data-page="settings" 与内联 <style>');
    const n304 = await gz(p, { 'If-None-Match': a.headers.etag });
    ok(n304.status === 304 && n304.raw.length === 0 && n304.headers.etag === a.headers.etag, p + ' 命中时带 ETag 回 304', n304.status);
  }

  /* ---------- 2. 主题变体 ---------- */
  console.log('\n2 主题变体: auto / light / dark 各自成条, ETag 不同, 打的是对应属性');
  for (const p of ['/', '/settings']) {
    const got = {};
    for (const mode of ['auto', 'light', 'dark']) {
      const r = await gz(p, { Cookie: 'fb-theme=' + mode });
      got[mode] = r;
      const body = zlib.gunzipSync(r.raw).toString('utf8');
      /* 只看 <html ...> 标签本身: 内联 CSS/JS 里也会出现 data-theme="light" 这类选择器字面.
         注意正文里 <html> 先出现在顶部注释里 (原样保留), 真正的开标签带 data-theme-pref.
         所以取所有 <html ...> 里含 data-theme-pref 的那一个. */
      const htmlTag = (body.match(/<html\b[^>]*data-theme-pref[^>]*>/) || [''])[0];
      const prefOk = htmlTag.includes('data-theme-pref="' + mode + '"') && htmlTag.includes('data-theme-src="cookie"');
      const themeOk = mode === 'auto' ? !htmlTag.includes('data-theme="light"') && !htmlTag.includes('data-theme="dark"')
        : htmlTag.includes('data-theme="' + mode + '"');
      ok(r.status === 200 && prefOk && themeOk, p + ' ' + mode + ' 命中正文的主题属性正确', mode + ' ' + htmlTag.replace(/^<html\s/, ''));
    }
    ok(got.auto.headers.etag !== got.light.headers.etag && got.auto.headers.etag !== got.dark.headers.etag && got.light.headers.etag !== got.dark.headers.etag,
      p + ' 三档 ETag 互不相同', [got.auto.headers.etag, got.light.headers.etag, got.dark.headers.etag].join(' / '));
    const again = await gz(p, { Cookie: 'fb-theme=light' });
    ok(again.headers.etag === got.light.headers.etag && zlib.gunzipSync(again.raw).equals(zlib.gunzipSync(got.light.raw)),
      p + ' light 再次请求命中同一条, 正文一致');
  }

  /* ---------- 3. 命中路径耗时 < 0.2ms ---------- */
  console.log('\n3 命中路径耗时 (服务端函数内, 不含 HTTP 栈): 中位应 < 0.2ms');
  for (const [p, hs, label] of [
    ['/', {}, 'auto'],
    ['/', { Cookie: 'fb-theme=light' }, 'light'],
    ['/settings', {}, 'auto'],
    ['/settings', { Cookie: 'fb-theme=dark' }, 'dark'],
  ]) {
    await req('/__timing_reset');
    const ms = [];
    for (let i = 0; i < 40; i++) {
      const r = await gz(p, hs);
      if (r.status !== 200) throw new Error(p + ' 第 ' + i + ' 次不是 200: ' + r.status);
      ms.push(r.ms);
    }
    const fnMs = await timing();
    const med = pct(fnMs, 0.5);
    ok(fnMs.length === 40 && med < 0.2, p + ' ' + label + ' 命中路径中位 < 0.2ms',
      'fn p50=' + med.toFixed(3) + 'ms p95=' + pct(fnMs, 0.95).toFixed(3) + 'ms max=' + Math.max(...fnMs).toFixed(3) + 'ms (40 次)');
  }

  /* ---------- 4. 治理: 条目数有界且是真数字 ---------- */
  console.log('\n4 caches.derivedDoc 与条目上限');
  const st = async () => (await req('/api/stats', { ...page, 'x-local-token': tok() })).raw.toString('utf8');
  let j = null;
  try { j = JSON.parse(await st()); } catch (_) {}
  ok(!!j && j.caches && typeof j.caches.derivedDoc === 'number', 'caches.derivedDoc 是数值', j && j.caches && j.caches.derivedDoc);
  const n0 = j.caches.derivedDoc;
  ok(n0 >= 6 && n0 <= 12, '刚暖过的 6 个主题变体都在, 且条数 <= 12 (bounded)', n0);

  /* ---------- 5. 失效: 改模板 / 改 CSS 后 ETag 必须变, 旧缓存不再命中 ---------- */
  console.log('\n5 失效: 改 index.html mtime -> 两文档 ETag 都变; 改 app.css mtime -> 只有 /settings 变');
  const idxAbs = path.join(appDir, 'public', 'index.html');
  const cssAbs = path.join(appDir, 'public', 'app.css');
  const ib = fs.statSync(idxAbs), cb = fs.statSync(cssAbs);
  const i0 = (await gz('/')).headers.etag, s0 = (await gz('/settings')).headers.etag;
  try {
    fs.utimesSync(idxAbs, ib.atime, new Date(ib.mtimeMs + 2000));
    await sleep(1200);
    const i1 = (await gz('/')).headers.etag, s1 = (await gz('/settings')).headers.etag;
    ok(i1 !== i0 && s1 !== s0, '改 index.html mtime 后两个文档 ETag 都变', i0 + ' -> ' + i1 + ' ; ' + s0 + ' -> ' + s1);
    fs.utimesSync(idxAbs, ib.atime, ib.mtime);
    await sleep(1200);
    const back = await gz('/');
    ok(back.headers.etag === i0, '还原 index.html mtime 后 ETag 回到原先那一个', String(back.headers.etag));
    fs.utimesSync(cssAbs, cb.atime, new Date(cb.mtimeMs + 2000));
    await sleep(1200);
    const i2 = (await gz('/')).headers.etag, s2 = (await gz('/settings')).headers.etag;
    ok(i2 === i0 && s2 !== s0, '改 app.css mtime 后 / 不变, /settings 变', '/ ' + (i2 === i0) + ' settings ' + (s2 !== s0));
    fs.utimesSync(cssAbs, cb.atime, cb.mtime);
    await sleep(1200);
    const backS = (await gz('/settings')).headers.etag;
    ok(backS === s0, '还原 app.css mtime 后 /settings ETag 回到原先那一个', String(backS));
  } finally {
    fs.utimesSync(idxAbs, ib.atime, ib.mtime);
    fs.utimesSync(cssAbs, cb.atime, cb.mtime);
  }
  await sleep(300);
  const j2 = JSON.parse(await st());
  const n2 = j2.caches.derivedDoc;
  ok(n2 <= 12 && n2 >= 6, '失效后条目数仍 <= 12, 且存活 >= 6', n2);

  /* ---------- 6. 上限: 塞满新变体 (改 mtime 产生新 ETag) 后最老条目被淘汰, 新请求仍正确 ---------- */
  console.log('\n6 上界与淘汰: 连造 10 个新 ETag 后条数仍 <= 12, 最新请求正文正确');
  try {
    for (let k = 1; k <= 10; k++) {
      fs.utimesSync(idxAbs, ib.atime, new Date(ib.mtimeMs + 3000 + k * 1000));
      await sleep(150);
      const r = await gz('/');
      if (r.status !== 200 || zlib.gunzipSync(r.raw).toString('utf8').indexOf('data-theme-pref=') < 0) throw new Error('第 ' + k + ' 次新变体请求不正确');
    }
    const j3 = JSON.parse(await st());
    ok(j3.caches.derivedDoc <= 12, '连造 10 个新 ETag 后 derivedDoc 仍 <= 12 条 (FIFO 淘汰生效)', j3.caches.derivedDoc);
    const r = await gz('/settings');
    ok(r.status === 200 && zlib.gunzipSync(r.raw).toString('utf8').includes('data-page="settings"'), '淘汰压力后 /settings 仍正确', r.status);
  } finally {
    fs.utimesSync(idxAbs, ib.atime, ib.mtime);
  }
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  stop();
  /* 子进程退出要一点时间: 它还可能开着 cache/search.idx 之类的文件句柄. 立即 rmSync 在
     Windows 上会 EPERM 留下整个临时目录 (实测第一版这样漏了 6 个). 先等子进程 close (上限 3s),
     再删目录, 删不掉就重试几轮. */
  await new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    const t = setTimeout(resolve, 3000);
    child.once('close', () => { clearTimeout(t); resolve(); });
  });
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(tmp, { recursive: true, force: true }); break; } catch { await sleep(250); }
  }
}

console.log('\ndocacheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
