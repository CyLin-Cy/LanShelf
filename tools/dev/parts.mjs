#!/usr/bin/env node
/* index.html 顶层函数归属清单生成器 (2026-12-15, 架构评测 3.1+3.2 的 B-1).
  用法: node tools/dev/parts.mjs
  产物: public/parts.json
  读取 public/index.html 主脚本 (最后一个 <script> 块), 词法扫描出顶层函数声明
  (行首或语句后的 function / async function, 含同行写法 `let x = 0;function f(){...}`),
  给每个函数打归属: home / set / both.
  归属规则 (静态引用图闭包):
    - 种子: 名字以 sp 加大写字母开头的函数归 set; 显式列出的设置页私有助手 (SET_EXTRA) 也归 set; 其余归 home.
    - 传播: 调用方的归属文档集合必须被被调用方覆盖, 覆盖不了就把被调用方升为 both. 直到不动点.
    - 识别引用前做词法切分: 注释, 字符串, 模板文本, 正则字面量不算引用; 只认代码里的标识符.
    - 函数体内部的局部声明与形参造成的同名遮蔽不算对外部函数的引用 (例如 spAcc 里的 const open).
  局限 (供 B-2 参考): 顶层的启动代码与 IIFE 不在函数图里, 按当前代码它们两边都跑;
  例如 sync 总线, 菜单关闭助手, spWire 事件绑定在主页也会被调到, 但本规则仍按静态引用归类.
  B-2 搬迁前必须先把顶层代码按文档拆开, 并复核这些跨文档调用点.
  文件无 BOM, LF 换行, ASCII 标点. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'public', 'index.html');
const OUT = path.join(ROOT, 'public', 'parts.json');

/* 设置页私有但不带 sp 前缀的助手 (人工核对后列出的种子; 新增同名函数时一并审阅).
   它们原本是主页旧内嵌设置页路径的入口, 2026-11-03 设置页抽成独立文档后只在 /settings 侧使用;
   归 set 后闭包会把它们调到的同类助手一起拉进 set. */
const SET_EXTRA = ['openSetPage', 'closeSetPage', 'panelPerms', 'panelChan', 'panelSess', 'dirBoxes', 'srLimIsDefault', 'startSpPreview', 'stopSpPreview'];

const RE_BEFORE_REGEX = new Set(['return', 'typeof', 'case', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await', 'do', 'else']);

function isIdStart(c) { return /[A-Za-z_$]/.test(c); }
function isIdPart(c) { return /[A-Za-z_$0-9]/.test(c); }

/* 词法切分: 注释丢弃; 字符串/模板文本/正则作为不透明 token; 模板 ${...} 内的代码保留为 token. */
function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  const regexAllowed = () => {
    if (!toks.length) return true;
    const p = toks[toks.length - 1];
    if (p.type === 'id') return RE_BEFORE_REGEX.has(p.value);
    if (p.type === 'punct') return !(p.value === ')' || p.value === ']' || p.value === '}');
    if (p.type === 'num' || p.type === 'str' || p.type === 'regex') return false;
    return true;
  };
  const readString = (q) => {
    let s = '';
    i++;
    while (i < n) {
      const ch = src[i];
      if (ch === '\\') { s += src[i + 1] || ''; i += 2; continue; }
      if (ch === q) { i++; break; }
      s += ch; i++;
    }
    return s;
  };
  const readTemplateExpr = () => {
    /* i 指向 ${ 之后; 返回内层代码 token 列表 (递归 tokenize) */
    let depth = 1, start = i;
    while (i < n && depth > 0) {
      const ch = src[i];
      if (ch === '\\') { i += 2; continue; }
      if (ch === '"' || ch === "'") { /* skip nested string */ i++; while (i < n) { if (src[i] === '\\') { i += 2; continue; } if (src[i] === ch) { i++; break; } i++; } continue; }
      if (ch === '`') { /* skip nested template text */ i++; while (i < n && src[i] !== '`') { if (src[i] === '\\') { i += 2; continue; } if (src[i] === '$' && src[i + 1] === '{') { i += 2; let d = 1; while (i < n && d > 0) { if (src[i] === '{') d++; else if (src[i] === '}') d--; else if (src[i] === '`') { /* nested complex: give up depth counting inside */ } i++; } continue; } i++; } i++; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) break; }
      i++;
    }
    const inner = src.slice(start, i);
    i++; // skip closing }
    return tokenize(inner);
  };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { i++; continue; }
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'") { toks.push({ type: 'str', value: readString(c) }); continue; }
    if (c === '`') {
      i++;
      let text = '';
      const pieces = [];
      while (i < n) {
        const ch = src[i];
        if (ch === '\\') { text += src[i + 1] || ''; i += 2; continue; }
        if (ch === '`') { i++; break; }
        if (ch === '$' && src[i + 1] === '{') {
          i += 2;
          const exprToks = readTemplateExpr();
          pieces.push({ text, exprToks });
          text = '';
          continue;
        }
        text += ch; i++;
      }
      pieces.push({ text, exprToks: [] });
      toks.push({ type: 'tpl', value: text });
      for (const p of pieces) for (const t of p.exprToks) toks.push(t);
      continue;
    }
    if (c === '/' && regexAllowed()) {
      i++;
      let inClass = false, body = '';
      while (i < n) {
        const ch = src[i];
        if (ch === '\\') { body += src[i + 1] || ''; i += 2; continue; }
        if (ch === '[') inClass = true;
        else if (ch === ']') inClass = false;
        else if (ch === '/' && !inClass) { i++; break; }
        else if (ch === '\n') break;
        body += ch; i++;
      }
      while (i < n && /[a-z]/i.test(src[i])) i++;
      toks.push({ type: 'regex', value: body });
      continue;
    }
    if (isIdStart(c)) {
      const s = i;
      i++;
      while (i < n && isIdPart(src[i])) i++;
      toks.push({ type: 'id', value: src.slice(s, i) });
      continue;
    }
    if (/[0-9]/.test(c)) {
      const s = i;
      i++;
      while (i < n && /[0-9a-fA-FxXoObBeE._n]/.test(src[i])) {
        if ((src[i] === '+' || src[i] === '-') && /[eE]/.test(src[i - 1]) && !/^0x/i.test(src.slice(s, i))) { i++; continue; }
        i++;
      }
      toks.push({ type: 'num', value: src.slice(s, i) });
      continue;
    }
    /* punctuators */
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (['===', '!==', '>>>', '**=', '<<=', '>>=', '&&=', '||=', '??=', '...'].includes(three)) { toks.push({ type: 'punct', value: three }); i += 3; continue; }
    if (['==', '!=', '<=', '>=', '&&', '||', '??', '?.', '=>', '++', '--', '+=', '-=', '*=', '/=', '%=', '**', '<<', '>>', '&=', '|=', '^=', '::'].includes(two)) { toks.push({ type: 'punct', value: two }); i += 2; continue; }
    toks.push({ type: 'punct', value: c });
    i++;
  }
  return toks;
}

