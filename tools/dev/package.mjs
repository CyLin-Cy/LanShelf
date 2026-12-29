#!/usr/bin/env node
/* 白名单发布打包 (Q-09 第 1 步).
   用法:
     node tools/dev/package.mjs
     node tools/dev/package.mjs --zip
     node tools/dev/package.mjs --out <DIR> [--zip] [--root <REPO>]
   默认输出: <REPO>/dist/LanShelf-<version>/ 与同级 .manifest.json; --zip 额外生成 .zip.
   只复制 RELEASE_FILES 列出的文件; 缺文件, 多文件, 禁止文件或版本不一致都非零退出.
   不修改仓库产品文件; dist/ 已由 .gitignore 忽略. */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DEFAULT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/* 发布白名单: 只列运行时或随包说明文件. 新增运行时模块时必须同步这里.
   public/parts.json 是开发期函数归属清单, tools/dev/ 是开发辅助, 均不进包. */
export const RELEASE_FILES = [
  'server.js',
  'package.json',
  'tray.ps1',
  'tray-supervisor.ps1',
  '启动托盘.vbs',
  'README.md',
  'src/config-store.js',
  'src/config-update.js',
  'src/rate-limit.js',
  'src/session-store.js',
  'src/task-registry.js',
  'src/subtitle-job-waiters.js',
  'src/subtitle-grace.js',
  'src/memory-guard.js',
  'src/auto-clean.js',
  'src/server-lifecycle.js',
  'src/cache-policy.js',
  'src/mp4-parse.js',
  'src/encoder-probe.js',
  'src/container-duration.js',
  'src/route-table.js',
  'src/root-realpath.js',
  'src/routes/admin-sessions.js',
  'src/routes/admin-config.js',
  'src/routes/admin-logout.js',
  'src/routes/admin-session.js',
  'src/routes/admin-audit-clear.js',
  'src/routes/admin-audit-read.js',
  'src/routes/admin-challenge.js',
  'src/routes/admin-login.js',
  'src/routes/login.js',
  'src/routes/sync-events.js',
  'src/routes/logout.js',
  'src/routes/play-plan.js',
  'src/routes/cover.js',
  'src/routes/dims.js',
  'src/routes/probe.js',
  'src/routes/fileinfo.js',
  'src/routes/thumb.js',
  'src/routes/log.js',
  'src/routes/playcfg.js',
  'src/routes/searchcfg.js',
  'src/routes/searchcfg-post.js',
  'src/routes/subtitle.js',
  'src/routes/shutdown.js',
  'src/routes/users.js',
  'src/routes/browse.js',
  'src/routes/config.js',
  'src/routes/list.js',
  'src/routes/search.js',
  'src/routes/thumbcache.js',
  'src/routes/thumbcache-post.js',
  'src/routes/roots.js',
  'src/routes/play-status.js',
  'src/routes/play.js',
  'src/routes/file.js',
  'src/routes/subtitle-file.js',
  'src/routes/subtitle-ext-file.js',
  'src/routes/subtitle-ext.js',
  'src/routes/play-jobs.js',
  'src/routes/play-done.js',
  'src/routes/browseopts.js',
  'src/routes/play-ack.js',
  'src/routes/covers.js',
  'src/routes/play-cancel.js',
  'src/routes/stats.js',
  'src/stats-snapshot.js',
  'src/log-queue.js',
  'src/search-index.js',
  'src/play-owner.js',
  'src/play-service.js',
  'src/subtitle-service.js',
  'src/thumb-service.js',
  'src/search-service.js',
  'src/theme-resolve.js',
  'src/mkv-parse.js',
  'public/index.html',
  'public/app.css',
  'public/sp-util.js',
  'public/sp-shell.js',
  'public/sp-stores.js',
  'public/fbc.js',
  'public/favicon.svg',
  'public/cue-preview.mp4',
  'public/cue-preview.vtt',
  'tools/thumb.ps1',
  'tools/everything/ev-helper.ps1',
  'tools/everything/Everything64.dll',
];

const FORBIDDEN = [
  'config/', 'logs/', 'test/', 'docs/', 'backup/', '.git/', 'tools/dev/',
  'test-manual/', 'public/parts.json', 'desktop.ini',
];

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function fail(msg) {
  const e = new Error(msg);
  e.isPackageError = true;
  throw e;
}

