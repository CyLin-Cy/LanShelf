/* BOM 体检 (2026-12-12)

   为什么需要这一支:
   2026-12-12 用户报"管理员与远程访问里那个'全部'标志坏了, 以前不是这样".
   查下来根因是 public/app.css 开头带 UTF-8 BOM (EF BB BF).

   BOM 进了 <style> 之后, 解析出的选择器变成 "\uFEFF :root" 而不是 ":root".
   那个选择器不匹配 <html>, 于是 :root 块里的 30 个变量**全部失效** --
   包括 --bg --fg --acc --danger-solid --shadow --scroll 等等.

   后果分两半:
     * 白天主题: html[data-theme="light"] 块没有 BOM, 照常生效, 所以页面
       看起来是对的. 只有那些"只在 :root 里定义过, 白天块没重定义"的变量
       (比如 --danger-solid) 变空 -> background:var(--danger-solid) 解析失败
       -> 透明底配白字 -> 那个红底胶囊变成白框.
     * 暗色主题: 没有任何兜底, 30 个变量全空, body 背景直接透明.
       实测 --bg 返回 "", body 背景 rgba(0,0,0,0).

   为什么之前一直没人发现: 宿主机 Chrome 默认 prefers-color-scheme: light,
   白天块兜住了大部分变量; 而 --danger-solid 是 2026-11-14 才收成变量的,
   在那之前"全部"档用的是写死的 background:#c0392b, 不受 :root 失效影响.

   所以这支检查两件事:
     1. 项目里扫描到的文本文件不得以 BOM 开头
     2. 必须带 BOM 的 PowerShell 脚本 (BOM_OK) 必须确实以 BOM 开头,
        缺失, 过短或读不到都判红

   2026-12-30 修正: 旧版把 BOM_OK 文件 continue 跳过, 缺 BOM 会假绿.
   现在 BOM_OK 是"必须带 BOM"的白名单, 其它扫描到的文件仍不得带 BOM.

   用法: node test/bomlint.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/bomlint.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
/* dist 是 .gitignore 忽略的发布打包输出 (由 tools/dev/package.mjs 生成, 可随时重建);
   其中的 tray*.ps1 是带 BOM 的源码副本, 不属于仓库源文件, 不参与 BOM 体检.
   源码根的 tray.ps1 / tray-supervisor.ps1 与 tools/ 的两个脚本仍由下方 BOM_OK 强制核对. */
const SKIP_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'backup', 'logs', 'config', 'cache', 'test-manual',
  'debug-output', 'artifacts', 'tools',
]);
const EXTS = new Set(['.js', '.mjs', '.cjs', '.css', '.html', '.json', '.md', '.txt', '.ps1', '.vbs', '.bat']);

/* 必须带 UTF-8 BOM 的文件 (仓库相对路径, 不按文件名匹配).
   Windows PowerShell 5.1 在没有 BOM 时按系统 ANSI 代码页读 .ps1,
   中文注释与字符串会变乱码(甚至语法错). 这些 .ps1 缺 BOM 即判红;
   其它扫描到的文件仍按原规则不得以 BOM 开头.
   tools/ 在 SKIP_DIRS 中, 不进通用扫描, 但 BOM_OK 中的文件在 walk 后统一核对,
   所以 tools/thumb.ps1 与 tools/everything/ev-helper.ps1 不会被漏检.
   这是刻意的. 若将来整体迁到 PowerShell 7(默认 UTF-8)才可去掉. */
const BOM_OK = new Set([
  'tray.ps1',
  'tray-supervisor.ps1',
  'tools/thumb.ps1',
  'tools/everything/ev-helper.ps1',
]);

const BOM = [0xEF, 0xBB, 0xBF];

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const bad = [];
let scanned = 0;
/* 打不开的文件与读不进的目录. 它们**不参与判 BOM**, 但必须计数并报出来 --
   否则 walk() 一旦因为权限/占用/路径问题什么都没扫到, 输出仍是
   "[ok] bomlint 0 文件, 无 BOM", 看起来像"全项目干净".
   2026-12-12 查假绿时发现的: 这两处原本都是裸 catch 后静默 continue. */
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
    if (!EXTS.has(path.extname(ent.name).toLowerCase())) continue;
    const p = path.join(dir, ent.name);
    if (BOM_OK.has(rel(p))) continue;   // 正向断言统一在 walk 后做
    let fd;
    try { fd = fs.openSync(p, 'r'); } catch (e) {
      unreadable.push({ path: rel(p), why: 'open: ' + (e && e.code || 'ERR') });
      continue;
    }
    const buf = Buffer.alloc(3);
    let n = 0;
    try { n = fs.readSync(fd, buf, 0, 3, 0); } catch (e) {
      unreadable.push({ path: rel(p), why: 'read: ' + (e && e.code || 'ERR') });
    }
    try { fs.closeSync(fd); } catch { /* ignore */ }
    scanned++;
    if (n >= 3 && buf[0] === BOM[0] && buf[1] === BOM[1] && buf[2] === BOM[2]) {
      bad.push({ file: rel(p) });
    }
  }
}