/* 从顶层代码切出 FunctionDeclaration 列表: { name, bodyStart, bodyEnd, paramStart, paramEnd } (token 下标) */
function topLevelFunctions(toks) {
  const fns = [];
  let depth = 0; // (), [], {} 合并计数: 顶层声明只出现在 0
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.type === 'punct') {
      if (t.value === '{' || t.value === '(' || t.value === '[') depth++;
      else if (t.value === '}' || t.value === ')' || t.value === ']') depth--;
      continue;
    }
    if (t.type === 'id' && t.value === 'function' && depth === 0) {
      let j = k + 1;
      if (toks[j] && toks[j].type === 'punct' && toks[j].value === '*') j++;
      const nm = toks[j];
      if (!nm || nm.type !== 'id') continue;
      const p0 = toks[j + 1];
      if (!p0 || p0.value !== '(') continue;
      /* 找参数右括号 */
      let pd = 1, q = j + 2;
      while (q < toks.length && pd > 0) { if (toks[q].value === '(') pd++; else if (toks[q].value === ')') pd--; if (pd === 0) break; q++; }
      const paramEnd = q;
      const b0 = toks[q + 1];
      if (!b0 || b0.value !== '{') continue;
      /* 匹配函数体花括号 */
      let bd = 1, r = q + 2;
      while (r < toks.length && bd > 0) { if (toks[r].value === '{') bd++; else if (toks[r].value === '}') bd--; if (bd === 0) break; r++; }
      const bodyEnd = r;
      fns.push({ name: nm.value, declTok: k, paramStart: j + 2, paramEnd, bodyStart: q + 2, bodyEnd });
      k = bodyEnd; /* 跳过整个函数体, 里面的嵌套函数不算顶层 */
    }
  }
  return fns;
}

