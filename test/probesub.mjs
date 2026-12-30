#!/usr/bin/env node
/* T-20261230-16 (M-10): probeSubInfo 在没有 ffprobe 时不缓存 quick 结论.
   从 server.js 源码切片加载真实 probeSubInfo, 注入桩验证:
   1) 无 ffprobe: 返回 box 解析的 quick, 不写入 subInfoCache;
   2) 之后 ffprobe 可用: 再次调用会真的跑 ffprobe 并得到带 language/title 的结果, 并缓存;
   3) 缓存命中后不再重复调用 runChild.
   用法: node test/probesub.mjs */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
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

let fpValue = '';
let runCount = 0;
const logs = [];
const subInfoCache = new Map();
const sandbox = {
  path, JSON, String, Array, Number, Promise, Date,
  mediaTracks: () => ({ subCount: 2, subs: ['s_text/utf8', 'hdmv_pgs_subtitle'] }),
  subInfoKey: (abs, st) => `${abs}|${st.size}|${Math.round(st.mtimeMs)}`,
  subInfoCache,
  ffprobePath: () => fpValue,
  ffmpegPath: () => 'ffmpeg',
  runChild: async () => {
    runCount++;
    return JSON.stringify({ streams: [
      { index: 2, codec_name: 'subrip', tags: { language: 'chi', title: '简体中文' } },
      { index: 3, codec_name: 'hdmv_pgs_subtitle', tags: { language: 'eng', title: 'English SDH' } },
    ] });
  },
  log: (...a) => logs.push(a.map(String).join(' ')),
  BITMAP_SUBS: new Set(['hdmv_pgs_subtitle', 'dvd_subtitle']),
  langTag: (l) => { const s = String(l || 'und').toLowerCase(); return s === 'chi' || s === 'zho' ? 'zh' : (s === 'eng' ? 'en' : (s || 'und')); },
  evictOldest: (m, n) => { while (m.size > n) m.delete(m.keys().next().value); },
};
sandbox.globalThis = sandbox;
const mod = vm.runInNewContext(sliceFn(SRC, 'probeSubInfo') + '\n;({ probeSubInfo })', sandbox, { filename: 'server-probeSubInfo.js' });

const abs = 'C:\\media\\movie.mkv';
const st = { size: 1000, mtimeMs: 1700000000000 };

console.log('== 1. 无 ffprobe: quick 不缓存 ==');
{
  const r1 = await mod.probeSubInfo(abs, st);
  ok(r1.subCount === 2 && r1.subs.length === 2 && r1.subs[0].codec === 's_text/utf8' && r1.subs[1].image === true && r1.subs[0].lang === 'und', '无 ffprobe: 返回 box quick (codec/image/und)', JSON.stringify(r1.subs));
  ok(subInfoCache.size === 0 && runCount === 0, '无 ffprobe: 未写入 subInfoCache 且未调用 runChild', JSON.stringify({ cache: subInfoCache.size, run: runCount }));
  const r1b = await mod.probeSubInfo(abs, st);
  ok(r1b.subCount === 2 && subInfoCache.size === 0 && runCount === 0, '再次调用仍不缓存 (不会用旧 quick 堵住后续探测)');
}

console.log('\n== 2. ffprobe 可用: 真正探测并缓存 language/title ==');
{
  fpValue = 'ffprobe.exe';
  const r2 = await mod.probeSubInfo(abs, st);
  ok(runCount === 1 && r2.subCount === 2 && r2.subs[0].lang === 'zh' && r2.subs[0].title === '简体中文' && r2.subs[1].image === true && r2.subs[1].lang === 'en', 'ffprobe 可用: 返回带 language/title 的明细', JSON.stringify(r2.subs));
  ok(subInfoCache.size === 1, 'ffprobe 结果写入 subInfoCache');
  const r3 = await mod.probeSubInfo(abs, st);
  ok(r3 === r2 && runCount === 1 && subInfoCache.size === 1, '再次调用命中缓存 (runChild 仍 1 次, 同对象)');
}

console.log('\n== 3. quick.subCount=0 仍快退 ==');
{
  const orig = sandbox.mediaTracks;
  sandbox.mediaTracks = () => ({ subCount: 0, subs: [] });
  runCount = 0;
  const r4 = await mod.probeSubInfo('C:\\media\\nosub.mkv', st);
  ok(r4.subCount === 0 && r4.subs.length === 0 && runCount === 0 && subInfoCache.size === 1, '无字幕轨: 直接返回 quick, 不跑 ffprobe 不新增缓存');
  sandbox.mediaTracks = orig;
}

console.log('\nprobesub: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
