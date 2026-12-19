/* 优雅关闭体检 (2026-12-15 建, 第 4 步).

   钉住 2026-12-15 第 4 步 (见 test/定案-优雅关闭与健康检查-2026-12-15.md):
   1  /api/shutdown 授权黑盒: 无令牌 / 错令牌 / 本机同源页面 (Sec-Fetch-Site: same-origin)
      + POST 全部 403 同一个回包 (code=local-token-required); 正确托盘令牌 -> 200 {ok:true};
      GET 无令牌 -> 405 (只接受 POST, 先判方法).
   2  正常关闭: 带令牌 POST 后 2 秒内端口关闭, 进程正常退出 (退出码 0), out.log 有
      "开始优雅关闭 (api/shutdown)" 与 "优雅关闭结束 (api/shutdown/drained)";
      diag.log 有 "shutdown begin reason=api/shutdown exitCode=0".
   3  drain 期间新请求: 用两个连接 -- 一个用 token 发 shutdown, 另一个已在飞的
      keep-alive 连接在 draining 之后立刻发 GET /api/stats -> 503 + Connection: close
      + code=draining; 且不再处理任何业务 (不读盘, 不判 auth).
      实现: 让一个慢请求 (Range 流 /file 或 /cue-preview.mp4 限速读) 占住连接, 在它还没结束时
      发 shutdown, 然后在另一条新连接上打 /api/stats. 纯 TCP 写请求, 读响应.
   4  兜底: 服务端被弄成"不应答 /api/shutdown"时托盘 Stop-Server 3 秒后 taskkill 收尾 --
      由 trayhealthcheck 覆盖 (挂死 -> 3 次失败 -> Restart-Server -> Stop-Server 走兜底).
   5  异常过多时退出码仍为 EXC_EXIT_CODE (第 2 步 exccheck 的 A/B 段钉了 3; 本套件追加:
      异常过多走 beginShutdown, out.log 有 "开始优雅关闭 (too-many-errors)" 且退出码 3).
   6  SSE 客户端在关闭时被断开: 连接 /api/sync/events 后发 shutdown, 连接被服务端结束 (EOF).
      (第 5 步将升级为"先收到最后一帧 {reason:'shutdown'} 再 EOF".)

   ⚠ 自起实例 + 临时数据/缓存/令牌/日志目录, 不碰 8787.
   用法: node test/shutdowncheck.mjs   (SHPORT 可覆盖, 默认 8809)                  */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'shutdowncheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASE_PORT = Number(process.env.SHPORT || 8809);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-shutdowncheck-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};

function startInstance(tag, port, envExtra = {}) {
  const dir = path.join(tmp, tag);
  const lapp = path.join(dir, 'lapp');
  fs.mkdirSync(lapp, { recursive: true });
  const out = path.join(dir, 'server.out.log');
  const err = path.join(dir, 'server.err.log');
  const outFd = fs.openSync(out, 'a');
  const errFd = fs.openSync(err, 'a');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), LOCALAPPDATA: lapp,
      LANSHELF_DATA: path.join(dir, 'data'), LANSHELF_CACHE: path.join(dir, 'cache'),
      LANSHELF_LOG_DIR: dir, BROWSE_ROOT: dir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
      ...envExtra,
    },
    stdio: ['ignore', outFd, errFd],
  });
  let code = null, sig = null, exited = false;
  child.on('exit', (c, s) => { exited = true; code = c; sig = s; });
  const token = () => { try { return fs.readFileSync(path.join(lapp, 'LanShelf', 'local.token'), 'utf8').trim(); } catch { return ''; } };
  return { child, dir, out, outFd, errFd, token, get exited() { return exited; }, get code() { return code; }, get sig() { return sig; },
    text(name) { try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch { return ''; } },
    close() { try { child.kill(); } catch {} try { fs.closeSync(outFd); } catch {} try { fs.closeSync(errFd); } catch {} },
  };
}
function req(port, method, pathname, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(raw); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, raw, json });
      });
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}
const page = (port) => ({ Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' });
async function waitUp(port, inst) {
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { const r = await req(port, 'GET', '/favicon.svg', page(port)); if (r.status === 200) return true; } catch {}
    if (inst.exited) return false;
  }
  return false;
}
async function waitExit(inst, ms) {
  const t0 = Date.now();
  while (!inst.exited && Date.now() - t0 < ms) await sleep(50);
  return inst.exited;
}
const portClosed = (port) => new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port });
  const done = (v) => { try { s.destroy(); } catch {} resolve(v); };
  s.setTimeout(300, () => done(false));
  s.on('connect', () => done(true));
  s.on('error', () => done(false));
});

