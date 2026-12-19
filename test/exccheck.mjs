/* 异常计数与主动退出体检 (2026-12-15 建).

   钉住 2026-12-15 第 2 步 (见 test/定案-优雅关闭与健康检查-2026-12-15.md):
   1  基线: 少量异常 (低于阈值) 只记日志, 服务继续响应 /api/stats;
   2  阈值: 5 分钟窗口内 uncaughtException + unhandledRejection 累计到 EXC_LIMIT ->
      进程主动退出, 退出码 = EXC_EXIT_CODE (默认 3, 非 0);
   3  衰减: 异常后发足够多的成功请求 (每 100 个减 1) 能把计数降回去, 不到阈值不退出;
   4  窗口: 超过窗口的旧异常不再计数 (滚动过期);
   5  两种异常都算: uncaughtException 与 unhandledRejection 各自计数, 合计判阈值;
   6  日志留痕: 退出前 server.diag.log 有 exc 行 (kind 与 inWindow 进度), server.out.log
      有"异常过多 ... 主动退出"一行.

   怎么注入: 用环境变量把阈值/WINDOW/DECAY 调小 (EXC_LIMIT=3 等), 起真 server.js 副本,
   副本只在异常处理器前插两行测试注入口: 每次收到 SIGUSR1 对应的 IPC 消息就抛指定异常.
   ⚠ 不修改产品文件: 副本在临时目录, BASE_DIR=__dirname 所以同目录放一份 server.js 的
   复制 + 让它从原目录读环境变量? 不行 -- server.js 用 __dirname 找自己, 副本会把 __dirname
   当成临时目录. 所以注入用另一种办法: 在现有异常处理器上打补丁的副本 ? 也不做.
   最终办法: 不改 server.js. 用 Node 的 --require 预加载脚本 (NODE_OPTIONS), 预加载脚本
   每隔 10ms 读一个触发文件, 文件里写 N 就 setTimeout(() => { throw new Error('inject') })
   N 次; Promise.reject 走 unhandledRejection. --require 在 server.js 之前执行, 触发脚本
   用 process.env 读阈值等. 这样产品代码一字不动, 验的是真 server.js.

   ⚠ 自起实例 + 临时数据/缓存/令牌/日志目录, 不碰 8787.
   用法: node test/exccheck.mjs   (EXPORT 可覆盖, 默认 8804)                      */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'exccheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.EXPORT || 8804);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-exccheck-'));
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 预加载脚本 (--require): 轮询触发目录里的 cmd-*.txt, 读一次就删.
   内容为数字 N -> setTimeout 抛 N 次同步异常 (uncaughtException);
   内容以 p 开头 (如 p2) -> 造 N 个未处理的 Promise rejection.
   产品代码一字不改, 验的是真 server.js 的异常处理器. */
const preSrc = [
  "const fs = require('fs');",
  "const path = require('path');",
  "const dir = process.env.EXC_TRIGGER_DIR;",
  "if (dir) {",
  "  const cmds = [];",
  "  const poll = setInterval(() => {",
  "    let lst = [];",
  "    try { lst = fs.readdirSync(dir); } catch { return; }",
  "    lst.sort();",
  "    for (const n of lst) {",
  "      if (!/^cmd-/.test(n)) continue;",
  "      const f = path.join(dir, n);",
  "      let s = '';",
  "      try { s = fs.readFileSync(f, 'utf8').trim(); } catch { continue; }",
  "      try { fs.unlinkSync(f); } catch { continue; }",
  "      if (s[0] === 'p') { const k = Number(s.slice(1)) || 1; for (let i = 0; i < k; i++) Promise.reject(new Error('inject-rej')); }",
  "      else { const k = Number(s) || 1; for (let i = 0; i < k; i++) setTimeout(() => { throw new Error('inject-exc'); }, 5 + i * 3); }",
  "    }",
  "  }, 15);",
  "  poll.unref && poll.unref();",
  "}",
].join('\n');

function mkInstance(tag, envExtra) {
  const dir = path.join(tmp, tag);
  const LAPPDATA = path.join(dir, 'lapp');
  fs.mkdirSync(LAPPDATA, { recursive: true });
  const trig = path.join(dir, 'trig');
  fs.mkdirSync(trig, { recursive: true });
  const pre = path.join(dir, 'preload-exc.cjs');
  fs.writeFileSync(pre, preSrc, 'utf8');
  const outFile = path.join(dir, 'server.out.log');
  const errFd = fs.openSync(path.join(dir, 'server.err.log'), 'a');
  const outFd = fs.openSync(outFile, 'a');
  const child = spawn(process.execPath, ['--require', pre, path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(envExtra.PORT), LOCALAPPDATA: LAPPDATA,
      LANSHELF_DATA: path.join(dir, 'data'), LANSHELF_CACHE: path.join(dir, 'cache'),
      LANSHELF_LOG_DIR: dir, BROWSE_ROOT: dir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
      EXC_TRIGGER_DIR: trig,
      ...envExtra.env,
    },
    stdio: ['ignore', outFd, errFd],
  });
  let exited = false, code = null, sig = null;
  child.on('exit', (c, s) => { exited = true; code = c; sig = s; });
  return { child, dir, trig, outFile, get exited() { return exited; }, get code() { return code; }, get sig() { return sig; },
    trigger(s) { fs.writeFileSync(path.join(trig, 'cmd-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.txt'), s, 'utf8'); },
  };
}

