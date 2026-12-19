#!/usr/bin/env node
/* Q-08 可靠性专项: 默认单次未捕获异常/未处理拒绝受控退出与 fatal 日志;
   审计截断失败 500 不报假成功; 审计写入失败计数/健康/重试/恢复. 全程临时目录. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q08reliability.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q08-'));

const preSrc = [
  "const fs = require('fs');",
  "const path = require('path');",
  "const fsp = require('fs/promises');",
  "const dir = process.env.Q08_TRIGGER_DIR;",
  "if (dir) {",
  "  const poll = setInterval(() => {",
  "    let lst = [];",
  "    try { lst = fs.readdirSync(dir); } catch { return; }",
  "    for (const n of lst.sort()) {",
  "      if (!/^cmd-/.test(n)) continue;",
  "      const f = path.join(dir, n);",
  "      let s = '';",
  "      try { s = fs.readFileSync(f, 'utf8').trim(); } catch { continue; }",
  "      try { fs.unlinkSync(f); } catch { continue; }",
  "      if (s[0] === 'p') Promise.reject(new Error('inject-rej'));",
  "      else setTimeout(() => { throw new Error('inject-exc'); }, 5);",
  "    }",
  "  }, 15);",
  "  poll.unref && poll.unref();",
  "}",
  "const ot = fsp.truncate;",
  "fsp.truncate = async function (p, ...rest) {",
  "  if (String(p).endsWith('admin-audit.log') && process.env.Q08_FAIL_TRUNC && fs.existsSync(process.env.Q08_FAIL_TRUNC)) {",
  "    const e = new Error('injected truncate failure'); e.code = 'EACCES'; throw e;",
  "  }",
  "  return ot.call(fsp, p, ...rest);",
  "};",
  "const oa = fs.appendFileSync;",
  "fs.appendFileSync = function (p, ...rest) {",
  "  if (String(p).endsWith('admin-audit.log') && process.env.Q08_FAIL_APPEND && fs.existsSync(process.env.Q08_FAIL_APPEND)) {",
  "    const e = new Error('injected audit append failure'); e.code = 'EIO'; throw e;",
  "  }",
  "  return oa.call(fs, p, ...rest);",
  "};",
  "",
].join('\n');
const pre = path.join(tmp, 'preload-q08.cjs');
fs.writeFileSync(pre, preSrc, 'utf8');

function mkInstance(tag, port, envExtra) {
  const dir = path.join(tmp, tag);
  const trig = path.join(dir, 'trig');
  for (const d of [path.join(dir, 'data'), path.join(dir, 'cache'), path.join(dir, 'localappdata'), trig]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'folders.json'), JSON.stringify({ folders: [], overrides: {} }));
  const outFile = path.join(dir, 'server.out.log');
  const outFd = fs.openSync(outFile, 'a');
  const errFd = fs.openSync(path.join(dir, 'server.err.log'), 'a');
  const child = spawn(process.execPath, ['--require', pre, path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(port), HOST: '127.0.0.1', LANSHELF_DATA: path.join(dir, 'data'), LANSHELF_CACHE: path.join(dir, 'cache'),
      LANSHELF_LOG_DIR: dir, LOCALAPPDATA: path.join(dir, 'localappdata'), BROWSE_ROOT: dir,
      SEARCH_ENGINE: 'index', SHARP_DISABLE: '1', Q08_TRIGGER_DIR: trig,
      Q08_FAIL_TRUNC: path.join(dir, 'fail-trunc'), Q08_FAIL_APPEND: path.join(dir, 'fail-append'),
    }, envExtra || {}),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  let exited = false, code = null, sig = null;
  child.on('exit', (c, s) => { exited = true; code = c; sig = s; });
  return { child, dir, trig, outFile, port,
    get exited() { return exited; }, get code() { return code; }, get sig() { return sig; },
    trigger(s) { fs.writeFileSync(path.join(trig, 'cmd-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.txt'), s, 'utf8'); },
    out() { try { return fs.readFileSync(outFile, 'utf8'); } catch { return ''; } },
    diag() { try { return fs.readFileSync(path.join(dir, 'server.diag.log'), 'utf8'); } catch { return ''; } },
  };
}
function req(port, method, pathname, headers, body) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
  const hs = Object.assign({ Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' }, headers || {});
  if (payload) { hs['Content-Type'] = 'application/json'; hs['Content-Length'] = payload.length; }
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: hs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, json, text }); });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
    if (payload) r.write(payload);
    r.end();
  });
}
async function waitUp(inst, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (inst.exited) return false;
    try { const r = await req(inst.port, 'GET', '/api/stats'); if (r.status === 200) return true; } catch {}
    await sleep(150);
  }
  return false;
}
async function waitExit(inst, ms = 6000) {
  const end = Date.now() + ms;
  while (!inst.exited && Date.now() < end) await sleep(50);
  return inst.exited;
}

let A = null, B = null, C = null;
try {
  console.log('\n== 1. 默认单次 uncaughtException 受控退出 ==');
  A = mkInstance('a', 8898, {});
  ok(await waitUp(A), 'A 实例启动');
  A.trigger('1');
  ok(await waitExit(A, 6000), '单次未捕获异常后进程退出');
  ok(A.code === 3, '退出码为 EXC_EXIT_CODE 默认 3', A.code + ' sig=' + A.sig);
  const outA = A.out(), diagA = A.diag();
  ok(/uncaughtException/.test(outA) && /inject-exc/.test(outA), 'out.log 记录异常类型与原错误栈');
  ok(/致命未捕获异常 \(uncaughtException\): 受控退出, 退出码 3/.test(outA), 'out.log 记录致命受控退出原因与退出码');
  ok(/fatal kind=uncaughtException reason=uncaughtException exitCode=3 error=inject-exc/.test(diagA), 'diag.log 有结构化 fatal 行', diagA.split(/\r?\n/).filter((l) => l.includes('fatal')).join(' | '));
  ok(/shutdown begin reason=uncaughtException exitCode=3/.test(diagA), 'diag.log shutdown begin 含原因与退出码', diagA.split(/\r?\n/).filter((l) => l.includes('shutdown begin')).join(' | '));

  console.log('\n== 2. 默认单次 unhandledRejection 受控退出 ==');
  B = mkInstance('b', 8899, {});
  ok(await waitUp(B), 'B 实例启动');
  B.trigger('p1');
  ok(await waitExit(B, 6000), '单次未处理拒绝后进程退出');
  ok(B.code === 3, '退出码 3', B.code);
  const outB = B.out(), diagB = B.diag();
  ok(/unhandledRejection/.test(outB) && /inject-rej/.test(outB), 'out.log 记录未处理拒绝与原错误');
  ok(/fatal kind=unhandledRejection reason=unhandledRejection exitCode=3 error=inject-rej/.test(diagB), 'diag.log fatal 行含 unhandledRejection', diagB.split(/\r?\n/).filter((l) => l.includes('fatal')).join(' | '));
  ok(/shutdown begin reason=unhandledRejection exitCode=3/.test(diagB), 'shutdown begin 含 unhandledRejection');

  console.log('\n== 3. 审计截断失败/写入失败/健康与重试 ==');
  C = mkInstance('c', 8900, {});
  ok(await waitUp(C), 'C 实例启动');
  let r = await req(8900, 'POST', '/api/thumbcache', {}, { action: 'cap', capMode: 'unlimited' });
  ok(r.status === 200, '本地管理写操作成功', r.status);
  await sleep(200);
  const auditFile = path.join(C.dir, 'admin-audit.log');
  let disk = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  ok(disk.includes('"action":"thumbcache"'), '正常管理操作写入审计文件', disk.slice(-160));
  r = await req(8900, 'GET', '/api/admin/audit');
  ok(r.status === 200 && r.json && r.json.audit && r.json.audit.ok === true, '审计读取响应带 audit 健康且正常为 ok', r.status + ' ' + (r.json && JSON.stringify(r.json.audit)));
  r = await req(8900, 'GET', '/api/stats');
  ok(r.status === 200 && r.json && r.json.audit && typeof r.json.audit.writesOk === 'number' && r.json.audit.writesOk >= 1, '/api/stats 暴露 audit 健康计数', r.json && JSON.stringify(r.json.audit));

  fs.writeFileSync(path.join(C.dir, 'fail-trunc'), '1');
  r = await req(8900, 'DELETE', '/api/admin/audit');
  ok(r.status === 500, '非 ENOENT 的 truncate 失败返回 500', r.status + ':' + r.text.slice(0, 160));
  disk = fs.readFileSync(auditFile, 'utf8');
  ok(disk.includes('"action":"thumbcache"') && !disk.includes('"action":"admin.audit.clear"'), '截断失败时原审计保留且不写假成功留痕', disk.slice(-200));
  ok(/audit truncate failed errno=EACCES/.test(C.diag()), 'diag.log 记录 audit truncate failed errno', C.diag().split(/\r?\n/).filter((l) => l.includes('audit truncate')).join(' | '));
  fs.rmSync(path.join(C.dir, 'fail-trunc'), { force: true });

  fs.writeFileSync(path.join(C.dir, 'fail-append'), '1');
  const diskBeforeStrict = fs.readFileSync(auditFile, 'utf8');
  r = await req(8900, 'POST', '/api/thumbcache', {}, { action: 'cap', capMode: 'manual', capFixed: 5 });
  ok(r.status === 500 && r.json && r.json.code === 'audit-failed', '审计写入失败时普通 API 写请求返回 500 audit-failed', r.status + ' ' + r.text.slice(0, 160));
  ok(fs.readFileSync(auditFile, 'utf8') === diskBeforeStrict, '严格审计失败不落假成功记录');
  await sleep(200);
  r = await req(8900, 'GET', '/api/stats');
  ok(r.status === 200 && r.json.audit.writeFails >= 2 && r.json.audit.pending >= 1 && r.json.audit.ok === false, '写入失败后 stats.audit 计数/待重试可见', r.json && JSON.stringify(r.json.audit));
  r = await req(8900, 'GET', '/api/admin/audit');
  ok(r.status === 200 && r.json.audit && r.json.audit.ok === false, '审计读取响应暴露失败健康', r.json && JSON.stringify(r.json.audit));
  fs.rmSync(path.join(C.dir, 'fail-append'), { force: true });
  let recovered = false, lastAudit = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    const s = await req(8900, 'GET', '/api/stats');
    lastAudit = s.json && s.json.audit;
    if (lastAudit && lastAudit.ok === true && lastAudit.pending === 0 && lastAudit.recoveredAt > 0) { recovered = true; break; }
  }
  ok(recovered, '故障解除后待重试队列在周期重试中清空并恢复健康', JSON.stringify(lastAudit));
  disk = fs.readFileSync(auditFile, 'utf8');
  ok(disk.includes('"reason":"audit-failed"') && disk.includes('"ok":false'), '重试后待写的是失败审计记录 (audit-failed, ok:false)', disk.slice(-300));

  r = await req(8900, 'DELETE', '/api/admin/audit');
  ok(r.status === 200 && r.json && r.json.ok === true, '正常审计清空返回 200', r.status + ':' + r.text.slice(0, 120));
  disk = fs.readFileSync(auditFile, 'utf8');
  ok(disk.includes('"action":"admin.audit.clear"'), '清空成功后写入删除留痕', disk);

  console.log('\n== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 ==');
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  for (const inst of [A, B, C]) { try { if (inst && inst.child.exitCode === null) inst.child.kill(); } catch {} }
  await sleep(400);
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
}
process.exit(fail ? 1 : 0);