const instances = [];
try {
  /* ---------- A: 授权黑盒 + 正常关闭 (端口 8809) ---------- */
  console.log('\nA 授权与正常关闭');
  const A = startInstance('a', BASE_PORT);
  instances.push(A);
  ok(await waitUp(BASE_PORT, A), 'A 实例起来 (端口 ' + BASE_PORT + ')');
  const tok = A.token();
  ok(tok.length >= 32, '本地令牌已生成');
  const cases = [
    ['无令牌 POST', { 'Content-Length': '0' }],
    ['错令牌 POST', { 'Content-Length': '0', 'x-local-token': 'x'.repeat(tok.length) }],
    ['短令牌 POST', { 'Content-Length': '0', 'x-local-token': 'abc' }],
    ['本机同源页面 POST (无令牌)', { 'Content-Length': '0', ...page(BASE_PORT), Origin: `http://127.0.0.1:${BASE_PORT}` }],
  ];
  const outs = [];
  for (const [label, headers] of cases) {
    const r = await req(BASE_PORT, 'POST', '/api/shutdown', headers, '');
    outs.push(r);
    ok(r.status === 403 && r.json && r.json.code === 'local-token-required' && r.json.error === '需要本机托盘令牌',
      label + ' -> 403 local-token-required', r.status + ' ' + (r.json && r.json.code));
  }
  ok(outs.every((r) => r.status === outs[0].status && r.raw === outs[0].raw), '四种未授权回包逐字节相同 (不泄露差异)');
  const getR = await req(BASE_PORT, 'GET', '/api/shutdown', page(BASE_PORT));
  ok(getR.status === 405 && getR.headers.allow === 'POST', 'GET /api/shutdown -> 405 (只接受 POST)', getR.status + ' allow=' + getR.headers.allow);
  ok(!A.exited && await portClosed(BASE_PORT), '未授权尝试之后服务还活着');
  // cookie 也不行: 带上一个伪造的 fb-sid cookie
  const ck = await req(BASE_PORT, 'POST', '/api/shutdown', { 'Content-Length': '0', Cookie: 'fb-sid=deadbeef' }, '');
  ok(ck.status === 403, '只带 Cookie 也不能关', ck.status);

  const t0 = Date.now();
  const sd = await req(BASE_PORT, 'POST', '/api/shutdown', { 'Content-Length': '0', 'x-local-token': tok }, '');
  ok(sd.status === 200 && sd.json && sd.json.ok === true, '正确托盘令牌 POST -> 200 {ok:true}', sd.status + ' ' + sd.raw);
  ok(await waitExit(A, 2500), '进程在 2.5 秒内退出');
  const dt = Date.now() - t0;
  ok(dt < 2500, '关闭耗时 < 2500ms', dt + 'ms');
  ok(A.code === 0, '正常关闭退出码 0', A.code + ' sig=' + A.sig);
  ok(!(await portClosed(BASE_PORT)), '端口已关闭');
  const outA = A.text('server.out.log');
  ok(/开始优雅关闭 \(api\/shutdown\), 退出码 0/.test(outA), 'out.log 有 开始优雅关闭 (api/shutdown) 一行');
  ok(/优雅关闭结束 \(api\/shutdown\/drained\), 退出码 0/.test(outA), 'out.log 有 优雅关闭结束 (api/shutdown/drained) 一行');
  const diagA = A.text('server.diag.log');
  ok(/shutdown begin reason=api\/shutdown exitCode=0 drainMaxMs=/.test(diagA), 'diag.log 有 shutdown begin 行');
  ok(!/强制|taskkill/.test(outA), '服务端日志没有强制结束的字样');

  /* ---------- B: draining 期间新请求 503 ---------- */
  console.log('\nB draining 期间 503');
  const B = startInstance('b', BASE_PORT + 1, { DRAIN_MAX_MS: '400' });
  instances.push(B);
  ok(await waitUp(BASE_PORT + 1, B), 'B 实例起来 (端口 ' + (BASE_PORT + 1) + ')');
  const tokB = B.token();
  /* 占住一个活跃连接并在同一条 TCP 连接上再发一个"管线化"请求.
     socket S: GET /file (4MB 原文件, 读一小段后暂停 -> 响应还在写, 连接是活跃的).
     另一条连接发 shutdown -> draining=true.
     这时在 S 上补发 GET /api/stats (HTTP/1.1 管线化) -> 服务端在 draining 里回 503.
     然后把 S 恢复读完: 第一份响应完整 + 第二份是 503 connection: close code=draining. */
  const bigName = 'big.bin';
  fs.writeFileSync(path.join(B.dir, bigName), Buffer.alloc(4 * 1024 * 1024, 0x41));
  const rootName = path.basename(B.dir);
  const CRLF = String.fromCharCode(13, 10);
  const s = net.connect({ host: '127.0.0.1', port: BASE_PORT + 1 }, () => {
    s.write('GET /file?rel=' + encodeURIComponent(rootName + '/' + bigName) + ' HTTP/1.1' + CRLF + 'Host: 127.0.0.1:' + (BASE_PORT + 1) + CRLF + 'Sec-Fetch-Site: same-origin' + CRLF + 'Connection: keep-alive' + CRLF + CRLF);
  });
  let raw = Buffer.alloc(0);
  let headDone = false;
  const headSeen = await new Promise((resolve) => {
    const onData = (d) => {
      raw = Buffer.concat([raw, d]);
      if (!headDone && raw.includes(CRLF + CRLF)) { headDone = true; s.pause(); s.removeListener('data', onData); resolve(raw.toString('latin1')); }
    };
    s.on('data', onData);
    s.setTimeout(4000, () => resolve('TIMEOUT'));
  });
  ok(headSeen.startsWith('HTTP/1.1 200'), '慢连接拿到 200 (4MB 流已开始, 连接活跃)', headSeen.split(CRLF)[0]);
  /* 另开一条只发了半个请求头的连接: 连接活跃, 请求永远不会完成 -> server.close 的回调等不到它,
     只能靠 DRAIN_MAX_MS 硬上限里的 closeAllConnections 收尾. */
  const stuck = net.connect({ host: '127.0.0.1', port: BASE_PORT + 1 }, () => {
    stuck.write('GET /api/stats HTTP/1.1' + CRLF + 'Host: 127.0.0.1');
  });
  stuck.on('error', () => {});
  let stuckClosed = false;
  stuck.on('close', () => { stuckClosed = true; });
  await sleep(80);
  const sd2 = await req(BASE_PORT + 1, 'POST', '/api/shutdown', { 'Content-Length': '0', 'x-local-token': tokB }, '');
  ok(sd2.status === 200, 'B 收到 shutdown 200', sd2.status);
  await sleep(60);
  s.write('GET /api/stats HTTP/1.1' + CRLF + 'Host: 127.0.0.1:' + (BASE_PORT + 1) + CRLF + 'Sec-Fetch-Site: same-origin' + CRLF + 'Connection: close' + CRLF + CRLF);
  const all = await new Promise((resolve) => {
    s.on('data', (d) => { raw = Buffer.concat([raw, d]); });
    s.on('end', () => resolve(raw.toString('latin1')));
    s.on('close', () => resolve(raw.toString('latin1')));
    s.setTimeout(4000, () => resolve(raw.toString('latin1')));
    s.resume();
  });
  const txt = all.split(CRLF).join('\n');
  ok(/HTTP\/1\.1 200/.test(txt), '第一个响应 (200 流) 完整写完');
  const secondHead = txt.indexOf('HTTP/1.1 503');
  ok(secondHead > 0, '同一条活跃连接上管线化的第二个请求得到 503 (draining)', secondHead > 0 ? 'pos=' + secondHead : '未出现 503');
  const secondBlock = secondHead > 0 ? txt.slice(secondHead) : '';
  ok(/Connection: close/i.test(secondBlock), '503 带 Connection: close');
  const secondJson = Buffer.from(secondBlock.slice(secondBlock.indexOf('{'), secondBlock.indexOf('}') + 1), 'latin1').toString('utf8');
  let dj = null; try { dj = JSON.parse(secondJson); } catch {}
  ok(dj && dj.code === 'draining' && dj.error === '服务正在关闭', '503 正文是 {error: 服务正在关闭, code: draining}', secondJson.slice(0, 80));
  let newConnRefused = false;
  try { await req(BASE_PORT + 1, 'GET', '/api/stats', page(BASE_PORT + 1)); } catch (e) { newConnRefused = /ECONNREFUSED|ECONNRESET|socket hang up/.test(String(e && e.message || e)); }
  ok(newConnRefused, 'server.close() 之后新 TCP 连接被拒 (不再接受新连接)');
  let gone = await waitExit(B, 3000);
  ok(gone, '有活跃连接时到达 DRAIN_MAX_MS 硬上限仍退出');
  ok(B.code === 0, '硬上限收尾也按 exitCode 0 退出', B.code);
  ok(stuckClosed, '半截请求头的连接被硬上限 closeAllConnections 断开');
  const outB = B.text('server.out.log');
  ok(outB.includes('优雅关闭结束 (api/shutdown/timeout)'), 'out.log 记的是 timeout 收尾 (硬上限生效)');
  // 非 2xx 仍写 out.log (分通道规则), 所以 503 请求行在 out.log 不在 diag.log
  ok(outB.split('\n').some((l) => l.includes('GET 503 /api/stats ')), 'out.log 有 draining 的 503 请求行', (outB.split('\n').find((l) => l.includes('GET 503 /api/stats ')) || '').slice(21));
  try { s.destroy(); } catch {}
  try { stuck.destroy(); } catch {}
  ok(!(await portClosed(BASE_PORT + 1)), 'B 端口已关闭');

  /* ---------- C: 异常过多走 beginShutdown, 退出码 3 ---------- */
  console.log('\nC 异常过多走优雅退出');
  const dirC = path.join(tmp, 'c');
  fs.mkdirSync(dirC, { recursive: true });
  const preload = path.join(dirC, 'pre.cjs');
  fs.writeFileSync(preload, [
    "const fs = require('fs');",
    "const path = require('path');",
    "const dir = process.env.EXC_TRIGGER_DIR;",
    "if (dir) setInterval(() => {",
    "  let lst = []; try { lst = fs.readdirSync(dir); } catch { return; }",
    "  for (const n of lst) {",
    "    const f = path.join(dir, n); let k = 0;",
    "    try { k = Number(fs.readFileSync(f, 'utf8').trim()) || 0; fs.unlinkSync(f); } catch { continue; }",
    "    for (let i = 0; i < k; i++) setTimeout(() => { throw new Error('inject-exc'); }, 5 + i * 3);",
    "  }",
    "}, 15);",
  ].join('\n'), 'utf8');
  const trigC = path.join(dirC, 'trig');
  fs.mkdirSync(trigC, { recursive: true });
  const C = startInstance('c', BASE_PORT + 2, { EXC_LIMIT: '2', EXC_DECAY_EVERY: '100000', EXC_EXIT_CODE: '3' });
  instances.push(C);
  // 重新用带预加载的方式起 C: 直接另起一个进程 (上面的 C 未用, 先杀掉)
  C.close();
  await sleep(200);
  const outCfd = fs.openSync(path.join(dirC, 'server.out.log'), 'a');
  const errCfd = fs.openSync(path.join(dirC, 'server.err.log'), 'a');
  const childC = spawn(process.execPath, ['--require', preload, path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(BASE_PORT + 2), LOCALAPPDATA: path.join(dirC, 'lapp'),
      LANSHELF_DATA: path.join(dirC, 'cdata'), LANSHELF_CACHE: path.join(dirC, 'ccache'),
      LANSHELF_LOG_DIR: dirC, BROWSE_ROOT: dirC, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
      EXC_LIMIT: '2', EXC_DECAY_EVERY: '100000', EXC_EXIT_CODE: '3', EXC_TRIGGER_DIR: trigC,
    },
    stdio: ['ignore', outCfd, errCfd],
  });
  let cCode = null, cExited = false;
  childC.on('exit', (c) => { cCode = c; cExited = true; });
  instances.push({ close() { try { childC.kill(); } catch {} }, get exited() { return cExited; }, get code() { return cCode; } });
  let upC = false;
    for (let i = 0; i < 80; i++) { await sleep(250); try { const r = await req(BASE_PORT + 2, 'GET', '/favicon.svg', page(BASE_PORT + 2)); if (r.status === 200) { upC = true; break; } } catch {} if (cExited) break; }
  ok(upC, 'C 实例起来 (带预加载, 端口 ' + (BASE_PORT + 2) + ')');
  fs.writeFileSync(path.join(trigC, 'cmd-1.txt'), '2', 'utf8');
  let exitedC = false;
  for (let i = 0; i < 60; i++) { await sleep(100); if (cExited) { exitedC = true; break; } }
  ok(exitedC, '异常过多后进程退出');
  ok(cCode === 3, '退出码为 EXC_EXIT_CODE 3 (非 0)', cCode);
  let outC = '';
  try { outC = fs.readFileSync(path.join(dirC, 'server.out.log'), 'utf8'); } catch {}
  ok(/异常过多 \(2 次 \/ 300s\): 主动退出, 退出码 3/.test(outC), 'out.log 有 异常过多 ... 主动退出 一行');
  ok(/开始优雅关闭 \(too-many-errors\), 退出码 3/.test(outC), '异常退出走 beginShutdown (too-many-errors)');
  ok(/优雅关闭结束 \(too-many-errors\/drained\), 退出码 3/.test(outC), '异常退出也经过 drain (drained)');

  /* ---------- D: SSE 客户端在关闭时被服务端断开 ---------- */
  console.log('\nD SSE 在关闭时被断开');
  const D = startInstance('d', BASE_PORT + 3);
  instances.push(D);
  ok(await waitUp(BASE_PORT + 3, D), 'D 实例起来 (端口 ' + (BASE_PORT + 3) + ')');
  const tokD = D.token();
  const sse = await new Promise((resolve, reject) => {
    const q = http.request({ host: '127.0.0.1', port: BASE_PORT + 3, path: '/api/sync/events', headers: { 'x-local-token': tokD } }, (res) => {
      resolve({ res, q, chunks: [] });
    });
    q.on('error', () => {});
    q.end();
  });
  sse.res.setEncoding('utf8');
  sse.res.on('data', (c) => sse.chunks.push(c));
  ok(sse.res.statusCode === 200, 'SSE 连上 200', sse.res.statusCode);
  await sleep(200);
  let sseEnded = false;
  sse.res.on('end', () => { sseEnded = true; });
  const sd4 = await req(BASE_PORT + 3, 'POST', '/api/shutdown', { 'Content-Length': '0', 'x-local-token': tokD }, '');
  ok(sd4.status === 200, 'D 收到 shutdown 200', sd4.status);
  ok(await waitExit(D, 2500), '有 SSE 连接时也在 2.5s 内退出 (SSE 不挡关闭)');
  ok(D.code === 0, 'D 退出码 0', D.code);
  ok(sseEnded, 'SSE 客户端读到 EOF (服务端结束了连接)');
  const sseText = sse.chunks.join('');
  ok(sseText.includes(':connected'), 'SSE 收到过初始 connected 注释');
  console.log('  [INFO] SSE 关闭前收到的全部内容: ' + JSON.stringify(sseText));
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  for (const inst of instances) { try { inst.close(); } catch {} }
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log('\nshutdowncheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