function req(port, method, pathname, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}
const page = (port) => ({ Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' });

async function waitUp(port, inst) {
  for (let i = 0; i < 60; i++) {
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

let A = null, B = null, C = null, D = null;
try {
  /* ---------- A: 阈值未到不退 / 到了以非 0 退出码退 ---------- */
  console.log('\nA 阈值与退出码 (EXC_LIMIT=3, DECAY=100000 使衰减不干扰)');
  A = mkInstance('a', { PORT: 8804, env: { EXC_LIMIT: '3', EXC_DECAY_EVERY: '100000' } });
  ok(await waitUp(8804, A), 'A 实例起来了');
  A.trigger('2');
  await sleep(600);
  ok(!A.exited, '抛 2 次 (< 3) 后进程还活着');
  const stA = await req(8804, 'GET', '/api/stats', page(8804));
  ok(stA.status === 200, '少量异常后 /api/stats 仍 200', stA.status);
  A.trigger('1');
  ok(await waitExit(A, 4000), '累计到 3 次 (含 uncaughtException) 后进程退出');
  ok(A.code === 3, '退出码为 EXC_EXIT_CODE 默认值 3 (非 0)', A.code + ' sig=' + A.sig);
  let outA = '', diagA = '';
  try { outA = fs.readFileSync(A.outFile, 'utf8'); } catch {}
  try { diagA = fs.readFileSync(path.join(A.dir, 'server.diag.log'), 'utf8'); } catch {}
  ok(/uncaughtException/.test(outA), 'out.log 有 uncaughtException 日志行 (原行为保留)');
  ok(/主动退出/.test(outA), 'out.log 有 主动退出 一行 (退出原因留痕)');
  ok(/exc uncaughtException inWindow=/.test(diagA), 'diag.log 有 exc 计数行 (可 grep)');

  /* ---------- B: unhandledRejection 也计数并触发退出 ---------- */
  console.log('\nB unhandledRejection (EXC_LIMIT=2)');
  B = mkInstance('b', { PORT: 8805, env: { EXC_LIMIT: '2', EXC_DECAY_EVERY: '100000' } });
  ok(await waitUp(8805, B), 'B 实例起来了');
  B.trigger('p1');
  await sleep(700);
  ok(!B.exited, '1 个 unhandledRejection 后还活着 (不足 2)');
  B.trigger('1');
  ok(await waitExit(B, 4000), '1 个 uncaught + 1 个 unhandledRejection 合计到 2 后退出');
  ok(B.code === 3, 'B 退出码 3', B.code);
  let outB = '';
  try { outB = fs.readFileSync(B.outFile, 'utf8'); } catch {}
  ok(/unhandledRejection/.test(outB), 'B out.log 有 unhandledRejection 日志行');

  /* ---------- C: 衰减 -- 异常后大量成功请求把阈值降下去 ---------- */
  console.log('\nC 衰减 (EXC_LIMIT=2, EXC_DECAY_EVERY=5)');
  C = mkInstance('c', { PORT: 8806, env: { EXC_LIMIT: '2', EXC_DECAY_EVERY: '5' } });
  ok(await waitUp(8806, C), 'C 实例起来了');
  C.trigger('1');
  await sleep(500);
  ok(!C.exited, '1 次异常后还活着');
  // 发 6 个成功请求: 第 5 个之后窗口里那次异常被减掉 -> 再抛 1 次只有 1 次, 不到 2
  for (let i = 0; i < 6; i++) await req(8806, 'GET', '/favicon.svg', page(8806));
  await sleep(200);
  C.trigger('1');
  await sleep(900);
  ok(!C.exited, '异常 + 6 个成功请求 + 再 1 次异常: 不退出 (衰减把第一次减掉了)');
  const stC = await req(8806, 'GET', '/api/stats', page(8806));
  ok(stC.status === 200, 'C 仍能响应', stC.status);
  C.trigger('1');
  ok(await waitExit(C, 4000), '再抛 1 次 (窗口内 2 次) 退出');
  ok(C.code === 3, 'C 退出码 3', C.code);

  /* ---------- D: 窗口过期 ---------- */
  console.log('\nD 窗口过期 (EXC_LIMIT=2, EXC_WINDOW_MS=1500, DECAY=100000)');
  D = mkInstance('d', { PORT: 8807, env: { EXC_LIMIT: '2', EXC_WINDOW_MS: '1500', EXC_DECAY_EVERY: '100000' } });
  ok(await waitUp(8807, D), 'D 实例起来了');
  D.trigger('1');
  await sleep(500);
  ok(!D.exited, '1 次异常后还活着');
  await sleep(1600);
  D.trigger('1');
  await sleep(900);
  ok(!D.exited, '隔了 > 窗口再抛 1 次: 旧的不再计数, 不退出');
  D.trigger('1');
  ok(await waitExit(D, 4000), '窗口内再抛 1 次到 2 次: 退出');
  ok(D.code === 3, 'D 退出码 3', D.code);
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + e.message);
} finally {
  for (const inst of [A, B, C, D]) { try { inst && inst.child.kill(); } catch {} }
}

console.log('\nexccheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
