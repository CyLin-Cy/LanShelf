/* ================================ 注释体检 (commentlint) ================================
   跑法:  node test/commentlint.mjs        (退出码 0 = 干净, 1 = 有违规)

   为什么要它: 2026-10-21 把托盘里的 15 个设置窗口搬进网页之后, 注释和运行文案大面积
   还在指"托盘的设置XXX窗口"; 同一批注释里还留着开发机的盘符路径和真实片名的实测记录.
   这些都不是语法错误, 编译器不会报, 只能靠人一眼一眼看 -- 于是漏了一大片.

   这支自检盯八类"注释里不该出现的东西":
     1) 全角标点     -- 注释一律用 ASCII 标点(用户 2026-10-21 定);
     2) 本机盘符路径 -- D:\Tools\LanShelf 这类; 系统路径(C:\Windows / C:\Program Files)和
                        占位盘符(X:\)白名单放行;
     3) 真实片名     -- 测试夹具/实测记录里出现过的具体片名(会暴露片库, 也是版权物);
     4) 已删菜单名   -- 托盘"设置XXX..." 那批窗口 2026-10-21 已整体删除;
     5) 行号锚点     -- docs 里 index.html#L4726 这种; 代码一动就全错, 改成符号引用;
     6) 空头引用     -- 指向不存在的脚本(如 tools/fronttest.js)或外部设计稿(02 §13).
     7) 路径不存在   -- 注释里写成 test/tools/docs/public/xxx.ext 的文件必须真的在仓库里.
                        起因: server.js 把 test/dpcheck.mjs 写成 tools/, selftest 把
                        test/mobilecheck.mjs 写成 tools/ -- 都是"文件搬过家, 注释没跟";
     8) 标识符不存在 -- 注释里写 foo() 的名字必须在全部源码里出现过. 起因: syncSquareCards() /
                        treeSnap() 两个函数名在注释里被引用了不止一次, 代码里从来没有过,
                        照名字去搜搜不到 -- 编译器不会报, 人眼也容易顺过去.
   7/8 与 1-6 的区别: 前六条只看这一行文本就够, 后两条要跨文件上下文(仓库里有没有这个文件 /
   全部源码里有没有这个名字), 所以单独走 CROSS_RULES.

   只扫注释, 不扫字符串: 界面文案里的中文标点是给人看的, 不该被这条规则管.
   注释的识别用一个小词法扫描(字符串 / 模板 / 正则 / 块注释 / 行注释), 见 scanComments.
   ================================================================================ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE_FILES = [
  'server.js', 'tray.ps1', 'tray-supervisor.ps1', 'tools/thumb.ps1', 'public/index.html',
  /* T-20261216-16: 从 index.html 迁出的前端纯工具函数 (批次 A 第 1 片). */
  'public/sp-util.js',
];
for (const f of fs.readdirSync(path.join(ROOT, 'test'))) {
  if (/\.(mjs|js)$/.test(f) && f !== 'commentlint.mjs') CODE_FILES.push('test/' + f);
}
/* T-20261216-03: src/ 下提取出的服务端模块也纳入注释检查. */
try {
  for (const f of fs.readdirSync(path.join(ROOT, 'src'))) {
    if (/\.(mjs|js)$/.test(f)) CODE_FILES.push('src/' + f);
  }
} catch { /* 还没有 src/ 时跳过 */ }

/* ---------------------------------- 词法 ---------------------------------- */

const REGEX_PREV = '([{,;=:!&|?+-*%^~<>';

function skipString(src, i) {
  const q = src[i];
  let j = i + 1;
  while (j < src.length) {
    if (src[j] === '\\') { j += 2; continue; }
    if (src[j] === q) return j + 1;
    if (src[j] === '\n') return j;
    j++;
  }
  return j;
}

function skipRegex(src, i) {
  let j = i + 1, cls = false;
  while (j < src.length) {
    const ch = src[j];
    if (ch === '\\') { j += 2; continue; }
    if (ch === '\n') return -1;
    if (ch === '[') cls = true;
    else if (ch === ']') cls = false;
    else if (ch === '/' && !cls) {
      j++;
      while (j < src.length && /[a-z]/.test(src[j])) j++;
      return j;
    }
    j++;
  }
  return -1;
}