walk(ROOT);

/* BOM_OK 中的文件必须真的以 EF BB BF 开头. 缺失, 过短或读不到都判红;
   这些文件可能位于 SKIP_DIRS (tools/), 所以不依赖 walk 是否走到. */
const headBytes = (buf, n) => n > 0
  ? Array.from(buf.subarray(0, n)).map((b) => b.toString(16).padStart(2, '0')).join(' ').toUpperCase()
  : '(empty)';
const requiredOk = [];
const requiredBad = [];
for (const rp of BOM_OK) {
  const p = path.join(ROOT, rp);
  let fd;
  try { fd = fs.openSync(p, 'r'); } catch (e) {
    requiredBad.push({ file: rp, why: 'open: ' + (e && e.code || 'ERR') });
    continue;
  }
  const buf = Buffer.alloc(3);
  let n = 0;
  let readErr = '';
  try { n = fs.readSync(fd, buf, 0, 3, 0); } catch (e) { readErr = e && e.code || 'ERR'; }
  try { fs.closeSync(fd); } catch { /* ignore */ }
  if (readErr) {
    requiredBad.push({ file: rp, why: 'read: ' + readErr });
    continue;
  }
  if (n >= 3 && buf[0] === BOM[0] && buf[1] === BOM[1] && buf[2] === BOM[2]) {
    requiredOk.push(rp);
  } else {
    requiredBad.push({ file: rp, why: '缺 UTF-8 BOM, 首 3 字节: ' + headBytes(buf, n) });
  }
}

/* 防假绿: 一个文件都没扫到 = 走错了根目录, 必须判红而不是报"无 BOM".
   实测 2026-12-12 的规模是 226 个文件; 门槛取 50, 只用来挡住"完全没扫到". */
if (scanned < 50) {
  console.log('[XX] bomlint  只扫到 ' + scanned + ' 个文件, 明显不正常 (期望 >= 50)');
  console.log('     根目录: ' + ROOT);
  if (unreadable.length) {
    console.log('     打不开的:');
    unreadable.slice(0, 10).forEach((u) => console.log('       ' + u.path + '  (' + u.why + ')'));
  }
  process.exit(1);
}

if (unreadable.length) {
  console.log('[WARN] bomlint  ' + unreadable.length + ' 个路径读不进去, 未参与体检:');
  unreadable.slice(0, 10).forEach((u) => console.log('       ' + u.path + '  (' + u.why + ')'));
}

if (requiredBad.length) {
  console.log('[XX] bomlint  ' + requiredBad.length + ' 个必须带 UTF-8 BOM 的文件不符合要求:');
  for (const b of requiredBad) console.log('  ' + b.file + '  (' + b.why + ')');
  console.log('');
  console.log('这些 .ps1 在 Windows PowerShell 5.1 下无 BOM 会按系统 ANSI 代码页解析,');
  console.log('中文注释与字符串会变乱码. 修复: 在文件开头写入 EF BB BF, 正文与换行不变.');
}

if (bad.length) {
  console.log('[XX] bomlint  ' + bad.length + ' 个文件带 UTF-8 BOM:');
  for (const b of bad) console.log('  ' + b.file + '  (应去掉开头 EF BB BF)');
  console.log('');
  console.log('BOM 会让内联进 <style> 的第一条规则选择器带上不可见前缀,');
  console.log('CSS 里就是 ":root" 变成 "\\uFEFF :root" -> 整块变量失效.');
  console.log('清除方法: 读成字节, 去掉开头三个 EF BB BF, 再写回.');
  console.log('见本文件头部的注释(2026-12-12 那次 --danger-solid 变空白的教训).');
}

if (bad.length || requiredBad.length) {
  process.exitCode = 1;
} else {
  console.log('[ok] bomlint  ' + scanned + ' 文件, 无 BOM; 必须带 BOM 的 ' + requiredOk.length + '/' + BOM_OK.size + ' 个文件已带 BOM');
  process.exit(0);
}
