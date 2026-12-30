#!/usr/bin/env node
/* T-20261230-13 (D-07): Everything 命中必须经过真实路径边界校验.
   被测对象: server.js 的 searchViaEverything 原文 (源码切片 + vm).
   注入桩: evAsk 返回构造的命中列表; resolvePathAsync 用真实临时目录 + realpath
   模拟 resolvePath 的越界/受限判定 (与 pathperm.mjs 的真实路径边界语义一致).
   覆盖: 根内 junction 指向受限子树 (丢弃), junction 指向根外 (丢弃),
   junction 别名指向可见目录 (返回规范 rel), 正常命中保留/排序/limit/字段不变,
   每个候选都调用了 resolvePathAsync; 不依赖真实 Everything 服务. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

function sliceFn(src, name) {
  const sigs = ['\nasync function ' + name + '(', '\nfunction ' + name + '('];
  let start = -1;
  for (const s of sigs) { const i = src.indexOf(s); if (i >= 0) { start = i + 1; break; } }
  if (start < 0) throw new Error('server.js 找不到函数 ' + name);
  const open = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('函数括号不配对 ' + name);
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-evboundary-'));
const MEDIA = path.join(tmpRoot, 'media');
const SECRET = path.join(tmpRoot, 'secret');
const OUTSIDE = path.join(tmpRoot, 'outside');
const dir1 = path.join(MEDIA, 'dir1');
for (const d of [MEDIA, SECRET, OUTSIDE, dir1]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(MEDIA, 'ok.txt'), 'ok');
fs.writeFileSync(path.join(MEDIA, 'z.jpg'), 'img');
fs.writeFileSync(path.join(MEDIA, 'clip.mp4'), 'vid');
fs.writeFileSync(path.join(dir1, 'inner.txt'), 'inner');
fs.writeFileSync(path.join(SECRET, 'secret.txt'), 'SECRET-DATA');
fs.writeFileSync(path.join(OUTSIDE, 'outside.txt'), 'OUTSIDE-DATA');
const linkType = process.platform === 'win32' ? 'junction' : 'dir';
fs.symlinkSync(SECRET, path.join(MEDIA, 'leak'), linkType);
fs.symlinkSync(OUTSIDE, path.join(MEDIA, 'out'), linkType);
fs.symlinkSync(dir1, path.join(MEDIA, 'alias'), linkType);

const under = (abs, base) => {
  const a = (process.platform === 'win32' ? abs : abs).toLowerCase();
  const b = (process.platform === 'win32' ? base : base).toLowerCase();
  return a === b || a.startsWith(b.endsWith(path.sep) ? b : b + path.sep);
};
const realMedia = fs.realpathSync(MEDIA);
const realSecret = fs.realpathSync(SECRET);

const calls = [];
let fixture = [];
let askReq = null;
const logs = [];
const fspStub = { stat: async (p) => fs.promises.stat(p) };

/* resolvePathAsync 桩: 与服务器语义一致 -- 逻辑 rel 先过粗筛, 再 realpath 防越界,
   受限真实目标返回 null (canAccessReal 失败); 不存在返回字面路径交给调用方 stat. */
async function resolvePathStub(rel, user) {
  calls.push([rel, user]);
  const seg = String(rel).split('/');
  if (seg[0] !== 'MEDIA') return null;
  const abs = path.join(MEDIA, ...seg.slice(1));
  let real;
  try { real = await fs.promises.realpath(abs); } catch (_) { return abs; }
  if (!under(real, realMedia)) return null;
  if (under(real, realSecret)) return null;
  return real;
}

const sandbox = {
  path, fsp: fspStub, JSON, Math, Date, String, Promise,
  rootsFor: () => [{ name: 'MEDIA', path: MEDIA }],
  evAsk: async (req) => { askReq = req; return JSON.stringify({ ok: true, ms: 7, db: true, version: '1.5', entries: fixture }); },
  searchCfgEffective: () => ({ evCooldownMs: 0 }),
  searchEngineMode: () => 'auto',
  log: (...a) => logs.push(a.map(String).join(' ')),
  evNoteFail: () => {},
  evNoteOk: () => {},
  evDownUntil: 0,
  EV_CANDIDATE_FACTOR: 4,
  rootFor: (abs) => (under(abs, MEDIA) ? { name: 'MEDIA', path: MEDIA } : null),
  canAccess: () => true,
  toRel: (abs) => {
    const rel = path.relative(MEDIA, abs).split(path.sep).join('/');
    return rel ? 'MEDIA/' + rel : 'MEDIA';
  },
  kindOf: (name) => (/\.(jpg|jpeg|png)$/i.test(name) ? 'image' : (/\.mp4$/i.test(name) ? 'video' : 'file')),
  resolvePathAsync: resolvePathStub,
};
sandbox.globalThis = sandbox;
const fnCode = sliceFn(SRC, 'searchViaEverything') + '\n;({ searchViaEverything })';
const mod = vm.runInNewContext(fnCode, sandbox, { filename: 'server-searchViaEverything.js' });

const P = (...s) => path.join(MEDIA, ...s);
const makeEntries = () => ([
  { p: P('z.jpg') },
  { p: P('ok.txt') },
  { p: P('clip.mp4') },
  { p: P('leak', 'secret.txt') },
  { p: P('out', 'outside.txt') },
  { p: P('alias', 'inner.txt') },
  { p: P('missing.txt') },
  { p: path.join(OUTSIDE, 'outside.txt') },
]);