function scanCode(src, i, out, inBrace) {
  let depth = inBrace ? 1 : 0;
  let prev = '';
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') {
      const s = i + 2;
      while (i < src.length && src[i] !== '\n') i++;
      out.push([s, i]);
      continue;
    }
    if (c === '/' && d === '*') {
      const s = i + 2, e = src.indexOf('*/', s);
      if (e < 0) return src.length;
      out.push([s, e]);
      i = e + 2;
      continue;
    }
    if (c === '"' || c === "'") { i = skipString(src, i); prev = 'x'; continue; }
    if (c === '`') { i = skipTemplate(src, i, out); prev = 'x'; continue; }
    if (c === '/' && (!prev || REGEX_PREV.includes(prev) || prev === '}')) {
      const j = skipRegex(src, i);
      if (j > 0) { i = j; prev = 'x'; continue; }
    }
    if (inBrace) {
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return i + 1; }
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return i;
}

function skipTemplate(src, i, out) {
  let j = i + 1;
  while (j < src.length) {
    const ch = src[j];
    if (ch === '\\') { j += 2; continue; }
    if (ch === '`') return j + 1;
    if (ch === '$' && src[j + 1] === '{') { j = scanCode(src, j + 2, out, true); continue; }
    j++;
  }
  return j;
}

function scanComments(file, src) {
  const out = [];
  const ext = path.extname(file).toLowerCase();
  if (ext === '.html' || ext === '.htm') {
    let i = 0;
    while (i < src.length) {
      if (src.startsWith('<!--', i)) {
        const s = i + 4, e = src.indexOf('-->', s);
        if (e < 0) break;
        out.push([s, e]);
        i = e + 3;
        continue;
      }
      if (/^<script\b/i.test(src.slice(i, i + 8))) {
        const gt = src.indexOf('>', i);
        const close = src.toLowerCase().indexOf('</script', gt);
        if (gt < 0 || close < 0) break;
        const sub = [];
        scanCode(src.slice(gt + 1, close), 0, sub, false);
        for (const [s, e] of sub) out.push([s + gt + 1, e + gt + 1]);
        i = src.indexOf('>', close) + 1;
        continue;
      }
      if (/^<style\b/i.test(src.slice(i, i + 7))) {
        const gt = src.indexOf('>', i);
        const close = src.toLowerCase().indexOf('</style', gt);
        if (gt < 0 || close < 0) break;
        let j = gt + 1;
        while (j < close) {
          if (src[j] === '/' && src[j + 1] === '*') {
            const s = j + 2, e = src.indexOf('*/', s);
            if (e < 0) break;
            out.push([s, e]);
            j = e + 2;
            continue;
          }
          j++;
        }
        i = src.indexOf('>', close) + 1;
        continue;
      }
      i++;
    }
    return out;
  }
  if (ext === '.ps1') {
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '<' && src[i + 1] === '#') {
        const s = i + 2, e = src.indexOf('#>', s);
        if (e < 0) break;
        out.push([s, e]);
        i = e + 2;
        continue;
      }
      if (c === '#') {
        const s = i + 1;
        while (i < src.length && src[i] !== '\n') i++;
        out.push([s, i]);
        continue;
      }
      if (c === "'" || c === '"') {
        const q = c;
        let j = i + 1;
        while (j < src.length) {
          if (q === '"' && src[j] === '`') { j += 2; continue; }
          if (q === "'" && src[j] === "'" && src[j + 1] === "'") { j += 2; continue; }
          if (src[j] === q) { j++; break; }
          j++;
        }
        i = j;
        continue;
      }
      i++;
    }
    return out;
  }
  scanCode(src, 0, out, false);
  return out;
}

/* --------------------------------- 规则 ---------------------------------- */

