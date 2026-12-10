#!/usr/bin/env node
/* 文档图片链接自检: 扫 *.md 里的 ![](x) / <img src="x">, 逐个确认文件真的在磁盘上.
   用途: 改完文档顺手跑一次, 免得出现"文档说有图, 点开是空的"(2026-11-07 真机测试须知
   就踩过一次: 图在 docs/ 子目录, 文档里却写成裸文件名).
   用法:
     node lib/check-doc-links.mjs                 # 默认扫 E:/LanShelf/test 下所有 .md
     node lib/check-doc-links.mjs <目录或文件>...  # 指定范围
     node lib/check-doc-links.mjs --all           # 连 http(s) 链接一起列出来(只列不判)
   退出码: 0 = 全部命中; 1 = 有缺失.
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含 lib 这类子目录.
   本文件是辅助模块 (手动跑的调试/探针工具), 被 --test 拉起会起 Chrome 或连 CDP,
   常驻不退出, 整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本文件需手动跑 (node test/lib/check-doc-links.mjs), 见 test/README.md');
  process.exit(0);
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(HERE, '..');            // test/
const args = process.argv.slice(2);
const showRemote = args.includes('--all');
const targets = args.filter((a) => !a.startsWith('--'));
if (!targets.length) targets.push(DEFAULT_ROOT);

/* ---------- 收集 md 文件 ---------- */
function walk(p, out) {
  let st;
  try { st = fs.statSync(p); } catch { return; }
  if (st.isFile()) { if (/\.md$/i.test(p)) out.push(p); return; }
  if (!st.isDirectory()) return;
  for (const name of fs.readdirSync(p)) {
    if (name === 'node_modules' || name === '.git') continue;
    walk(path.join(p, name), out);
  }
}
const mds = [];
for (const t of targets) walk(path.resolve(t), mds);
mds.sort();

/* ---------- 取图片尺寸(只认 PNG, 够用且不用依赖) ---------- */
function pngSize(buf) {
  if (buf.length < 24) return '';
  if (buf[0] !== 0x89 || buf.slice(1, 4).toString() !== 'PNG') return '';
  return buf.readUInt32BE(16) + 'x' + buf.readUInt32BE(20);
}

/* ---------- 扫一篇 md ---------- */
const RE_MD = /!\[[^\]]*\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
const RE_HTML = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;

/* 把代码块 / 行内代码遮掉再扫: 文档里贴 `![](...)` 这种"语法示例"时不该被当成真链接
   (本脚本自己的说明章节就贴了示例, 第一版没遮结果把自己判成 MISS).
   用等长空格替换,保留换行, 行号才不会漂. */
function maskCode(text) {
  let out = text.replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, ' '));
  out = out.replace(/~~~[\s\S]*?~~~/g, (m) => m.replace(/[^\n]/g, ' '));
  out = out.replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
  return out;
}

function scan(file) {
  const text = maskCode(fs.readFileSync(file, 'utf8'));
  const dir = path.dirname(file);
  const found = [];
  for (const [re] of [[RE_MD], [RE_HTML]]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const raw = m[1].trim();
      if (!raw) continue;
      const line = text.slice(0, m.index).split('\n').length;
      found.push({ raw, line });
    }
  }
  return found.map((it) => {
    const isRemote = /^(https?:)?\/\//i.test(it.raw) || /^data:/i.test(it.raw);
    if (isRemote) return { ...it, remote: true, ok: true };
    const clean = decodeURI(it.raw.replace(/^file:\/\//, '')).replace(/[?#].*$/, '');
    const abs = path.isAbsolute(clean) ? clean : path.resolve(dir, clean);
    let ok = false, size = 0, dim = '';
    try {
      const st = fs.statSync(abs);
      ok = st.isFile();
      if (ok) {
        size = st.size;
        dim = pngSize(fs.readFileSync(abs).subarray(0, 64));
      }
    } catch { ok = false; }
    return { ...it, abs, ok, size, dim };
  });
}

/* ---------- 跑 ---------- */
let files = 0, links = 0, broken = 0, remote = 0;
const problems = [];
for (const md of mds) {
  const items = scan(md);
  if (!items.length) continue;
  files++;
  const rel = path.relative(DEFAULT_ROOT, md).replace(/\\/g, '/');
  const bad = items.filter((i) => !i.ok);
  const rem = items.filter((i) => i.remote);
  remote += rem.length;
  links += items.length - rem.length;
  if (bad.length) {
    console.log('\n' + rel);
    for (const b of bad) {
      broken++;
      console.log('  MISS  line ' + b.line + '  ' + b.raw);
      console.log('        -> ' + b.abs);
      problems.push({ file: rel, line: b.line, raw: b.raw, abs: b.abs });
    }
  }
  if (showRemote && rem.length) {
    for (const r of rem) console.log('  (remote) ' + rel + ' line ' + r.line + '  ' + r.raw);
  }
}

console.log('\n==== 文档图片自检 ====');
console.log('扫描 md 文件(含图片的) = ' + files + ' / 共 ' + mds.length);
  console.log('本地图片引用 = ' + links + ', 缺失 = ' + broken
    + (showRemote ? ', 远程/内联 = ' + remote : ''));
console.log(broken ? 'RESULT: FAIL' : 'RESULT: ALL LINKS OK');
process.exit(broken ? 1 : 0);
