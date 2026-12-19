#!/usr/bin/env node
/* Q-04 日志/审计脱敏与活动内容隔离专项回归.
   覆盖: 直链令牌不落日志, 查询参数白名单, 诊断日志脱敏, 审计读时脱敏,
   HTML/SVG/XML/MHTML 大小写扩展名强制附件+octet-stream+nosniff+CSP sandbox,
   正常图片/视频/Range/字幕/下载/304/416 行为. 全程临时目录与端口. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q04privacy.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.Q04PORT || 8896);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q04-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'logs');
const localDir = path.join(tmpRoot, 'localappdata');
const browseDir = path.join(tmpRoot, 'browse');
const shareDir = path.join(browseDir, 'MAIN');
for (const d of [dataDir, cacheDir, logDir, localDir, shareDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({ folders: [{ name: 'MAIN', path: shareDir }], overrides: {} }, null, 2));
const files = {
  'secret.txt': 'q04-secret-body\n',
  'page.html': '<html><body><script>parent.document.body.innerHTML="PWNED"</script>hello</body></html>',
  'PAGE.HTML': '<html><body>uppercase html</body></html>',
  'vector.svg': '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
  'VECTOR.SVG': '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(2)</script></svg>',
  'doc.xml': '<?xml version="1.0"?><root><script>alert(3)</script></root>',
  'doc.mhtml': 'MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary=x\r\n\r\n--x--',
  'movie.mp4': Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
  'pic.png': Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
  'sub.vtt': 'WEBVTT\n\n00:00.000 --> 00:01.000\nhello\n',
};
for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(shareDir, name), content);
const HOST = `127.0.0.1:${PORT}`;
const H = { Host: HOST, 'Sec-Fetch-Site': 'same-origin' };

function req(pathname, headers, method) {
  const hs = Object.assign({ Host: HOST }, headers || {});
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method: method || 'GET', headers: hs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, headers: {}, body: Buffer.alloc(0) }));
    r.end();
  });
}

let server = null;
try {
  const outFd = fs.openSync(path.join(logDir, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(logDir, 'server.err.log'), 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: logDir,
      LOCALAPPDATA: localDir, BROWSE_ROOT: browseDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(250);
    try { const r = await req('/api/config?full=1', H); up = r.status === 200; } catch {}
  }
  if (!up) throw new Error('测试服务没起来');

  console.log('\n== 1. 直链令牌与日志脱敏 ==');
  let r = await req('/api/fileinfo?rel=' + encodeURIComponent('MAIN/secret.txt'), H);
  const direct = r.status === 200 && r.json ? r.json.direct : (() => { try { return JSON.parse(r.body.toString('utf8')).direct; } catch { return ''; } })();
  ok(!!direct && direct.includes('&k='), '取得直链', r.status + ' ' + r.body.toString('utf8').slice(0, 120));
  const kVal = direct.split('&k=')[1] || '';
  ok(kVal.length > 10, '直链含 k', kVal.length);
  r = await req(direct); // 模拟外部播放器: 只带 Host, 无 Origin/Referer
  ok(r.status === 200 && r.body.toString('utf8').includes('q04-secret-body'), '有效直链无来源可读单文件', r.status);
  await sleep(250);
  const outLog = fs.existsSync(path.join(logDir, 'server.out.log')) ? fs.readFileSync(path.join(logDir, 'server.out.log'), 'utf8') : '';
  ok(outLog.includes('/file?') && outLog.includes('k=[redacted]'), '访问日志保留请求行且 k 脱敏为 [redacted]', outLog.split(/\r?\n/).filter((l) => l.includes('/file?')).slice(-2).join(' | '));
  ok(!outLog.includes(kVal), '访问日志不含完整直链令牌', outLog.includes(kVal) ? 'LEAK' : '');

  r = await req('/api/log?src=out&sec=stream&k=' + encodeURIComponent(kVal) + '&token=abc123&foo=bar', H);
  await sleep(250);
  const diagLog = fs.existsSync(path.join(logDir, 'server.diag.log')) ? fs.readFileSync(path.join(logDir, 'server.diag.log'), 'utf8') : '';
  ok(diagLog.includes('/api/log?') && diagLog.includes('k=[redacted]'), '诊断日志中 k 脱敏', diagLog.split(/\r?\n/).filter((l) => l.includes('/api/log?')).slice(-2).join(' | '));
  ok(diagLog.includes('token=[redacted]') && diagLog.includes('foo=[redacted]'), '未知参数与 token 参数均脱敏', diagLog.split(/\r?\n/).filter((l) => l.includes('/api/log?')).slice(-1).join(''));
  ok(!diagLog.includes(kVal) && !diagLog.includes('abc123'), '诊断日志不含原始秘密值');
  const logText = r.status === 200 ? r.body.toString('utf8') : '';
  ok(r.status === 200 && !logText.includes(kVal), '/api/log 返回文本不含完整令牌', r.status);

  console.log('\n== 2. 管理审计读时脱敏 ==');
  const auditFile = path.join(logDir, 'admin-audit.log');
  const fakeRec = { ts: new Date().toISOString(), ip: '127.0.0.1', user: 'u', via: 'local', action: 'users', ok: true, target: '/file?rel=x&k=' + kVal + '&password=hunter2' };
  fs.appendFileSync(auditFile, JSON.stringify(fakeRec) + '\n', 'utf8');
  fs.appendFileSync(auditFile, 'legacy non-json line with /file?rel=x&k=' + kVal + '\n', 'utf8');
  r = await req('/api/admin/audit', H);
  const auditText = r.status === 200 ? r.body.toString('utf8') : '';
  ok(r.status === 200 && auditText.includes('[redacted]'), '审计读取返回脱敏占位', r.status);
  ok(!auditText.includes(kVal) && !auditText.includes('hunter2'), '审计返回不含令牌与密码值');
  const auditDisk = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  ok(auditDisk.includes('hunter2'), '夹具确认磁盘旧记录含秘密值 (测试读时兜底而非只改夹具)', '');

  console.log('\n== 3. 活动内容强制附件与安全头 ==');
  for (const name of ['page.html', 'PAGE.HTML', 'vector.svg', 'VECTOR.SVG', 'doc.xml', 'doc.mhtml']) {
    r = await req('/file?rel=' + encodeURIComponent('MAIN/' + name), H);
    const cd = String(r.headers['content-disposition'] || '');
    ok(r.status === 200 && r.headers['content-type'] === 'application/octet-stream', name + ' -> application/octet-stream', r.status + ' ' + r.headers['content-type']);
    ok(/^attachment; filename\*=UTF-8''/i.test(cd) && cd.toLowerCase().includes(name.toLowerCase()), name + ' -> attachment', cd);
    ok(r.headers['x-content-type-options'] === 'nosniff', name + ' -> nosniff', r.headers['x-content-type-options']);
    ok(/sandbox/i.test(String(r.headers['content-security-policy'] || '')), name + ' -> CSP sandbox', r.headers['content-security-policy']);
    ok(r.headers['referrer-policy'] === 'no-referrer', name + ' -> no-referrer', r.headers['referrer-policy']);
  }

  console.log('\n== 4. 正常媒体/字幕/下载/Range/304/416 ==');
  r = await req('/file?rel=' + encodeURIComponent('MAIN/movie.mp4'), H);
  ok(r.status === 200 && /^video\/mp4/i.test(r.headers['content-type'] || '') && !r.headers['content-disposition'], '视频内联且无强制附件', r.status + ' ' + r.headers['content-type']);
  ok(r.headers['x-content-type-options'] === 'nosniff', '视频带 nosniff', r.headers['x-content-type-options']);
  r = await req('/file?rel=' + encodeURIComponent('MAIN/movie.mp4'), Object.assign({ Range: 'bytes=2-5' }, H));
  ok(r.status === 206 && r.headers['content-range'] === 'bytes 2-5/10' && r.body.length === 4 && r.body.equals(Buffer.from([2, 3, 4, 5])), '视频 Range 206 正常', r.status + ' ' + r.headers['content-range'] + ' len=' + r.body.length);
  r = await req('/file?rel=' + encodeURIComponent('MAIN/movie.mp4') + '&download=1', H);
  ok(r.status === 200 && /^attachment; filename\*=UTF-8''movie\.mp4$/i.test(String(r.headers['content-disposition'] || '')), '普通下载文件名保持可用', r.headers['content-disposition']);
  r = await req('/file?rel=' + encodeURIComponent('MAIN/pic.png'), H);
  ok(r.status === 200 && /^image\/png/i.test(r.headers['content-type'] || '') && !r.headers['content-disposition'], '图片内联且无强制附件', r.status + ' ' + r.headers['content-type']);
  r = await req('/file?rel=' + encodeURIComponent('MAIN/sub.vtt'), H);
  ok(r.status === 200 && /^text\/vtt/i.test(r.headers['content-type'] || '') && !r.headers['content-disposition'], '字幕内联且无强制附件', r.status + ' ' + r.headers['content-type']);
  r = await req('/file?rel=' + encodeURIComponent('MAIN/page.html'), H);
  const etag = r.headers.etag;
  r = await req('/file?rel=' + encodeURIComponent('MAIN/page.html'), Object.assign({ 'If-None-Match': etag }, H));
  ok(r.status === 304 && r.headers['x-content-type-options'] === 'nosniff' && /sandbox/i.test(String(r.headers['content-security-policy'] || '')) && /^attachment/i.test(String(r.headers['content-disposition'] || '')), '活动内容 304 仍带 nosniff/CSP/attachment', r.status);
  r = await req('/file?rel=' + encodeURIComponent('MAIN/page.html'), Object.assign({ Range: 'bytes=999999-' }, H));
  ok(r.status === 416 && r.headers['x-content-type-options'] === 'nosniff' && /sandbox/i.test(String(r.headers['content-security-policy'] || '')), '活动内容 416 仍带安全头', r.status);
  r = await req('/file?rel=' + encodeURIComponent('MAIN/movie.mp4'), Object.assign({ 'If-None-Match': 'W/"nope"' }, H));
  ok(r.status === 200 && /^video\/mp4/i.test(r.headers['content-type'] || ''), 'If-None-Match 不匹配时视频整份 200', r.status);

  console.log('\n== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 ==');
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  if (server) { try { server.kill(); } catch {} }
  await sleep(300);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
}
process.exit(fail ? 1 : 0);