function parseArgs(argv) {
  const o = { out: '', zip: false, root: ROOT_DEFAULT, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--zip') o.zip = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--out') { o.out = argv[++i] || ''; if (!o.out) fail('--out 缺少目录参数'); }
    else if (a.startsWith('--out=')) o.out = a.slice(6);
    else if (a === '--root') { o.root = argv[++i] || ''; if (!o.root) fail('--root 缺少目录参数'); }
    else if (a.startsWith('--root=')) o.root = a.slice(7);
    else fail('不认识的参数: ' + a);
  }
  o.root = path.resolve(o.root);
  return o;
}

export function readVersion(root) {
  const pkgPath = path.join(root, 'package.json');
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')); }
  catch (e) { fail('读不到或解析不了 package.json: ' + e.message); }
  const pkgVersion = String(pkg.version || '').trim();
  if (!pkgVersion) fail('package.json 缺少 version');
  let srv;
  try { srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8'); }
  catch (e) { fail('读不到 server.js: ' + e.message); }
  const m = srv.match(/^const APP_VERSION = '([^']+)';/m);
  if (!m) fail('server.js 找不到行首 const APP_VERSION 定义');
  if (m[1] !== pkgVersion) fail('版本不一致: package.json=' + pkgVersion + ', server.js=' + m[1]);
  return pkgVersion;
}

function validateSources(root, version) {
  if (RELEASE_FILES.length === 0) fail('RELEASE_FILES 为空');
  const seen = new Set();
  const entries = [];
  for (const rel of RELEASE_FILES) {
    if (seen.has(rel)) fail('RELEASE_FILES 有重复项: ' + rel);
    seen.add(rel);
    for (const bad of FORBIDDEN) {
      if (rel === bad || rel.startsWith(bad.endsWith('/') ? bad : bad + '/')) fail('白名单包含禁止项: ' + rel);
    }
    const abs = path.join(root, rel);
    let st;
    try { st = fs.lstatSync(abs); } catch { fail('白名单文件不存在: ' + rel); }
    if (!st.isFile()) fail('白名单路径不是普通文件: ' + rel);
    entries.push({ path: rel, bytes: st.size, sha256: sha256(abs) });
  }

  const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  /* server.js 静态 require 的 src 模块必须在白名单内; 新增运行时模块若未同步白名单会在这里失败. */
  for (const m of srv.matchAll(/require\(['"]\.\/(src\/[^'"]+)['"]\)/g)) {
    let rel = m[1];
    if (!path.extname(rel)) rel += '.js';
    if (!seen.has(rel)) fail('server.js require 的模块未列入白名单: ' + rel);
  }
  /* server.js 通过 PUBLIC_DIR 拼接的静态资产必须在白名单内. */
  for (const m of srv.matchAll(/path\.join\(PUBLIC_DIR,\s*'([^']+)'\)/g)) {
    const rel = 'public/' + m[1];
    if (!seen.has(rel)) fail('server.js 引用的 public 资产未列入白名单: ' + rel);
  }
  /* 白名单内 src 模块若 require 相对模块, 目标也必须在白名单内. */
  for (const rel of RELEASE_FILES.filter((p) => p.startsWith('src/'))) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const m of src.matchAll(/require\(['"](\.\.?\/[^'"]+)['"]\)/g)) {
      let target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
      if (!path.extname(target)) target += '.js';
      if (!seen.has(target)) fail(rel + ' require 的模块未列入白名单: ' + target);
    }
  }
  /* 托盘 dot-source 的监督器必须在白名单内. */
  const tray = fs.readFileSync(path.join(root, 'tray.ps1'), 'utf8');
  if (!tray.includes("Join-Path $script:Root 'tray-supervisor.ps1'")) fail('tray.ps1 找不到 tray-supervisor.ps1 dot-source');
  if (!seen.has('tray-supervisor.ps1')) fail('tray-supervisor.ps1 未列入白名单');
  /* Everything DLL 哈希必须与 server.js 期望值一致. */
  const hm = srv.match(/const EV_DLL_SHA_EXPECT = '([0-9a-f]+)';/);
  if (!hm) fail('server.js 找不到 EV_DLL_SHA_EXPECT');
  const dll = entries.find((e) => e.path === 'tools/everything/Everything64.dll');
  if (dll.sha256 !== hm[1]) fail('Everything64.dll SHA-256 与 server.js EV_DLL_SHA_EXPECT 不一致');
  return entries;
}

function listFiles(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) listFiles(abs, base, out);
    else out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out.sort();
}

/* 输出目录比较用的归一化: path.resolve 处理相对路径, . 和 .., 分隔符与尾斜杠;
   Windows 路径大小写不敏感, 统一转小写比较; 盘根的尾斜杠保留. */
