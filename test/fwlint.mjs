/* ============================== 全角符号体检 (fwlint) ==============================
   跑法:  node test/fwlint.mjs         (退出码 0 = 全项目零全角, 1 = 还有残留)

   为什么要它: 2026-11-02 用户定案 -- 全项目禁止全角符号. 理由是实际踩过的坑:
     1) 全角括号 / 逗号写进代码, 肉眼几乎看不出, 运行时报的却是语法错, 定位靠猜;
     2) 注释里混用中英标点, 搜索和替换时分成两派(搜全角顿号搜不到半角逗号), 改一半漏一半;
     3) 界面文案与测试夹具各写一份标点, 谁改了另一边就红, 但红的原因是标点不是行为.
   commentlint 只扫注释(它自己声明"只扫注释, 不扫字符串"), 所以界面文案, 测试夹具,
   文档这些地方的全角符号一直没人管. 这支补上: **扫全文件, 不分上下文**.

   和 commentlint 的分工:
     - commentlint: 注释里的八类问题(全角标点 / 本机路径 / 片名 / 已删菜单 / 行号锚点 /
       空头引用 / 路径不存在 / 标识符不存在), 有基线, 允许存量挂在基线内;
     - fwlint: 只看全角, 但**零容忍**, 没有基线. 两者重叠的那部分(注释里的全角标点)
       任何一支红都算违规.

   ⚠ 不在扫描范围内(有意放过, 别当成漏网):
     - 运行时数据: folders.json / users.json / covers.json ... 这是用户自己起的名字,
       程序不该替人改; 扫它们等于要求用户改名.
     - logs/ backup/ Temp/: 运行产物与备份.
     - `.workbuddy/`: 本地样板, 不进发布包.
     - `.trae/`: 本地 IDE / agent 工具缓存 (attachments), 不进发布包.
     - 汉字本身, 以及 U+00B7(间隔号): 后者不是全角字符(East Asian Width = Ambiguous),
       在界面文案里是有意的分隔符. 注释内部按 commentlint 的规矩也不许用它, 但那是
       commentlint 的口径, 这里不重复判.

   ⚠ 本文件自己也要过这一关: 映射表**不许**写字面全角, 一律用 \\uXXXX 转义.
     写一个在源码里看得见的全角逗号最省事, 但那等于规则管不到自己.
   ================================================================================ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* 要扫的扩展名. 二进制(图片 / mp4)与无扩展名文件天然不含全角, 不必开文件. */
const EXTS = new Set(['.js', '.mjs', '.html', '.css', '.ps1', '.vbs', '.md', '.json', '.txt',
  '.yml', '.yaml', '.ini', '.bat', '.cmd']);

/* 目录级跳过. config/ 是运行时配置 (用户的真实数据), 与 SKIP_FILES 同一类理由. */
const SKIP_DIRS = new Set(['node_modules', '.git', 'backup', 'logs', 'Temp', '.workbuddy', '.trae', 'test-manual', 'config']);

/* 文件级跳过: 运行时数据(用户的真实配置), 扫了也没法改.
   2026-12-11 起配置收在 config/ 子目录, 目录级一并跳过 (见 SKIP_DIRS). */
const SKIP_FILES = new Set(['admin.json', 'folders.json', 'users.json', 'covers.json',
  'thumbs.json', 'search.json', 'browse.json', 'theme.json', 'package-lock.json']);

/* 全角 -> 半角. 报告里用来提示"该换成什么".
   覆盖三类: 全角 ASCII 区(U+FF01..U+FF5E) / 全角空格(U+3000) / 中文标点与全角变体. */