const RULES = [
  {
    id: '全角标点',
    test: (t) => {
      const m = t.match(/[\u3001\u3002\u300C\u300D\u300E\u300F\uFF01\uFF08\uFF09\uFF0C\uFF1A\uFF1B\uFF1F\uFF3B\uFF3D\u2018\u2019\u201C\u201D\u2026\u2014\u00B7]/g);
      return m ? `${m.length} 处: ${[...new Set(m)].join(' ')}` : null;
    },
  },
  {
    id: '本机盘符路径',
    test: (t) => {
      const bad = [];
      const re = /[A-Za-z]:\\/g;
      let m;
      while ((m = re.exec(t))) {
        const seg = t.slice(m.index, m.index + 26);
        if (/^C:\\Windows/i.test(seg)) continue;
        if (/^C:\\Program Files/i.test(seg)) continue;
        if (/^X:\\/.test(seg)) continue;
        if (/^%/.test(seg)) continue;
        bad.push(seg.split(/\s/)[0]);
      }
      return bad.length ? bad.slice(0, 3).join(' | ') : null;
    },
  },
  {
    id: '真实片名',
    test: (t) => {
      const m = t.match(/金手指|无间道|流浪地球|SONYHD|PKG110|PJD110/);
      return m ? m[0] : null;
    },
  },
  {
    id: '已删托盘菜单',
    test: (t) => {
      const m = t.match(/托盘["']?(设置共享文件夹|设置账号与密码|设置搜索索引|设置缩略图缓存|设置 Sharp 路径|设置 FFmpeg 路径|设置视频播放|设置文件夹缩略图)/);
      return m ? m[0] : null;
    },
  },
  {
    id: '失效行号锚点',
    test: (t) => {
      const m = t.match(/index\.html#L\d+|server\.js#L\d+/);
      return m ? m[0] : null;
    },
  },
  {
    id: '空头引用',
    test: (t) => {
      const m = t.match(/tools\/fronttest\.js|0[12] §\d+|tray\.ps1 的 Get-|Save-RootsAsync/);
      return m ? m[0] : null;
    },
  },
];

/* --------------------- 规则 7/8: 要全仓库上下文, 单看一行判不了 --------------------- */

// 所有注释先抹成等长空格, 剩下的就是"代码 + 字符串".
// ⚠ 这一步不能省: 判"这个名字存在吗"时如果把注释也拼进来, 规则就会自证 --
//   注释里写的名字, 在注释里当然"存在", 于是永远抓不住(2026-10-21 实测过, 确实漏了).
// 字符串**保留**: 判存在用宽松口径是对的, 名字在字符串里露过面也算仓库里有这个名字.
function stripComments(file, src) {
  const spans = scanComments(file, src);
  let out = '', last = 0;
  for (const [s, e] of spans) {
    if (s < last) continue;            // 模板里的行注释可能与外层区间重叠
    out += src.slice(last, s) + ' '.repeat(Math.max(0, e - s));
    last = e;
  }
  return out + src.slice(last);
}

const ALL_TEXT = CODE_FILES
  .map((rel) => path.join(ROOT, rel))
  .filter((abs) => fs.existsSync(abs))
  .map((abs) => stripComments(path.relative(ROOT, abs), fs.readFileSync(abs, 'utf8')))
  .join('\n');

// 外部库的方法不在这几个源文件里定义, 拿本仓库去查必然"不存在".
// 只放注释里真被提到的那几个, 越短越好 -- 这个集合每长一项, 规则就少一分牙.
const EXTERNAL_API = new Set(['toFile']);

const CROSS_RULES = [
  {
    id: '路径不存在',
    test: (t) => {
      const bad = [];
      // 只认这四类仓库目录 + 已知后缀. 不这么收窄的话, 注释里的接口路径(/api/play/cancel)
      // 和通配写法(test/*.mjs)都会被当成文件来查, 全是误报.
      // 2026-12-11 两处放宽:
      //   (a) 补 \u4e00-\u9fa5 让中文文件名也能匹配. 原来只有 [\w.-],
      //       于是 test/定案-xxx.md 这类**全部漏检** -- 实测 6 处指向已丢失 docs/ 的引用
      //       就是这样长期没被发现. 补上后存量浮出 7 处, 已全部修成"已归档丢失"的说明.
      //   (b) 补 (?:...\/)* 支持子目录, 为 test/archive/ 分层做准备 (原来只能匹配一级).
      const re = /(?:test|tools|docs|public)\/(?:[\u4e00-\u9fa5\w.-]+\/)*[\u4e00-\u9fa5\w.-]+\.(?:mjs|js|ps1|md|html|css|json|vtt|mp4|svg|ico|cmd|bat)\b/g;
      let m;
      while ((m = re.exec(t))) {
        if (!fs.existsSync(path.join(ROOT, m[0]))) bad.push(m[0]);
      }
      return bad.length ? [...new Set(bad)].slice(0, 3).join(' | ') : null;
    },
  },
  {
    id: '标识符不存在',
    test: (t) => {
      const bad = [];
      // 只查"空参调用"这一种形状: 带参数的要区分声明/调用/文字叙述, 误报会盖过收益.
      // 约定(先记住, 免得下次又踩): 注释里要提"已经删掉的某个函数"时, 写"原来有个 foo 函数",
      // **别写 foo()** -- 带括号的名字读者一定会去搜, 搜不到就等于注释在骗人.
      for (const m of t.matchAll(/([A-Za-z_$][\w$]*)\(\)/g)) {
        const name = m[1];
        if (name.length < 3) continue;   // ok() / bg() 这类太短, 当普通文字放过
        if (EXTERNAL_API.has(name)) continue;
        const re = new RegExp('(^|[^\\w$])' + name.replace(/\$/g, '\\$') + '(?![\\w$])');
        if (!re.test(ALL_TEXT)) bad.push(name + '()');
      }
      return bad.length ? [...new Set(bad)].slice(0, 3).join(' | ') : null;
    },
  },
];

/* --------------------------------- 主流程 -------------------------------- */

let bad = 0, scanned = 0, chars = 0;
/* CODE_FILES 里写了但磁盘上没有的文件. 原本是 `if (!fs.existsSync(abs)) continue`,
   静默跳过 -- 清单里的文件名一旦写错或文件被改名, 那个文件就**永远不被检查**,
   而套件照常报"违规 N 处 (基线 32)". 2026-12-12 查假绿时补上.
   不直接判红: 删文件是正常操作, 清单可能暂时落后一步. 但要打印出来,
   让"清单里有几个不存在"这件事是可见的, 而不是藏在一次 continue 后面. */
const missing = [];

for (const rel of CODE_FILES) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) { missing.push(rel); continue; }
  const src = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  scanned++;
  for (const [s, e] of scanComments(rel, src)) {
    const body = src.slice(s, e);
    chars += body.length;
    const line = src.slice(0, s).split('\n').length;
    for (const r of RULES.concat(CROSS_RULES)) {
      const hit = r.test(body);
      if (!hit) continue;
      bad++;
      const ctx = body.replace(/\s+/g, ' ').trim().slice(0, 90);
      console.log(`[${r.id}] ${rel}:${line}  ${hit}\n    ${ctx}`);
    }
  }
}

// docs 里的行号锚点(文档不是注释, 但同一类失真, 一起盯)
const DOCS = ['docs/fixlist-history.md', 'docs/fixlist-remux-cancel.md', 'docs/remote-admin-design.md'];
let anchors = 0;
for (const rel of DOCS) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) continue;
  const lines = fs.readFileSync(abs, 'utf8').split('\n');
  lines.forEach((ln, i) => {
    const m = ln.match(/(index\.html|server\.js)#L\d+/g);
    if (!m) return;
    anchors += m.length;
    bad++;
    console.log(`[文档锚点] ${rel}:${i + 1}  ${m.length} 个  ${m[0]}`);
  });
}

console.log(`\n扫描 ${scanned} 个文件, 注释 ${chars.toLocaleString()} 字符; 违规 ${bad} 处` +
  (anchors ? ` (其中文档锚点 ${anchors} 个)` : ''));
/* 清单里写了但磁盘上没有的: 打印出来, 让"清单落后"是可见的 */
if (missing.length) {
  console.log(`[WARN] CODE_FILES 里有 ${missing.length} 个文件不存在, 未参与扫描:`);
  missing.forEach((m) => console.log('       ' + m));
}
/* 防假绿: 一个都没扫到 = ROOT 算错了, 必须判红而不是报"违规 0 处" */
if (scanned === 0) {
  console.log('[XX] commentlint  一个文件都没扫到, ROOT 可能算错了: ' + ROOT);
  process.exit(1);
}
process.exit(bad ? 1 : 0);
