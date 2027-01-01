#!/usr/bin/env node
/* T-20261230-04 (H-02): package output directory guard.
   Usage: node test/packageguard.mjs
   Pure path cases use synthetic strings; integration uses temporary fixture repos only.
   Never runs packaging against the real repository or a drive root as output. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { outputDirBlockedReason, buildPackage, RELEASE_FILES } from '../tools/dev/package.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_SCRIPT = path.join(ROOT, 'tools', 'dev', 'package.mjs');

if (process.platform !== 'win32') {
  console.log('SKIP: packageguard targets Windows path semantics');
  process.exit(0);
}

let pass = 0, fail = 0;
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
}
function eq(got, want, label) {
  ok(got === want, label, 'got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want));
}
function reason(outDir, root, opts) {
  return outputDirBlockedReason(outDir, root, opts);
}
function tryBuild(root, outDir) {
  let err = null, result = null;
  try { result = buildPackage({ root, outDir, quiet: true }); }
  catch (e) { err = e; }
  return { err, result };
}
function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); }
  catch { return null; }
}

console.log('== 1. pure guard: repository root and subtree ==');
eq(reason(ROOT, ROOT), '仓库根', 'output equals repo root');
eq(reason(ROOT + '\\', ROOT), '仓库根', 'output equals repo root with trailing separator');
eq(reason(ROOT.toLowerCase(), ROOT), '仓库根', 'output equals repo root case-insensitive');
eq(reason(ROOT.replace(/\\/g, '/') + '/', ROOT), '仓库根', 'output equals repo root with forward slashes');
eq(reason(path.join(ROOT, 'src'), ROOT), '仓库子树', 'output inside repo src');
eq(reason(path.join(ROOT, 'src') + '\\', ROOT), '仓库子树', 'output inside repo src with trailing separator');
eq(reason(path.join(ROOT, 'SRC').replace(/\\/g, '/').toUpperCase(), ROOT), '仓库子树', 'output inside repo src uppercase and forward slashes');
eq(reason(path.join(ROOT, 'dist', 'LanShelf-1.12.0'), ROOT), '仓库子树', 'explicit output inside repo dist blocked');
const DEF = path.join(ROOT, 'dist', 'LanShelf-1.12.0');
eq(reason(DEF, ROOT, { defaultOut: DEF }), '', 'computed default dist output allowed via defaultOut option');
eq(reason(path.join(ROOT, 'dist', 'other'), ROOT, { defaultOut: DEF }), '仓库子树', 'defaultOut option does not allow other repo subtree');
eq(reason(path.join(ROOT, 'src'), ROOT, { defaultOut: DEF }), '仓库子树', 'defaultOut option does not allow source subtree');

console.log('== 2. pure guard: ancestors and filesystem roots ==');
const DEEP = 'E:\\Work\\Team\\LanShelf';
eq(reason(DEEP, DEEP), '仓库根', 'synthetic deep root equals');
eq(reason('E:\\Work\\Team', DEEP), '仓库根的祖先', 'synthetic repo parent blocked as ancestor');
eq(reason('E:\\Work', DEEP), '仓库根的祖先', 'synthetic higher ancestor blocked as ancestor');
eq(reason('E:\\Work\\Team\\LanShelf2', DEEP), '', 'synthetic sibling sharing name prefix allowed');
const driveRoot = path.parse(ROOT).root;
eq(reason(driveRoot, ROOT), '盘根', 'repository drive root blocked');
eq(reason(driveRoot.toLowerCase(), ROOT), '盘根', 'repository drive root lowercase blocked');
eq(reason(driveRoot.replace(/\\/g, '/'), ROOT), '盘根', 'repository drive root forward slash blocked');
eq(reason('D:\\', ROOT), '盘根', 'other drive root blocked');
eq(reason('D:/', ROOT), '盘根', 'other drive root forward slash blocked');
eq(reason('\\\\server\\share\\', ROOT), '盘根', 'UNC share root blocked');
eq(reason('\\\\server\\share', ROOT), '盘根', 'UNC share root without trailing separator blocked');
eq(reason('\\\\server\\share\\repo\\src', '\\\\server\\share\\repo'), '仓库子树', 'UNC repo subtree blocked');
eq(reason('\\\\server\\share\\repo2', '\\\\server\\share\\repo'), '', 'UNC sibling sharing name prefix allowed');

console.log('== 3. pure guard: relative paths and external outputs ==');
const cwd0 = process.cwd();
/* Own fixture at a fixed shape (<tmp>/a/b/LanShelf) so relative-path semantics do not
   depend on the real repository's depth or directory name (CI / deep clones). */
const relTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-packageguard-rel-'));
const relRepo = path.join(relTmp, 'a', 'b', 'LanShelf');
fs.mkdirSync(path.join(relRepo, 'src'), { recursive: true });
fs.mkdirSync(path.join(relRepo, 'public'), { recursive: true });
try {
  process.chdir(relRepo);
  eq(reason('src', relRepo), '仓库子树', 'relative path src resolves inside fixture repo');
  eq(reason('.\\src\\..\\public', relRepo), '仓库子树', 'relative dot segments resolve inside fixture repo');
  eq(reason('..', relRepo), '仓库根的祖先', 'relative parent resolves to fixture repo ancestor');
  eq(reason('..\\..', relRepo), '仓库根的祖先', 'relative double parent stays a fixture repo ancestor');
  eq(reason('..\\LanShelf\\src', relRepo), '仓库子树', 'relative path returning into fixture repo blocked');
  eq(reason('..\\LanShelf-other', relRepo), '', 'relative external sibling allowed');
} finally {
  process.chdir(cwd0);
  try { fs.rmSync(relTmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  catch (e) { console.log('  WARN cleanup relative fixture failed: ' + e.message); }
}
ok(!fs.existsSync(relTmp), 'relative-path fixture removed after cwd restored');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-packageguard-'));
eq(reason(path.join(tmpRoot, 'release-out'), ROOT), '', 'external temp output allowed');
eq(reason(path.join(tmpRoot, 'nested', 'deeper'), ROOT), '', 'external nested temp output allowed');
eq(reason(path.join(path.dirname(ROOT), 'LanShelf-out'), ROOT), '', 'repo sibling sharing name prefix allowed');

try {
  console.log('== 4. buildPackage rejects before rmSync (temp fixture) ==');
  const fx = path.join(tmpRoot, 'fixture-repo');
  fs.mkdirSync(path.join(fx, 'src', 'nested'), { recursive: true });
  fs.mkdirSync(path.join(fx, 'dist', 'LanShelf-9.9.9'), { recursive: true });
  fs.writeFileSync(path.join(fx, 'package.json'), JSON.stringify({ name: 'guard-fixture', version: '9.9.9' }) + '\n');
  fs.writeFileSync(path.join(fx, 'server.js'), "const APP_VERSION = '9.9.9';\n");
  fs.writeFileSync(path.join(fx, 'src', 'keep.txt'), 'sentinel-src');
  fs.writeFileSync(path.join(fx, 'src', 'nested', 'keep2.txt'), 'sentinel-src2');
  fs.writeFileSync(path.join(fx, 'keep-root.txt'), 'sentinel-root');
  fs.writeFileSync(path.join(fx, 'dist', 'LanShelf-9.9.9', 'keep-dist.txt'), 'sentinel-dist');
  fs.writeFileSync(path.join(tmpRoot, 'keep-parent.txt'), 'sentinel-parent');

  function expectReject(label, outDir, wantReason, sentinelPath) {
    const before = readText(sentinelPath);
    const { err } = tryBuild(fx, outDir);
    const message = err ? String(err.message) : '';
    ok(!!err && err.isPackageError === true && message.includes('拒绝把输出目录设为') && message.includes(wantReason),
      label, err ? message : 'buildPackage returned normally');
    ok(before !== null && readText(sentinelPath) === before,
      label + ': sentinel intact before rmSync', 'missing or changed sentinel: ' + sentinelPath);
  }
  expectReject('out is fixture/src', path.join(fx, 'src'), '仓库子树', path.join(fx, 'src', 'keep.txt'));
  expectReject('out is fixture/src/nested', path.join(fx, 'src', 'nested'), '仓库子树', path.join(fx, 'src', 'nested', 'keep2.txt'));
  expectReject('out is fixture root', fx, '仓库根', path.join(fx, 'keep-root.txt'));
  expectReject('out is explicit fixture dist dir', path.join(fx, 'dist', 'LanShelf-9.9.9'), '仓库子树', path.join(fx, 'dist', 'LanShelf-9.9.9', 'keep-dist.txt'));
  expectReject('out is fixture parent (repo ancestor)', tmpRoot, '仓库根的祖先', path.join(tmpRoot, 'keep-parent.txt'));

  console.log('== 5. CLI rejects --out inside temp fixture ==');
  const cli = spawnSync(process.execPath, [PKG_SCRIPT, '--root', fx, '--out', path.join(fx, 'src')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  const cliText = (cli.stdout || '') + (cli.stderr || '');
  ok(cli.status !== 0 && cliText.includes('PACKAGE_FAIL') && cliText.includes('仓库子树'),
    'CLI --out fixture/src exits non-zero with guard reason', 'exit=' + cli.status + ' txt=' + cliText.trim().slice(0, 200));
  ok(readText(path.join(fx, 'src', 'keep.txt')) === 'sentinel-src', 'CLI rejection leaves fixture src sentinel intact');
  const cliEq = spawnSync(process.execPath, [PKG_SCRIPT, '--root', fx, '--out=' + path.join(fx, 'src', 'nested')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  const cliEqText = (cliEq.stdout || '') + (cliEq.stderr || '');
  ok(cliEq.status !== 0 && cliEqText.includes('PACKAGE_FAIL') && cliEqText.includes('仓库子树'),
    'CLI --out=fixture/src/nested exits non-zero with guard reason', 'exit=' + cliEq.status + ' txt=' + cliEqText.trim().slice(0, 200));
  ok(readText(path.join(fx, 'src', 'nested', 'keep2.txt')) === 'sentinel-src2', 'CLI rejection leaves fixture nested src sentinel intact');

  console.log('== 6. normal packaging still works outside repo and at default dist ==');
  const fullFx = path.join(tmpRoot, 'full-repo');
  for (const rel of RELEASE_FILES) {
    const dst = path.join(fullFx, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), dst);
  }
  const version = JSON.parse(readText(path.join(fullFx, 'package.json'))).version;
  const extOut = path.join(tmpRoot, 'external-release-out');
  const ext = tryBuild(fullFx, extOut);
  ok(!ext.err, 'external temp output builds without error', ext.err ? ext.err.message : '');
  if (!ext.err) {
    ok(ext.result && ext.result.outDir === path.resolve(extOut), 'buildPackage returns external outDir');
    ok(ext.result && ext.result.manifest && ext.result.manifest.files.length === RELEASE_FILES.length, 'manifest covers whitelist');
    ok(fs.existsSync(path.join(extOut, 'server.js')) && fs.existsSync(path.join(extOut, 'package.json')), 'external output contains packaged files');
  }
  const def = tryBuild(fullFx, '');
  ok(!def.err, 'default output inside fixture dist builds without error', def.err ? def.err.message : '');
  if (!def.err) {
    const expectDefault = path.join(fullFx, 'dist', 'LanShelf-' + version);
    ok(def.result && path.resolve(def.result.outDir) === path.resolve(expectDefault),
      'default output is fixture dist/LanShelf-version', def.result ? def.result.outDir : '');
    ok(fs.existsSync(path.join(expectDefault, 'server.js')), 'default dist output contains packaged files');
  }
} finally {
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  catch (e) { console.log('  WARN cleanup tmp failed: ' + e.message); }
}

console.log('\npackageguard: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
