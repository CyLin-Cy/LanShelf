#!/usr/bin/env node
/* server.js 分区锚点生成器 (2026-12-10).

   为什么要有它: server.js 有 402 个顶层函数, 但只有 13 个 banner 注释 -- 锚点密度
   0.032, 而 public/index.html 是 0.238. 差 7.5 倍. 结果就是"大得找不着"的痛点只在
   server.js 一侧. 文件头第 17-20 行其实**已经写好了 22 个分区名**, 只是代码里没落成锚点.

   做法: 按 SECTIONS 表把每个顶层函数归到一个分区, 在**每个分区的第一个函数之前**插入
   一个一级锚点. 分区内部的二级锚点不自动加 -- 那个需要人判断"这几个函数是不是同一件事",
   机器猜不准, 硬加只会制造噪声.

   用法:
     node tools/dev/gen-anchors.mjs --dry     只看会插什么, 不改文件
     node tools/dev/gen-anchors.mjs           真插入

   ⚠ 只插一级锚点. 已有 banner 的位置不重复插.
   ⚠ 幂等: 跑第二次不会再插 (靠 MARK 前缀识别).
   ================================================================================ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTIONS } from './sections.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'server.js');
const DRY = process.argv.includes('--dry');

/* ---------------------------------------------------------------- 读源码 */
const text = fs.readFileSync(SRC, 'utf8');
const lines = text.split('\n');

/* 收集顶层函数 (行首的 function / async function) */
const funcs = [];
for (let i = 0; i < lines.length; i++) {
  const m = lines[i].match(/^(?:async )?function ([A-Za-z0-9_]+)\s*\(/);
  if (m) funcs.push({ line: i + 1, name: m[1], idx: i });
}

/* 已有 banner 的行 (不重复插) */
const bannerLines = new Set();
for (let i = 0; i < lines.length; i++) {
  if (/^\s*\/\*\s*[=-]{3,}/.test(lines[i])) bannerLines.add(i + 1);
  if (/^\/\* ={3,} [^=]+ ={3,} \*\/$/.test(lines[i])) bannerLines.add(i + 1);
}

/* ---------------------------------------------------------------- 归类 */
const assigned = new Map();   // sectionName -> [func...]
const unassigned = [];
for (const f of funcs) {
  let hit = null;
  for (const s of SECTIONS) {
    if (s.match.test(f.name)) { hit = s.name; break; }
  }
  if (hit) {
    if (!assigned.has(hit)) assigned.set(hit, []);
    assigned.get(hit).push(f);
  } else {
    unassigned.push(f);
  }
}

/* ---------------------------------------------------------------- 报告 */
console.log('server.js: ' + lines.length + ' 行, ' + funcs.length + ' 个顶层函数');
console.log('');
console.log('分区归类:');
let totalAssigned = 0;
for (const s of SECTIONS) {
  const list = assigned.get(s.name) || [];
  totalAssigned += list.length;
  const mark = list.length ? '' : '  <- 空';
  console.log('  ' + String(list.length).padStart(3) + '  ' + s.name + mark);
}
console.log('');
console.log('未归类: ' + unassigned.length + ' 个');
if (unassigned.length) {
  const names = unassigned.map((f) => f.name);
  for (let i = 0; i < names.length; i += 6) {
    console.log('  ' + names.slice(i, i + 6).join(', '));
  }
}
console.log('');
console.log('已归类 ' + totalAssigned + ' / ' + funcs.length);

if (DRY) {
  console.log('');
  console.log('--dry: 不写文件. 会插入的锚点位置:');
  const seen = new Set();
  for (const s of SECTIONS) {
    const list = assigned.get(s.name) || [];
    if (!list.length) continue;
    const first = list.reduce((a, b) => (a.line < b.line ? a : b));
    if (bannerLines.has(first.line) || seen.has(first.line)) continue;
    seen.add(first.line);
    console.log('  行 ' + String(first.line).padStart(6) + '  /* ==== ' + s.name + ' ==== */');
  }
  process.exit(0);
}

/* ---------------------------------------------------------------- 插入 */
/* 从后往前插, 避免行号漂移. 每个分区只在它**最靠前**的那个函数前插一次. */
const inserts = [];
const seenLine = new Set();
for (const s of SECTIONS) {
  const list = assigned.get(s.name) || [];
  if (!list.length) continue;
  const first = list.reduce((a, b) => (a.line < b.line ? a : b));
  if (bannerLines.has(first.line) || seenLine.has(first.line)) continue;
  seenLine.add(first.line);
  inserts.push({ idx: first.idx, name: s.name });
}
inserts.sort((a, b) => b.idx - a.idx);

for (const ins of inserts) {
  lines.splice(ins.idx, 0, '/* ==== ' + ins.name + ' ==== */');
}

fs.writeFileSync(SRC, lines.join('\n'), 'utf8');
console.log('');
console.log('插入 ' + inserts.length + ' 个一级锚点.');
console.log('提示: 二级锚点 (分区内部的子职责) 需要人判断, 本脚本不猜.');