console.log('== 1. file search: 边界校验 + 排序 + 字段 ==');
{
  fixture = makeEntries(); calls.length = 0;
  const res = await mod.searchViaEverything('', undefined, 50, 'file', 'bob');
  const names = res.entries.map((e) => e.name);
  ok(askReq && askReq.max === Math.min(5000, Math.max(100, 50 * 4)) && askReq.type === 'file', 'evAsk 收到 file 查询与候选数', JSON.stringify(askReq));
  ok(res.scanned === 7 && res.ms === 7, 'scanned 为通过粗筛的候选行数 7 (根外路径在 rootFor 处已过滤), ms 透传', JSON.stringify({ scanned: res.scanned, ms: res.ms }));
  ok(names.join(',') === 'z.jpg,clip.mp4,ok.txt,inner.txt', '正常命中按 rank 排序保留 (image, video, file...)', names.join(','));
  ok(!names.includes('secret.txt') && !names.includes('outside.txt'), '受限 junction 与根外命中被丢弃');
  const blob = JSON.stringify(res);
  ok(!blob.includes('SECRET-DATA') && !blob.includes('OUTSIDE-DATA') && !blob.includes('leak') && !blob.includes('outside'), '响应不含受限/越界路径信息', blob.slice(0, 300));
  const inner = res.entries.find((e) => e.name === 'inner.txt');
  ok(inner && inner.rel === 'MEDIA/dir1/inner.txt', 'alias junction 命中返回解析后的规范 rel', inner && inner.rel);
  ok(inner && inner.absPath === undefined && 'absPath' in inner, '远程用户 absPath 为 undefined 且字段保留');
  ok(res.entries.every((e) => e.dir === false && typeof e.ext === 'string' && typeof e.size === 'number' && typeof e.mtime === 'number'), '文件条目字段形状不变');
  const called = new Set(calls.map((c) => c[0]));
  ok(called.has('MEDIA/ok.txt') && called.has('MEDIA/leak/secret.txt') && called.has('MEDIA/out/outside.txt') && called.has('MEDIA/alias/inner.txt') && called.has('MEDIA/missing.txt'),
    '每个候选 (含受限/越界/别名/缺失) 都经过 resolvePathAsync', [...called].join(','));
  ok(calls.every((c) => c[1] === 'bob'), 'resolvePathAsync 传入当前内容用户');
}

console.log('\n== 2. limit 与 kind 过滤 ==');
{
  fixture = makeEntries(); calls.length = 0;
  const r1 = await mod.searchViaEverything('', undefined, 1, 'file', 'bob');
  ok(r1.entries.length === 1 && r1.entries[0].name === 'z.jpg' && r1.scanned === 7, 'limit=1 返回 rank 最高的 1 条', JSON.stringify(r1.entries.map((e) => e.name)));
  fixture = makeEntries(); calls.length = 0;
  const r2 = await mod.searchViaEverything('', 'image', 50, 'file', 'bob');
  ok(r2.entries.length === 1 && r2.entries[0].name === 'z.jpg', 'kind=image 只保留图片', JSON.stringify(r2.entries.map((e) => e.name)));
  fixture = makeEntries(); calls.length = 0;
  const r3 = await mod.searchViaEverything('', 'video', 50, 'file', 'bob');
  ok(r3.entries.length === 1 && r3.entries[0].name === 'clip.mp4', 'kind=video 只保留视频', JSON.stringify(r3.entries.map((e) => e.name)));
}

console.log('\n== 3. dir search: 受限目录命中丢弃 ==');
{
  fixture = ([
    { p: P('dir1') },
    { p: P('leak') },
    { p: P('out') },
    { p: P('alias') },
  ]);
  calls.length = 0;
  const res = await mod.searchViaEverything('', undefined, 50, 'dir', null);
  const names = res.entries.map((e) => e.name);
  ok(names.includes('dir1'), '正常目录保留', names.join(','));
  ok(!names.includes('secret') && !names.includes('outside'), '受限/越界目录命中丢弃 (leak/out 为 junction, 未泄漏目标名)', names.join(','));
  ok(!res.entries.some((e) => e.rel === 'MEDIA/leak' || e.rel === 'MEDIA/out'), '受限/越界 junction 的 rel 未出现在结果中');
  ok(res.entries.some((e) => e.rel === 'MEDIA/dir1'), 'alias junction 目录解析为规范 rel MEDIA/dir1');
  ok(res.entries.every((e) => e.dir === true && e.kind === 'dir' && e.size === 0), '目录条目字段形状不变');
  ok(res.entries.some((e) => e.name === 'dir1' && e.rel === 'MEDIA/dir1' && e.absPath === P('dir1')), '本机 (user=null) 给出 absPath');
}

console.log('\n== 4. resolvePathAsync 抛错/返回 null 均安全丢弃 ==');
{
  const orig = sandbox.resolvePathAsync;
  sandbox.resolvePathAsync = async () => null;
  fixture = makeEntries();
  const r = await mod.searchViaEverything('', undefined, 50, 'file', 'bob');
  ok(r.entries.length === 0 && r.scanned === 7, '全部 null -> 无条目, scanned 仍为候选数');
  sandbox.resolvePathAsync = async () => { throw new Error('boom'); };
  const r2 = await mod.searchViaEverything('', undefined, 50, 'file', 'bob');
  ok(r2.entries.length === 0, 'resolvePathAsync 抛错被捕获并丢弃该命中');
  sandbox.resolvePathAsync = orig;
}

console.log('\n== 5. 无可见根 -> 不调用 evAsk ==');
{
  askReq = null;
  sandbox.rootsFor = () => [];
  const r = await mod.searchViaEverything('x', undefined, 10, 'file', 'bob');
  ok(r === null && askReq === null, '无根返回 null 且不查询 Everything');
}

try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (_) {}
console.log('\nevboundary: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