const MAP = new Map();
for (let i = 0; i < 94; i++) MAP.set(String.fromCharCode(0xFF01 + i), String.fromCharCode(0x21 + i));
[
  ['\u3000', ' '], ['\u3001', ','], ['\u3002', '.'], ['\u300C', '"'], ['\u300D', '"'],
  ['\u300E', '"'], ['\u300F', '"'], ['\u3010', '['], ['\u3011', ']'],
  ['\uFF0C', ','], ['\uFF1B', ';'], ['\uFF1A', ':'], ['\uFF01', '!'], ['\uFF1F', '?'],
  ['\uFF08', '('], ['\uFF09', ')'], ['\uFF3B', '['], ['\uFF3D', ']'],
  ['\u2026', '...'], ['\u2014', '-'], ['\u2013', '-'], ['\uFF5E', '~'],
  ['\u2018', "'"], ['\u2019', "'"], ['\u201C', '"'], ['\u201D', '"'],
].forEach(([a, b]) => MAP.set(a, b));

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

const bad = [];
let scanned = 0;
/* 读不进的文件与目录. 不参与判全角, 但必须计数报出来 --
   否则 walk() 一旦什么都没扫到, 输出仍是 "[ok] fwlint 0 文件, 零全角".
   与 bomlint 同一处假绿 (2026-12-12 一起查出来并一起补). */
const unreadable = [];

function walk(dir) {
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
    unreadable.push({ path: rel(dir), why: 'readdir: ' + (e && e.code || 'ERR') });
    return;
  }
  for (const ent of ents) {
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name)) walk(path.join(dir, ent.name));
      continue;
    }
    if (!ent.isFile()) continue;
    if (SKIP_FILES.has(ent.name)) continue;
    if (!EXTS.has(path.extname(ent.name).toLowerCase())) continue;
    const p = path.join(dir, ent.name);
    let text;
    try { text = fs.readFileSync(p, 'utf8'); } catch (e) {
      unreadable.push({ path: rel(p), why: 'read: ' + (e && e.code || 'ERR') });
      continue;
    }
    scanned++;
    let line = 1, col = 1;
    for (const ch of text) {
      if (MAP.has(ch)) bad.push({ file: rel(p), line, col, ch });
      if (ch === '\n') { line++; col = 1; } else col++;
    }
  }
}

walk(ROOT);

/* 防假绿: 一个文件都没扫到 = 走错了根目录, 必须判红.
   实测 2026-12-12 的规模是 234 个文件; 门槛取 50, 只用来挡住"完全没扫到". */
if (scanned < 50) {
  console.log('[XX] fwlint  只扫到 ' + scanned + ' 个文件, 明显不正常 (期望 >= 50)');
  console.log('     根目录: ' + ROOT);
  if (unreadable.length) {
    console.log('     读不进的:');
    unreadable.slice(0, 10).forEach((u) => console.log('       ' + u.path + '  (' + u.why + ')'));
  }
  process.exit(1);
}

if (unreadable.length) {
  console.log('[WARN] fwlint  ' + unreadable.length + ' 个路径读不进去, 未参与体检:');
  unreadable.slice(0, 10).forEach((u) => console.log('       ' + u.path + '  (' + u.why + ')'));
}

/* 按文件聚合, 一行一个文件, 便于直接改. */
const byFile = new Map();
for (const b of bad) {
  if (!byFile.has(b.file)) byFile.set(b.file, []);
  byFile.get(b.file).push(b);
}

if (bad.length === 0) {
  console.log('[ok] fwlint   ' + scanned + ' 文件, 零全角');
  process.exit(0);
}

console.log('[XX] fwlint   全角 ' + bad.length + ' 处, 分布在 ' + byFile.size + ' 个文件:');
for (const [file, list] of byFile) {
  const kinds = [...new Set(list.map((x) => 'U+' + x.ch.codePointAt(0).toString(16).toUpperCase()
    + '->' + MAP.get(x.ch)))].join('  ');
  console.log('  ' + file + '  ' + list.length + ' 处  ' + kinds);
  for (const x of list.slice(0, 6)) {
    console.log('      ' + x.line + ':' + x.col + '  U+' + x.ch.codePointAt(0).toString(16).toUpperCase()
      + ' -> ' + JSON.stringify(MAP.get(x.ch)));
  }
  if (list.length > 6) console.log('      ... 另有 ' + (list.length - 6) + ' 处');
}
console.log('\n规则: 全角一律换半角(见 test/fwlint.mjs 的 MAP). 运行时数据 / 日志 / 备份不在此列.');
process.exit(1);