function outputCompareKey(p) {
  let s = path.resolve(p);
  if (process.platform === 'win32') s = s.toLowerCase();
  const rootPart = path.parse(s).root;
  while (s.length > rootPart.length && /[\\/]$/.test(s)) s = s.slice(0, -1);
  return s;
}

/* 输出目录守卫: 返回空串表示允许, 否则返回拒绝原因.
   盘根, 仓库根, 仓库子树, 仓库根的祖先都拒绝. defaultOut 只用于放行调用方
   在未传 --out 时计算出的默认输出路径; 显式传入仓库内路径一律拒绝. */
export function outputDirBlockedReason(outDir, root, { defaultOut = '' } = {}) {
  const outAbs = outputCompareKey(outDir);
  const rootAbs = outputCompareKey(root);
  if (outAbs === path.parse(outAbs).root) return '盘根';
  if (outAbs === rootAbs) return '仓库根';
  if (outAbs.startsWith(rootAbs + path.sep)) {
    if (defaultOut && outAbs === outputCompareKey(defaultOut)) return '';
    return '仓库子树';
  }
  if (rootAbs.startsWith(outAbs + path.sep)) return '仓库根的祖先';
  return '';
}

export function buildPackage({ root = ROOT_DEFAULT, outDir = '', zip = false, quiet = false } = {}) {
  root = path.resolve(root);
  const version = readVersion(root);
  const defaultOut = path.join(root, 'dist', 'LanShelf-' + version);
  const resolvedOut = path.resolve(outDir || defaultOut);
  const blocked = outputDirBlockedReason(resolvedOut, root, { defaultOut: outDir ? '' : defaultOut });
  if (blocked) fail('拒绝把输出目录设为' + blocked + ': ' + resolvedOut);
  const entries = validateSources(root, version);
  fs.rmSync(resolvedOut, { recursive: true, force: true });
  fs.mkdirSync(resolvedOut, { recursive: true });
  for (const rel of RELEASE_FILES) {
    const dst = path.join(resolvedOut, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(root, rel), dst);
  }
  const actual = listFiles(resolvedOut);
  const expected = [...RELEASE_FILES].sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    const extra = actual.filter((x) => !expected.includes(x));
    const missing = expected.filter((x) => !actual.includes(x));
    fail('打包目录文件集合与白名单不一致; 多出: ' + (extra.join(', ') || '无') + '; 缺少: ' + (missing.join(', ') || '无'));
  }
  for (const rel of actual) {
    for (const bad of FORBIDDEN) {
      if (rel === bad || rel.startsWith(bad.endsWith('/') ? bad : bad + '/')) fail('打包目录包含禁止项: ' + rel);
    }
  }
  const manifestPath = resolvedOut.replace(/[\\/]+$/, '') + '.manifest.json';
  const manifest = {
    name: 'LanShelf-' + version,
    version,
    generatedAt: new Date().toISOString(),
    files: entries,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  let zipPath = '';
  if (zip) {
    zipPath = resolvedOut.replace(/[\\/]+$/, '') + '.zip';
    fs.rmSync(zipPath, { force: true });
    const esc = (s) => s.replace(/'/g, "''");
    const ps = "$ErrorActionPreference='Stop'; Compress-Archive -LiteralPath '" + esc(resolvedOut)
      + "' -DestinationPath '" + esc(zipPath) + "' -Force";
    const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], {
      encoding: 'utf8', windowsHide: true, timeout: 120000,
    });
    if (r.status !== 0 || !fs.existsSync(zipPath)) {
      fail('生成 zip 失败: ' + ((r.stderr || r.stdout || '').trim() || ('exit ' + r.status)));
    }
  }
  if (!quiet) {
    console.log('PACKAGE_OK name=LanShelf-' + version + ' files=' + entries.length);
    console.log('dir ' + resolvedOut);
    console.log('manifest ' + manifestPath);
    if (zipPath) console.log('zip ' + zipPath);
  }
  return { version, outDir: resolvedOut, manifestPath, zipPath, manifest };
}

function main() {
  let o;
  try { o = parseArgs(process.argv.slice(2)); }
  catch (e) { console.error('PACKAGE_FAIL ' + e.message); process.exit(1); }
  if (o.help) {
    console.log('用法: node tools/dev/package.mjs [--out DIR] [--zip] [--root REPO]');
    console.log('白名单文件: ' + RELEASE_FILES.length + ' 个');
    return;
  }
  try {
    buildPackage({ root: o.root, outDir: o.out, zip: o.zip });
  } catch (e) {
    console.error('PACKAGE_FAIL ' + (e && e.message || e));
    process.exit(1);
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) main();
