#!/usr/bin/env node
/* PROJECT-MAP.md 生成器 (2026-12-10).

   为什么要有它: server.js 402 个函数 / index.html 721 个函数, 光靠 grep 名字找人
   容易漏 -- 你知道"有个东西管缓存", 但不知道它叫什么. 这份索引反过来查: 按分区看,
   一眼扫到那个名字.

   硬规矩: **不输出行号**. commentlint 第 5 条规则专拦"行号锚点", 理由是代码一动就全错.
   本文件只给"分区 -> 函数名", 找的时候 grep 函数名, 不用 grep 行号.

   ---- 2026-12-10 修正: 归属来源从"锚点区间"改为"SECTIONS 表" ----
   第一版按"两个锚点之间"划区间来归属函数, 结果是错的: server.js 的物理顺序与逻辑分区
   不一致 -- writeFileAtomic 逻辑上属 utilities, 物理上排在 ffmpeg 家族之后;
   pbkdf2Async 逻辑上属"登录与用户", 物理上夹在"缩略图缓存"区间里.
   按区间划分会把它们算进错误的分区.

   现在改成: 归属看 SECTIONS 表 (函数名精确匹配, 402/402 已验), 锚点只当"路标"列出,
   不声称它是边界. 两者各做各的事.

   用法: node tools/dev/gen-map.mjs
   产物: PROJECT-MAP.md (仓库根)
   ================================================================================ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTIONS } from './sections.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/* ---------------------------------------------------------------- 1. server.js */
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const srvLines = srvSrc.split('\n');

