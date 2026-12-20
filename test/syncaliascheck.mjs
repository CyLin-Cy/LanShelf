/* SyncBus 独立容器回归 (T-20261216-20, 5.2 第 5 步: 删 SP 上的总线别名并清理旧名).
   钉住六件事:
     1. public/index.html 中 const SyncBus = { 恰好 1 处, const SP = { 恰好 1 处;
        SP 字面量内 sync 键已删除, SP 自有关键字 22 个且无 sync;
     2. SyncBus 在 vm 中求值: 14 个键的名字, 键序, 初值 JSON 与 T-19 基线逐项一致;
        SP 其余字段与 T-19 基线逐项一致 (仅少 sync); 旧别名的值为 undefined 且键不在 SP;
     3. index.html 全文 (含注释与字符串) 不再含旧名; 总线容器只此一处定义;
     4. 服务端与测试代码 (test/ 下 .mjs/.js, server.js) 不再含旧名或转义正则形式;
        6 个依赖测试的运行时读数已改为 SyncBus.*;
     5. 主脚本 vm.Script 编译通过; analyze() 仍 658 函数 / 8 轮;
     6. SP 与 SyncBus 是不同对象 (SP 不再持有 SyncBus 的引用别名).
   不启动服务, 不开浏览器. 用法: node test/syncaliascheck.mjs
   说明: 本文件自身也要过第 4 项的扫描, 因此注释与断言里不写字面旧名, 一律用拼接串或字符类构造匹配. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/syncaliascheck.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { analyze } from '../tools/dev/parts.mjs';

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const OLD = 'SP' + '.' + 'sync';
const OLD_ESC = 'SP' + '\\' + '.' + 'sync';
const OLD_RE = new RegExp('\\b' + 'SP' + '[.]' + 'sync' + '\\b', 'g');
const countPlain = (t) => t.split(OLD).length - 1;
const countEsc = (t) => t.split(OLD_ESC).length - 1;

/* ---------- 1. 定义形态与别名删除 ---------- */
console.log('\n1 定义形态与别名删除');
ok((html.match(/const SyncBus = \{/g) || []).length === 1, 'const SyncBus = { 恰 1 次');
ok((html.match(/const SP = \{/g) || []).length === 1, 'const SP = { 恰 1 次');
ok((html.match(/sync: SyncBus/g) || []).length === 0, 'SP 内 sync: SyncBus 别名 0 处', (html.match(/sync: SyncBus/g) || []).length);
ok(countPlain(html) === 0, 'index.html 全文旧名 0 处 (含注释与字符串)', countPlain(html));
ok(countEsc(html) === 0, 'index.html 无转义正则旧名');
ok(html.indexOf('const SyncBus = {') < html.indexOf('const SP = {'), 'SyncBus 定义位于 SP 定义之前');
ok(!/^\s*sync\s*:/m.test(html.slice(html.indexOf('const SP = {'), html.indexOf('};', html.indexOf('const SP = {')))), 'SP 字面量内无 sync 键');

/* ---------- 2. vm 求值: 14 键与 SP 其它键 ---------- */
console.log('\n2 vm 求值结构与基线');
function extractBlock(src, marker) {
  const at = src.indexOf(marker);
  if (at < 0) throw new Error('marker not found: ' + marker);
  let i = src.indexOf('{', at), d = 0, quote = null;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (quote) { if (ch === '\\') { i++; continue; } if (ch === quote) quote = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (ch === '{') d++; else if (ch === '}') { d--; if (d === 0) break; }
  }
  return src.slice(at, i + 1);
}
const busSrc = extractBlock(html, 'const SyncBus = {');
const spSrc = extractBlock(html, 'const SP = {');
const ctx = vm.createContext({ __syncKey: 'sync' });
let ev = null, evErr = '';
try {
  new vm.Script(busSrc + ';\n' + spSrc + ';\nthis.__r = { bus: SyncBus, sp: SP, keys: Object.keys(SyncBus), spkeys: Object.keys(SP), hasSync: Object.prototype.hasOwnProperty.call(SP, __syncKey), val: SP[__syncKey], busJson: JSON.stringify(SyncBus), plain: Object.getPrototypeOf(SyncBus) === Object.prototype && Object.isExtensible(SyncBus) };', { filename: 'SyncBus-SP.js' }).runInContext(ctx);
  ev = ctx.__r;
} catch (e) { evErr = e.message; }
ok(!!ev, 'SyncBus 与 SP 字面量在 vm 中求值成功', evErr);
if (ev) {
  const wantKeys = ['specs', 'gen', 'timer', 'tickMs', 'dedup', 'testFreeze', 'conn', 'connState', 'stopped', 'connSeq', 'retryMs', 'retryTimer', 'renderQ', 'dirtyAt'];
  const wantJson = '{"specs":{},"gen":0,"timer":0,"tickMs":250,"dedup":{},"testFreeze":false,"conn":null,"connState":"closed","stopped":false,"connSeq":0,"retryMs":1000,"retryTimer":0,"renderQ":{},"dirtyAt":{}}';
  ok(JSON.stringify(ev.keys) === JSON.stringify(wantKeys), 'SyncBus 14 键同名同序', ev.keys.join(','));
  ok(ev.busJson === wantJson, 'SyncBus 初值 JSON 与 T-19 基线逐字一致', ev.busJson);
  ok(ev.hasSync === false, 'SP 不再有自有属性 sync', ev.hasSync);
  ok(ev.val === undefined, 'SP 的旧 sync 键求值为 undefined', String(ev.val));
  const wantSpKeys = ['cfg', 'admin', 'sec', 'thumb', 'search', 'log', 'audit', 'dlg', 'dir', 'view', 'size', 'hideSystem', 'browse', 'multi', 'lp', 'sel', 'selAnchor', 'inputMode', 'add', 'auth', 'adm', 'sess'];
  ok(JSON.stringify(ev.spkeys) === JSON.stringify(wantSpKeys), 'SP 自有键 22 个, 顺序与 T-19 基线去掉 sync 后一致', ev.spkeys.join(','));
  ok(ev.sp !== ev.bus, 'SP 与 SyncBus 是不同对象');
  ok(ev.plain === true, 'SyncBus 是普通可扩展对象');
  ok(ev.sp.cfg === null && ev.sp.admin === false && ev.sp.sec === 'cue' && Array.isArray(ev.sp.sess), 'SP 基础字段初值未变');
}

/* ---------- 3. 引用面: 源码 / 服务端 / 测试 ---------- */
console.log('\n3 引用面清零');
for (const f of ['test/synclive.mjs', 'test/gracetailcheck.mjs', 'test/logpoll.mjs', 'test/setcheck.mjs', 'test/sbauditsrc.mjs', 'test/sbrealtime.mjs', 'test/runall.mjs', 'server.js']) {
  const t = fs.readFileSync(ROOT + f, 'utf8');
  ok(countPlain(t) === 0, f + ' 无旧名字面', countPlain(t));
  ok(countEsc(t) === 0, f + ' 无转义正则旧名', countEsc(t));
}
const syncBusRefs = {
  'test/synclive.mjs': ['SyncBus.connState', 'SyncBus.specs.sess.active', 'SyncBus.specs.everything.lastRun', 'SyncBus.renderQ.cache'],
  'test/gracetailcheck.mjs': ['SyncBus.connState', 'SyncBus.stopped', 'SyncBus.retryTimer', 'SyncBus.conn'],
  'test/logpoll.mjs': ['SyncBus.specs.log.active', 'SyncBus.specs.audit.active'],
  'test/setcheck.mjs': ['SyncBus.testFreeze=false', 'SyncBus.specs.jobs', 'SyncBus.specs.evwait'],
  'test/sbauditsrc.mjs': ['SyncBus.specs'],
  'test/sbrealtime.mjs': ['SyncBus.specs'],
};
for (const [f, needles] of Object.entries(syncBusRefs)) {
  const t = fs.readFileSync(ROOT + f, 'utf8');
  for (const n of needles) ok(t.includes(n), f + ' 含 ' + n);
}
const setTxt = fs.readFileSync(ROOT + 'test/setcheck.mjs', 'utf8');
ok(/SyncBus\\\.timer = setInterval\\\(spSyncTick, SyncBus\\\.tickMs\\\)/.test(setTxt), 'setcheck 单心跳源码正则已改为 SyncBus 形态');
ok(setTxt.includes('SyncBus\\.dedup = \\{\\}'), 'setcheck 去重源码正则已改为 SyncBus 形态');
ok(countEsc(setTxt) === 0, 'setcheck 无转义正则旧名');

/* ---------- 4. test/ 全目录与根目录扫描 ---------- */
console.log('\n4 test/ 全目录扫描');
function walk(dir, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = dir + '/' + ent.name;
    if (ent.isDirectory()) walk(p, out);
    else if (/\.(mjs|js)$/.test(ent.name)) out.push(p);
  }
  return out;
}
const testFiles = walk(ROOT + 'test', []);
let hit = [];
for (const p of testFiles) {
  const t = fs.readFileSync(p, 'utf8');
  if (countPlain(t) > 0 || countEsc(t) > 0) hit.push(p);
}
ok(hit.length === 0, 'test/ 下全部 .mjs/.js 无旧名 (含转义形式)', hit.join(','));
const rootFiles = fs.readdirSync(ROOT).filter((n) => /\.(mjs|js)$/.test(n));
let rootHit = [];
for (const n of rootFiles) {
  const t = fs.readFileSync(ROOT + n, 'utf8');
  if (countPlain(t) > 0 || countEsc(t) > 0) rootHit.push(n);
}
ok(rootHit.length === 0, '仓库根目录 .js/.mjs 无旧名', rootHit.join(','));

/* ---------- 5. 结构与编译 ---------- */
console.log('\n5 结构与编译');
const res = analyze(html);
ok(res.fns.length === 658, 'analyze() 顶层函数仍 658', res.fns.length);
ok(res.rounds === 8, '闭包轮次仍 8', res.rounds);
let comp = true;
try { new vm.Script(res.script, { filename: 'index-main.js' }); } catch (e) { comp = false; console.log('  XX ' + e.message); }
ok(comp, 'index.html 主脚本 vm.Script 编译通过');
  ok((html.match(/\r\n/g) || []).length === 21752 && !/(?<!\r)\n/.test(html), 'index.html CRLF 21752 (Q-09 A3 FBC 抽到 public/fbc.js, 原 21923 减 171 行加 1 行 script 标签后) / 裸 LF 0');
ok(html.charCodeAt(0) !== 0xFEFF, 'index.html 无 BOM');
ok((res.script.match(/SyncBus\./g) || []).length > 0, '主脚本经 SyncBus. 访问总线状态');

console.log('\nsyncaliascheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
