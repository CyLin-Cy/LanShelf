#!/usr/bin/env node
/* parts.json 对账 (partlint, 2026-12-15, 架构评测 3.1+3.2 的 B-1).

   规则 (B-1 阶段启用前两条, 第三条等方案 C 之后):
     1. public/index.html 主脚本里每个顶层函数都必须在 public/parts.json 里有归属
        标记且取值为 home / set / both 之一. 漏标或非法值 = 红.
     2. parts.json 里的每个名字都必须在当前 index.html 主脚本里存在对应顶层函数.
        幽灵条目 = 红.
     3. (方案 C 之后启用) 顶层 let 不许存在. 本阶段只报告数量, 不计失败.

   生成器是 tools/dev/parts.mjs; 本套件用同一个 analyze() 现算一遍再对账, 而不是只看
   JSON 长什么样. 这样 index.html 与 parts.json 哪一边漂了都能发现.

   用法: node test/partlint.mjs     退出码 0 = 通过, 1 = 有违规
   无外部前提, 不启动服务, 不改任何文件. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/partlint.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from '../tools/dev/parts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'public', 'index.html');
const PARTS = path.join(ROOT, 'public', 'parts.json');

const VALID = new Set(['home', 'set', 'both']);
let pass = 0, fail = 0;
const violations = [];
const bad = (msg) => { fail++; violations.push(msg); console.log('  XX  ' + msg); };
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); return true; }
  return false;
};

/* ---------- 读取与现算 ---------- */
let manifest = null;
try {
  manifest = JSON.parse(fs.readFileSync(PARTS, 'utf8'));
} catch (e) {
  console.log('  XX  读不到或解析不了 public/parts.json: ' + e.message);
  console.log('[XX] partlint  ' + 1 + ' 处违规 (parts.json 不可用)');
  process.exit(1);
}
const result = analyze(fs.readFileSync(HTML, 'utf8'));
const codeFns = result.fns.map((f) => f.name);
const codeNames = new Set(codeFns);
const mapFns = manifest && manifest.funcs && typeof manifest.funcs === 'object' ? manifest.funcs : null;
if (!mapFns) {
  console.log('  XX  public/parts.json 缺少 funcs 对象');
  console.log('[XX] partlint  ' + 1 + ' 处违规');
  process.exit(1);
}

/* ---------- 规则 1: 代码里的顶层函数都要有合法标记 ---------- */
console.log('\n规则 1: 顶层函数在 parts.json 里必须有合法标记 (漏标或非法值 = 红)');
const missing = [];
const invalid = [];
for (const n of codeFns) {
  if (!Object.prototype.hasOwnProperty.call(mapFns, n)) { missing.push(n); continue; }
  if (!VALID.has(mapFns[n])) invalid.push(n + '=' + JSON.stringify(mapFns[n]));
}
if (missing.length) {
  bad('漏标 ' + missing.length + ' 个: ' + missing.slice(0, 20).join(', ') + (missing.length > 20 ? ' ...' : ''));
} else ok(true, '全部 ' + codeFns.length + ' 个顶层函数都有标记');
if (invalid.length) bad('非法取值 ' + invalid.length + ' 个: ' + invalid.slice(0, 20).join(', '));
else ok(true, '全部标记取值都是 home / set / both');

/* ---------- 规则 2: parts.json 里的名字必须在代码里存在 ---------- */
console.log('\n规则 2: parts.json 里的名字在代码里必须存在 (幽灵条目 = 红)');
const ghosts = Object.keys(mapFns).filter((n) => !codeNames.has(n));
if (ghosts.length) bad('幽灵条目 ' + ghosts.length + ' 个: ' + ghosts.slice(0, 20).join(', ') + (ghosts.length > 20 ? ' ...' : ''));
else ok(true, 'parts.json 的 ' + Object.keys(mapFns).length + ' 个条目在 index.html 主脚本里都有顶层函数');

/* ---------- 计数与生成器一致性 (漂移提示, 不是硬规则) ---------- */
const counts = { home: 0, set: 0, both: 0 };
for (const n of codeFns) { const v = mapFns[n]; if (VALID.has(v)) counts[v]++; }
if (manifest.counts) {
  const same = ['home', 'set', 'both'].every((k) => manifest.counts[k] === counts[k]);
  if (!same) console.log('  [WARN] parts.json.counts=' + JSON.stringify(manifest.counts)
    + ' 与实际=' + JSON.stringify(counts) + ' 不一致; 运行 node tools/dev/parts.mjs 重新生成');
  else console.log('  [INFO] counts 一致: home ' + counts.home + ' / set ' + counts.set + ' / both ' + counts.both);
}

/* ---------- 规则 3 的现状观察 (B-1 阶段启用前两条, 此条只报告) ---------- */
console.log('\n规则 3 (方案 C 之后启用, 本阶段只报告)');
const topLets = [...result.script.matchAll(/^let\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
console.log('  [INFO] 顶层 let ' + topLets.length + ' 个; 方案 C 收敛之前不算违规');

/* ---------- 汇总 ---------- */
console.log('');
if (violations.length) {
  console.log('[XX] partlint  ' + violations.length + ' 处违规');
  process.exit(1);
}
console.log('[ok] partlint  ' + pass + ' 项通过, ' + violations.length + ' 处违规');
process.exit(0);
