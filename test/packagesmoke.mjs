#!/usr/bin/env node
/* 发布包解压 smoke (Q-09 第 2 步).
   用法: node test/packagesmoke.mjs [--keep]
   流程:
     1. 调 tools/dev/package.mjs --zip 生成发布目录, manifest 和 zip.
     2. 用 PowerShell 调 .NET System.IO.Compression.ZipFile 解压到临时目录, 核对文件集合与白名单.
     3. 在解压目录直接启动 server.js (PORT/DATA/CACHE/LOG_DIR/LOCALAPPDATA 全隔离),
        检查 /, /settings, 静态资源, /api/config 版本, 并用 local.token 走 /api/shutdown 干净退出.
     4. 在解压目录用 Windows PowerShell 5.1 启动真实 tray.ps1, 检查托盘拉起服务,
        首页/设置页可访问, 到点退出后端口释放且子 node 不存在.
     5. 负向: 在临时副本删除 src/config-store.js 或 tray-supervisor.ps1 后打包必须非零退出.
   退出码: 0 = 全部通过; 1 = 有失败; 2 = 无失败但关键段被跳过 (不计通过).
   不写真实 8787/config/logs; 所有运行数据在系统临时目录. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RELEASE_FILES } from '../tools/dev/package.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_SCRIPT = path.join(ROOT, 'tools', 'dev', 'package.mjs');
const KEEP = process.argv.includes('--keep');
const checks = [];
let failed = 0;
let skipped = 0;
let tmpRoot = '';
let directChild = null;
let trayChild = null;
let trayPidFromLog = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (s) => console.log(s);
function check(name, cond, detail = '') {
  const ok = !!cond;
  checks.push({ name, ok, detail: String(detail) });
  if (ok) log('  [OK] ' + name + (detail ? '  [' + detail + ']' : ''));
  else { failed++; log('  [XX] ' + name + (detail ? '  -> ' + detail : '')); }
  return ok;
}
function skipCheck(name, reason) {
  skipped++;
  checks.push({ name, ok: false, skipped: true, reason: String(reason) });
  log('  [SKIP] ' + name + '  (' + reason + ')');
}
function killTree(pid) {
  if (!pid) return;
  try { spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch {}
}
function listFiles(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) listFiles(abs, base, out);
    else out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out.sort();
}
function findAppDir(dir) {
  if (fs.existsSync(path.join(dir, 'server.js'))) return dir;
  const hits = [];
  const walk = (d, depth) => {
    if (depth > 3) return;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const p = path.join(d, ent.name);
      if (fs.existsSync(path.join(p, 'server.js'))) hits.push(p);
      else walk(p, depth + 1);
    }
  };
  walk(dir, 0);
  if (hits.length !== 1) throw new Error('解压目录找不到唯一 app 根: ' + dir + ' hits=' + hits.length);
  return hits[0];
}
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}
function portOpen(port) {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port });
    const done = (v) => { try { s.destroy(); } catch {} resolve(v); };
    s.setTimeout(300, () => done(false));
    s.on('connect', () => done(true));
    s.on('error', () => done(false));
  });
}
async function httpGet(url, timeoutMs = 5000) {
  const r = await fetch(url, { method: 'GET', headers: { 'Sec-Fetch-Site': 'same-origin' }, signal: AbortSignal.timeout(timeoutMs) });
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, headers: r.headers, bytes: buf.length, text: buf.toString('utf8') };
}
async function waitUp(base, child, ms = 20000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) return false;
    try {
      const r = await fetch(base + '/', { method: 'HEAD', headers: { 'Sec-Fetch-Site': 'same-origin' }, signal: AbortSignal.timeout(800) });
      if (r.status < 500) return true;
    } catch {}
    await sleep(150);
  }
  return false;
}
function waitExit(child, ms) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve({ code: child.exitCode, signal: child.signalCode });
    let done = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(t); resolve(v); };
    const t = setTimeout(() => finish({ code: null, signal: 'TIMEOUT' }), ms);
    child.once('exit', (code, signal) => finish({ code, signal }));
  });
}
function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function readText(p) { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } }

async function main() {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-pkg-smoke-'));
  log('临时目录 ' + tmpRoot);
  const stageDir = path.join(tmpRoot, 'LanShelf-pkg');
  const unpackDir = path.join(tmpRoot, 'unpacked');
  const runTmp = path.join(tmpRoot, 'run');
  fs.mkdirSync(unpackDir, { recursive: true });
  fs.mkdirSync(runTmp, { recursive: true });

  /* ---------- 1. 白名单打包 + zip ---------- */
  log('\n[1] 白名单打包');
  const pkg = spawnSync(process.execPath, [PKG_SCRIPT, '--out', stageDir, '--zip'], { cwd: ROOT, encoding: 'utf8', timeout: 180000 });
  const pkgOut = (pkg.stdout || '') + (pkg.stderr || '');
  check('package.mjs --zip 退出码 0', pkg.status === 0, 'exit=' + pkg.status + ' ' + pkgOut.trim().replace(/\s+/g, ' ').slice(0, 240));
  if (pkg.status !== 0) throw new Error('打包失败');
  const version = JSON.parse(fs.readFileSync(path.join(stageDir, 'package.json'), 'utf8')).version;
  const manifestPath = stageDir.replace(/[\\/]+$/, '') + '.manifest.json';
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const manifestPaths = manifest.files.map((f) => f.path).sort();
  check('manifest 文件数与白名单一致', manifestPaths.length === RELEASE_FILES.length, manifestPaths.length + '/' + RELEASE_FILES.length);
  check('manifest 与 RELEASE_FILES 完全一致', JSON.stringify(manifestPaths) === JSON.stringify([...RELEASE_FILES].sort()));
  const stageFiles = listFiles(stageDir);
  check('打包目录无多余文件', JSON.stringify(stageFiles) === JSON.stringify([...RELEASE_FILES].sort()), stageFiles.length + ' files');
  const forbiddenHits = stageFiles.filter((f) => /^(config|logs|test|docs|backup|\.git|test-manual)\//.test(f) || f === 'public/parts.json' || f.startsWith('tools/dev/') || f === 'desktop.ini');
  check('打包目录不含 config/logs/test/docs/backup/.git/tools/dev/parts.json', forbiddenHits.length === 0, forbiddenHits.join(', '));
  const zipPath = stageDir.replace(/[\\/]+$/, '') + '.zip';
  check('zip 已生成', fs.existsSync(zipPath) && fs.statSync(zipPath).size > 0, zipPath);

  /* ---------- 2. 解压 + 文件集合 ---------- */
  log('\n[2] 解压与文件核对');
  const esc = (s) => s.replace(/'/g, "''");
  /* GitHub Actions windows-latest 的 PowerShell 5.1 里 Expand-Archive -Force 报
     "Cannot find an overload for ExtractToDirectory and the argument count: 3"
     (其 .NET Framework 没有 3 参重载). 直接调 ZipFile 的静态 2 参重载
     ExtractToDirectory(zip, dir), 不依赖 Expand-Archive 的重载探测.
     unpackDir 是 mkdtemp 新建的空目录, 2 参重载可写入; 已存在非空目录会抛 IOException. */
  const exScript = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('" + esc(zipPath) + "', '" + esc(unpackDir) + "')";
  const ex = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', exScript],
  { encoding: 'utf8', timeout: 120000, windowsHide: true });
  check('ZipFile.ExtractToDirectory 解压 zip 成功', ex.status === 0, (ex.stderr || ex.stdout || '').trim().slice(0, 240));
  if (ex.status !== 0) throw new Error('解压失败');
  const appDir = findAppDir(unpackDir);
  log('  解压 app 目录 ' + appDir);
  const unpackedFiles = listFiles(appDir);
  check('解压目录文件集合与白名单一致', JSON.stringify(unpackedFiles) === JSON.stringify([...RELEASE_FILES].sort()), unpackedFiles.length + ' files');
  check('解压后中文文件名 启动托盘.vbs 存在', fs.existsSync(path.join(appDir, '启动托盘.vbs')));
  for (const rel of ['server.js', 'package.json', 'tray.ps1', 'tray-supervisor.ps1', 'src/config-store.js', 'src/session-store.js', 'src/task-registry.js', 'src/server-lifecycle.js', 'src/cache-policy.js', 'src/mp4-parse.js', 'src/encoder-probe.js', 'src/container-duration.js', 'public/index.html', 'public/app.css', 'public/sp-util.js', 'public/fbc.js', 'public/favicon.svg', 'public/cue-preview.mp4', 'public/cue-preview.vtt', 'tools/thumb.ps1', 'tools/everything/ev-helper.ps1', 'tools/everything/Everything64.dll']) {
    if (!fs.existsSync(path.join(appDir, rel))) { check('解压文件存在: ' + rel, false); throw new Error('缺文件 ' + rel); }
  }
  check('解压目录关键依赖文件齐全 (22 项)', true);
  const parsePs = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
    "$ErrorActionPreference='Stop'; $bad=0; foreach($f in @('tray.ps1','tray-supervisor.ps1','tools/thumb.ps1','tools/everything/ev-helper.ps1')){ $e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile((Join-Path '" + esc(appDir) + "' $f),[ref]$null,[ref]$e); if($e.Count){ Write-Output ($f + ': ' + $e.Count + ' parse errors'); $bad=1 } }; if($bad){ exit 1 }"],
  { encoding: 'utf8', timeout: 60000, windowsHide: true });
  check('PowerShell 5.1 解析 4 个 .ps1 零语法错误', parsePs.status === 0, (parsePs.stderr || parsePs.stdout || '').trim().slice(0, 240));

  /* ---------- 3. 直接启动 server.js + HTTP + 优雅关闭 ---------- */
  log('\n[3] 解压目录直接启动 server.js');
  const direct = path.join(runTmp, 'direct');
  const dData = path.join(direct, 'data'), dCache = path.join(direct, 'cache'), dLogs = path.join(direct, 'logs'), dLocal = path.join(direct, 'localappdata'), dBrowse = path.join(direct, 'browse');
  for (const d of [dData, dCache, dLogs, dLocal, dBrowse]) fs.mkdirSync(d, { recursive: true });
  const dPort = await freePort();
  const outFd = fs.openSync(path.join(dLogs, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(dLogs, 'server.err.log'), 'a');
  directChild = spawn(process.execPath, [path.join(appDir, 'server.js')], {
    cwd: appDir,
    env: { ...process.env, PORT: String(dPort), HOST: '127.0.0.1', LANSHELF_DATA: dData, LANSHELF_CACHE: dCache,
      LANSHELF_LOG_DIR: dLogs, LOCALAPPDATA: dLocal, BROWSE_ROOT: dBrowse, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1', PLAY_CACHE_MAX: '' },
    stdio: ['ignore', outFd, errFd], windowsHide: true,
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  const dBase = 'http://127.0.0.1:' + dPort;
  const up = await waitUp(dBase, directChild, 20000);
  check('直接启动服务监听 127.0.0.1:' + dPort, up);
  if (!up) {
    log('--- server.err.log ---\n' + readText(path.join(dLogs, 'server.err.log')));
    log('--- server.out.log ---\n' + readText(path.join(dLogs, 'server.out.log')).slice(-2000));
    throw new Error('直接启动服务失败');
  }
  const home = await httpGet(dBase + '/');
  check('GET / -> 200', home.status === 200, 'status=' + home.status + ' bytes=' + home.bytes);
  check('GET / 含首页/设置页模板标记', /<!doctype html>/i.test(home.text) && home.text.includes('id="setPage"') && home.text.includes('<title>Lan Shelf</title>'));
  const settings = await httpGet(dBase + '/settings');
  check('GET /settings -> 200', settings.status === 200, 'status=' + settings.status + ' bytes=' + settings.bytes);
  check('GET /settings 含设置页标记', /<!doctype html>/i.test(settings.text) && settings.text.includes('id="setPage"') && settings.text.includes('sp-sec'));
  const assets = [
    ['/app.css', 100000, /text\/css/i],
    ['/sp-util.js', 10000, /javascript/i],
    ['/fbc.js', 5000, /javascript/i],
    ['/favicon.svg', 100, /svg/i],
    ['/cue-preview.vtt', 10, /text\/vtt|plain/i],
    ['/cue-preview.mp4', 4000, /video\/mp4|octet-stream/i],
  ];
  for (const [p, minBytes, ctRe] of assets) {
    const r = await httpGet(dBase + p);
    check('GET ' + p + ' -> 200 且内容非空', r.status === 200 && r.bytes >= minBytes, 'status=' + r.status + ' bytes=' + r.bytes + ' type=' + (r.headers.get('content-type') || ''));
    if (r.status === 200 && r.headers.get('content-type')) check('GET ' + p + ' Content-Type 合理', ctRe.test(r.headers.get('content-type')), r.headers.get('content-type'));
  }
  const ico = await httpGet(dBase + '/favicon.ico');
  check('GET /favicon.ico -> 200', ico.status === 200, 'status=' + ico.status + ' bytes=' + ico.bytes);
  const cfg = await httpGet(dBase + '/api/config');
  let cfgJson = null;
  try { cfgJson = JSON.parse(cfg.text); } catch {}
  check('GET /api/config -> 200 且 version 与 package.json 一致', cfg.status === 200 && cfgJson && cfgJson.version === version, 'status=' + cfg.status + ' version=' + (cfgJson && cfgJson.version) + ' expected=' + version);

  const tokenFile = path.join(dLocal, 'LanShelf', 'local.token');
  let token = '';
  for (let i = 0; i < 20 && !token; i++) { token = readText(tokenFile).trim(); if (!token) await sleep(100); }
  check('隔离 LOCALAPPDATA 生成 local.token', !!token, tokenFile);
  if (token) {
    const sd = await fetch(dBase + '/api/shutdown', { method: 'POST', headers: { 'x-local-token': token, 'Content-Length': '0' } });
    check('POST /api/shutdown 带 local.token -> 200', sd.status === 200, 'status=' + sd.status);
  } else {
    try { directChild.kill(); } catch {}
  }
  const dex = await waitExit(directChild, 8000);
  check('直接启动的 server 干净退出 (exit code 0)', dex.code === 0, 'code=' + dex.code + ' signal=' + dex.signal);
  if (dex.code === null) killTree(directChild.pid);
  const dOut = readText(path.join(dLogs, 'server.out.log'));
  check('server.out.log 记录优雅关闭开始与 drained 结束', dOut.includes('开始优雅关闭 (api/shutdown)') && dOut.includes('优雅关闭结束 (api/shutdown/drained)'), dOut.split(/\r?\n/).filter((l) => l.includes('优雅关闭') || l.includes('开始优雅关闭')).slice(-2).join(' | '));
  await sleep(200);
  check('直接启动停止后端口释放', !(await portOpen(dPort)));
  check('直接启动未在解压目录生成 config/ 或 logs/', !fs.existsSync(path.join(appDir, 'config')) && !fs.existsSync(path.join(appDir, 'logs')));

  /* ---------- 4. 真实托盘 smoke ---------- */
  log('\n[4] 解压目录真实托盘启动与退出');
  const trayTmp = path.join(runTmp, 'tray');
  const tData = path.join(trayTmp, 'data'), tCache = path.join(trayTmp, 'cache'), tLocal = path.join(trayTmp, 'localappdata'), tBrowse = path.join(trayTmp, 'browse');
  for (const d of [tData, tCache, tLocal, tBrowse]) fs.mkdirSync(d, { recursive: true });
  const tPort = await freePort();
  let traySkipped = false;
  try {
    trayChild = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', path.join(appDir, 'tray.ps1')], {
      cwd: appDir,
      env: { ...process.env, PORT: String(tPort), HOST: '127.0.0.1', LANSHELF_NODE: process.execPath,
        LANSHELF_DATA: tData, LANSHELF_CACHE: tCache, LOCALAPPDATA: tLocal, BROWSE_ROOT: tBrowse,
        SEARCH_ENGINE: 'index', SHARP_DISABLE: '1', TRAY_NO_ERROR_POPUP: '1', TRAY_EXIT_AFTER_SECONDS: '12' },
      stdio: 'ignore', windowsHide: true,
    });
  } catch (e) {
    traySkipped = true;
    skipCheck('真实托盘启动', 'spawn-failed: ' + e.message);
  }
  if (!traySkipped) {
    const tBase = 'http://127.0.0.1:' + tPort;
    const tUp = await waitUp(tBase, trayChild, 20000);
    const trayLogPath = path.join(appDir, 'logs', 'tray.log');
    const tLog = () => readText(trayLogPath);
    check('托盘拉起解压目录的 node 服务 (端口 ' + tPort + ')', tUp, tLog().split(/\r?\n/).slice(-3).join(' | ').slice(0, 300));
    if (tUp) {
      const th = await httpGet(tBase + '/');
      const ts = await httpGet(tBase + '/settings');
      check('托盘实例 GET / 与 /settings -> 200', th.status === 200 && ts.status === 200, 'home=' + th.status + ' settings=' + ts.status);
    }
    const tEx = await waitExit(trayChild, 30000);
    check('托盘到点自行退出 (exit code 0)', tEx.code === 0, 'code=' + tEx.code + ' signal=' + tEx.signal);
    if (tEx.code === null) killTree(trayChild.pid);
    const tl = tLog();
    check('tray.log 记录使用 LANSHELF_NODE 的 node', /node \(LANSHELF_NODE\):/.test(tl), tl.split(/\r?\n/).find((l) => l.includes('node (LANSHELF_NODE)')) || '');
    check('tray.log 记录已启动 node PID', /已启动 node \(PID \d+\),端口/.test(tl), tl.split(/\r?\n/).find((l) => l.includes('已启动 node')) || '');
    check('tray.log 记录托盘已退出且无 FATAL', /托盘已退出/.test(tl) && !/FATAL/.test(tl), tl.split(/\r?\n/).slice(-2).join(' | ').slice(0, 240));
    const m = tl.match(/已启动 node \(PID (\d+)\),端口/);
    trayPidFromLog = m ? Number(m[1]) : 0;
    await sleep(300);
    check('托盘退出后端口释放', !(await portOpen(tPort)));
    check('托盘退出后子 node 进程已收走', trayPidFromLog > 0 && !pidAlive(trayPidFromLog), 'pid=' + trayPidFromLog);
  }

  /* ---------- 5. 负向: 缺文件打包必须失败 ---------- */
  log('\n[5] 负向: 缺文件时打包必须非零退出');
  for (const [i, missing] of ['src/config-store.js', 'tray-supervisor.ps1'].entries()) {
    const fixture = path.join(tmpRoot, 'neg-' + i);
    fs.cpSync(stageDir, fixture, { recursive: true });
    fs.rmSync(path.join(fixture, missing), { force: true });
    const negOut = path.join(tmpRoot, 'neg-out-' + i);
    const nr = spawnSync(process.execPath, [PKG_SCRIPT, '--root', fixture, '--out', negOut], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    const txt = (nr.stdout || '') + (nr.stderr || '');
    check('删除 ' + missing + ' 后打包非零退出并报缺失', nr.status !== 0 && txt.includes('白名单文件不存在: ' + missing), 'exit=' + nr.status + ' ' + txt.trim().replace(/\s+/g, ' ').slice(0, 200));
    check('缺文件失败后不产生输出目录 (' + missing + ')', !fs.existsSync(negOut));
  }

  log('\n检查项: 通过 ' + (checks.length - failed - skipped) + ' / 失败 ' + failed + ' / 跳过 ' + skipped + ' / 共 ' + checks.length);
}

let status = 'passed';
let reason = '';
try {
  await main();
  if (failed > 0) { status = 'failed'; reason = 'assertion-failed'; }
  else if (skipped > 0) { status = 'skipped'; reason = 'tray-skipped'; }
} catch (e) {
  status = 'failed';
  reason = String(e && e.message || e);
  failed++;
  log('\n[XX] 异常: ' + reason);
} finally {
  try { if (trayChild && trayChild.exitCode === null) killTree(trayChild.pid); } catch {}
  try { if (directChild && directChild.exitCode === null) killTree(directChild.pid); } catch {}
  try { if (trayPidFromLog) killTree(trayPidFromLog); } catch {}
  await sleep(300);
  if (status === 'passed' && !KEEP) {
    try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); log('临时目录已删除 ' + tmpRoot); }
    catch (e) { log('临时目录删除失败, 保留 ' + tmpRoot + ': ' + e.message); }
  } else {
    log('临时目录保留 ' + tmpRoot + (KEEP ? ' (--keep)' : ' (失败/跳过保留)'));
  }
}
log('##LS_RESULT## ' + JSON.stringify({ suite: 'packagesmoke', status, reason, passed: checks.filter((c) => c.ok).length, failed, skipped, total: checks.length }));
process.exit(status === 'passed' ? 0 : (status === 'skipped' ? 2 : 1));