/* 从 token 区间收局部声明名: const/let/var/function/class 后跟的标识符 (含解构) 与 catch 参数 */
function collectLocals(toks, from, to, out) {
  const addPattern = (idx) => {
    const t = toks[idx];
    if (!t) return idx;
    if (t.type === 'id') { out.add(t.value); return idx; }
    if (t.value === '{' || t.value === '[') {
      let d = 0, j = idx;
      for (; j < toks.length; j++) {
        const x = toks[j];
        if (x.value === '{' || x.value === '[') d++;
        else if (x.value === '}' || x.value === ']') { d--; if (d === 0) break; }
        else if (x.type === 'id') {
          const prev = toks[j - 1], next = toks[j + 1];
          if (prev && prev.value === ':') continue; /* { key: local } 的 key 不是绑定 */
          if (next && next.value === ':') { /* { local: alias }: 若 local 是缩写绑定才收; 这里保守取 alias = next-next */ continue; }
          out.add(x.value);
        }
      }
      return j;
    }
    return idx;
  };
  for (let k = from; k <= to; k++) {
    const t = toks[k];
    if (t.type !== 'id') continue;
    if (t.value === 'const' || t.value === 'let' || t.value === 'var') {
      let j = k + 1;
      while (j <= to) {
        j = addPattern(j);
        /* 跳过默认值 = ... 到逗号 */
        let d = 0;
        if (toks[j] && toks[j].value === '=') { j++; while (j <= to) { const x = toks[j]; if (x.value === '(' || x.value === '{' || x.value === '[') d++; else if (x.value === ')' || x.value === '}' || x.value === ']') { if (d === 0) break; d--; } else if (x.value === ',' && d === 0) break; else if (x.value === ';' && d === 0) break; j++; } }
        if (toks[j] && toks[j].value === ',') { j++; continue; }
        break;
      }
    } else if (t.value === 'function' || t.value === 'class') {
      const nm = toks[k + 1];
      if (nm && nm.type === 'id') out.add(nm.value);
    } else if (t.value === 'catch') {
      if (toks[k + 1] && toks[k + 1].value === '(') addPattern(k + 2);
    }
  }
}

function analyze(src) {
  const script = (() => {
    const open = src.lastIndexOf('<script>');
    const close = src.indexOf('</script>', open);
    if (open < 0 || close < 0) throw new Error('Cannot locate the main script block');
    return src.slice(open + 8, close);
  })();
  const toks = tokenize(script);
  const fns = topLevelFunctions(toks);
  const names = new Set(fns.map((f) => f.name));
  const perFn = new Map();
  for (const f of fns) {
    const locals = new Set();
    /* 形参 */
    for (let k = f.paramStart; k < f.paramEnd; k++) {
      const t = toks[k];
      if (t.type === 'id') locals.add(t.value);
    }
    collectLocals(toks, f.bodyStart, f.bodyEnd - 1, locals);
    const refs = new Set();
    for (let k = f.bodyStart; k < f.bodyEnd; k++) {
      const t = toks[k];
      if (t.type !== 'id') continue;
      if (!names.has(t.value) || t.value === f.name || locals.has(t.value)) continue;
      const prev = toks[k - 1], next = toks[k + 1];
      if (prev && prev.type === 'punct' && (prev.value === '.' || prev.value === '?.')) continue;
      /* 对象字面量的 key: name: ... (排除三元 a ? b : c 里的 b) */
      if (next && next.value === ':' && prev && !(prev.value === '?')) {
        /* 冒号前若是三元问号语义: 找本层是否有 '?'; 简化: 常见对象 key 场景 prev 为 { 或 , */
        if (prev.value === '{' || prev.value === ',') continue;
      }
      refs.add(t.value);
    }
    perFn.set(f.name, refs);
  }
  const seedSet = (n) => /^sp[A-Z]/.test(n) || SET_EXTRA.includes(n);
  const part = new Map(fns.map((f) => [f.name, seedSet(f.name) ? 'set' : 'home']));
  const DOCS = { home: ['home'], set: ['set'], both: ['home', 'set'] };
  let changed = true, rounds = 0;
  while (changed && rounds++ < 30) {
    changed = false;
    for (const f of fns) {
      const a = part.get(f.name);
      for (const t of perFn.get(f.name)) {
        if (DOCS[a].some((d) => !DOCS[part.get(t)].includes(d))) { part.set(t, 'both'); changed = true; }
      }
    }
  }
  return { fns, names, perFn, part, rounds, script };
}

function buildManifest(result) {
  const counts = { home: 0, set: 0, both: 0 };
  for (const [, p] of result.part) counts[p]++;
  const funcs = {};
  for (const f of result.fns.slice().sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0))) funcs[f.name] = result.part.get(f.name);
  return {
    generatedBy: 'tools/dev/parts.mjs',
    source: 'public/index.html',
    note: 'Document ownership of top-level functions (architecture review 3.1+3.2 item B-1). Static reference-graph closure over function bodies only; top-level bootstrap code and IIFEs are not in the graph. See header of tools/dev/parts.mjs for limits.',
    counts,
    funcs,
  };
}

function main() {
  const raw = fs.readFileSync(SRC, 'utf8');
  const result = analyze(raw);
  const manifest = buildManifest(result);
  fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log('parts.json: ' + result.fns.length + ' top-level functions (home ' + manifest.counts.home + ' / set ' + manifest.counts.set + ' / both ' + manifest.counts.both + '), ' + result.rounds + ' closure rounds');
  if (process.env.PARTS_DEBUG) {
    for (const f of result.fns) {
      if (!/^sp[A-Z]/.test(f.name)) continue;
      const x = [...result.perFn.get(f.name)].filter((t) => !/^sp[A-Z]/.test(t));
      if (x.length) console.log('[DEBUG] ' + f.name + ' -> ' + x.join(' '));
    }
  }
}

export { analyze, tokenize, buildManifest, SET_EXTRA };

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