/* 顶层函数 (行首的 function / async function) */
const srvFuncs = [];
for (let i = 0; i < srvLines.length; i++) {
  const m = srvLines[i].match(/^(?:async )?function ([A-Za-z0-9_]+)\s*\(/);
  if (m) srvFuncs.push({ line: i + 1, name: m[1] });
}

/* 按 SECTIONS 精确归类 */
const bySection = new Map();
const unassigned = [];
for (const f of srvFuncs) {
  let hit = null;
  for (const s of SECTIONS) {
    if (s.match.test(f.name)) { hit = s.name; break; }
  }
  if (hit) {
    if (!bySection.has(hit)) bySection.set(hit, []);
    bySection.get(hit).push(f.name);
  } else {
    unassigned.push(f.name);
  }
}

/* 锚点位置 (只当路标列出) */
const anchors = [];
for (let i = 0; i < srvLines.length; i++) {
  const m = srvLines[i].match(/^\/\* ==== (.+?) ==== \*\/$/);
  if (m) anchors.push({ line: i + 1, name: m[1] });
}

/* ---------------------------------------------------------------- 2. index.html */
const htmlSrc = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const htmlLines = htmlSrc.split('\n');

/* index.html 的锚点都是多行块注释的第一行, 取分区名 (去掉装饰与日期尾巴).
   这里仍然按区间归属 -- 因为 index.html 的锚点是**逐段**写的, 每个锚点之后紧跟该段的
   函数, 物理顺序与逻辑分区基本一致 (与 server.js 不同). 若将来发现不一致, 照
   server.js 的做法改成显式表. */
const htmlSections = [];
let hcur = { name: '(文件头)', funcs: [] };
htmlSections.push(hcur);
for (let i = 0; i < htmlLines.length; i++) {
  const line = htmlLines[i];
  const am = line.match(/^\s*\/\*\s*[-=]{2,}\s*(.+?)\s*[-=]*\s*$/);
  if (am && !/^\s*\*\//.test(line)) {
    let name = am[1].replace(/\s*[-=]+\s*$/, '').trim();
    name = name.replace(/\s*\(20\d\d-\d\d-\d\d[^)]*\)\s*$/, '').trim();
    if (name && name.length < 60) {
      hcur = { name, funcs: [] };
      htmlSections.push(hcur);
      continue;
    }
  }
  const fm = line.match(/^\s*(?:async )?function ([A-Za-z0-9_]+)\s*\(/);
  if (fm) hcur.funcs.push(fm[1]);
}

/* ---------------------------------------------------------------- 3. 输出 */
const out = [];
const push = (s) => out.push(s);

push('# PROJECT-MAP');
push('');
push('本文件由 `tools/dev/gen-map.mjs` 生成, 不要手改. 分区表在 `tools/dev/sections.mjs`.');
push('');
push('**只给分区与函数名, 不给行号.** 代码一动行号就全错, 找的时候 grep 名字.');
push('');
push('定位方法: 从下面的分区表里找到候选函数名 -> `grep -n "function 名字" server.js`.');
push('');

/* ---- server.js ---- */
const assignedCount = srvFuncs.length - unassigned.length;
push('## server.js');
push('');
push('`server.js` 共 ' + srvLines.length + ' 行, ' + srvFuncs.length + ' 个顶层函数, '
  + SECTIONS.length + ' 个分区.');
push('');
push('归属来自 `tools/dev/sections.mjs` 的函数名精确匹配 ('
  + assignedCount + '/' + srvFuncs.length + ' 已归类).');
push('');
push('> 注意: 函数在文件里的**物理顺序与分区不一致** (例如 `writeFileAtomic` 属 utilities,');
push('> 但物理位置排在 ffmpeg 家族之后). 所以下表是"逻辑归属", 不是"物理边界".');
push('> 代码里那 34 个 `/* ==== 名字 ==== */` 锚点只是路标, 用来在文件里跳着找. ');
push('');
push('| 分区 | 函数数 | 函数 |');
push('| --- | --- | --- |');
for (const s of SECTIONS) {
  const list = bySection.get(s.name) || [];
  if (!list.length) {
    push('| ' + s.name + ' | 0 | (空) |');
    continue;
  }
  push('| ' + s.name + ' | ' + list.length + ' | ' + list.map((f) => '`' + f + '`').join(' ') + ' |');
}
if (unassigned.length) {
  push('| (未归类) | ' + unassigned.length + ' | ' + unassigned.map((f) => '`' + f + '`').join(' ') + ' |');
}
push('');

/* ---- 锚点路标 ---- */
push('### 代码里的锚点路标');
push('');
push('这 ' + anchors.length + ' 个锚点按文件顺序排列, 用来快速跳到某一段附近.');
push('它们**不划边界** -- 两个锚点之间的函数可能属于不同分区.');
push('');
for (const a of anchors) {
  push('- `/* ==== ' + a.name + ' ==== */`');
}
push('');

/* ---- index.html ---- */
const htmlTotal = htmlSections.reduce((a, s) => a + s.funcs.length, 0);
push('## public/index.html');
push('');
push('`public/index.html` 共 ' + htmlLines.length + ' 行, ' + htmlTotal + ' 个函数, '
  + htmlSections.length + ' 个分区 (含文件头).');
push('');
push('这里的归属按锚点区间算 -- index.html 的锚点是逐段写的, 物理顺序与逻辑分区基本一致.');
push('');
push('| 分区 | 函数数 | 函数 |');
push('| --- | --- | --- |');
for (const s of htmlSections) {
  if (!s.funcs.length) continue;
  push('| ' + s.name + ' | ' + s.funcs.length + ' | ' + s.funcs.map((f) => '`' + f + '`').join(' ') + ' |');
}
push('');

/* ---- 路由 ---- */
push('## 路由表 (server.js 的 /api 与静态入口)');
push('');
push('从 handle() 里的 p 相等判断分支提取.');
push('');
const routes = [...srvSrc.matchAll(/p === '(\/[a-z0-9\/_-]*)'/g)].map((m) => m[1]);
const uniqRoutes = [...new Set(routes)];
push('共 ' + uniqRoutes.length + ' 条:');
push('');
for (let i = 0; i < uniqRoutes.length; i += 4) {
  push('`' + uniqRoutes.slice(i, i + 4).join('` `') + '`');
}
push('');

fs.writeFileSync(path.join(ROOT, 'PROJECT-MAP.md'), out.join('\n'), 'utf8');
console.log('PROJECT-MAP.md 已生成');
console.log('  server.js:   ' + SECTIONS.length + ' 分区, ' + assignedCount + '/' + srvFuncs.length + ' 已归类, '
  + anchors.length + ' 个锚点路标');
console.log('  index.html:  ' + htmlSections.length + ' 分区, ' + htmlTotal + ' 函数');
console.log('  路由:        ' + uniqRoutes.length + ' 条');
if (unassigned.length) {
  console.log('  ⚠ 未归类: ' + unassigned.join(', '));
}
