/* P2 边界专项: 900000 字符裁剪 + off>size 轮转回退 + 5MB 级大文件读取 (2026-11-12 建).
   之前两轮只测了"正常增量", 没测边界:
     a) public/index.html 里 st.text > 900000 就 slice(-600000) 的裁剪, 真跑到过没有
     b) 服务端 off > size 的 rotated 回退, 前端收到后是否真的清空缓冲
     c) 托盘 5MB 轮转阈值那一档, /api/log 的单次返回量是否被封住

   隔离: 自起实例 + LANSHELF_LOG_DIR 指向临时目录, stdout 重定向到该目录的
   server.out.log, 全程不碰 E:/LanShelf/logs 里的真实日志.
   纪律: 断言前先确认前提(管理员态 / 文件大小), 不靠 null 宽容通过.

   用法: node test/logboundcheck.mjs   (LB_PORT / LB_CDP_PORT 可覆盖)
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'logboundcheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.LB_PORT || 8902);
const CDP_PORT = Number(process.env.LB_CDP_PORT || 9361);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application\\chrome.exe'),
].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
const fails = [];
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  PASS ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fails.push(label + ' -> ' + JSON.stringify(extra)); console.log('  FAIL ' + label + '  -> ' + JSON.stringify(extra)); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-logbound-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lslb-'));
const outFile = path.join(dataDir, 'server.out.log');
const errFile = path.join(dataDir, 'server.err.log');
fs.writeFileSync(outFile, '');
fs.writeFileSync(errFile, '');
const outFd = fs.openSync(outFile, 'a');
const errFd = fs.openSync(errFile, 'a');

let server = null, chrome = null, ws = null;
const done = (c) => {
  try { ws && ws.close(); } catch (_) {}
  try { chrome && chrome.kill(); } catch (_) {}
  try { server && server.kill(); } catch (_) {}
  try { fs.closeSync(outFd); } catch (_) {}
  try { fs.closeSync(errFd); } catch (_) {}
  setTimeout(() => process.exit(c), 400);
};

const sizeNow = () => fs.statSync(outFile).size;
/* 合成日志行: 带时间和中文, 贴近真实内容(裁剪是按 UTF-16 长度算, 中文占 1 个字符) */
const fakeLine = (i) => `[2026-11-12 02:00:${String(i % 60).padStart(2, '0')}] GET 200 /api/cover?v=${i} 中文样例 12ms` + os.EOL;
/* 一次写 100KB 量级的块: 逐行 append 要几万次系统调用, 太慢也太吵 */
const growTo = (target) => {
  let n = 0;
  const chunk = () => { let s = ''; while (s.length < 100_000) s += fakeLine(n++); return s; };
  while (sizeNow() < target) fs.appendFileSync(outFile, chunk());
};

try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: ['ignore', outFd, errFd],
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: dataDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { await sleep(250); try { up = (await fetch(BASE)).ok; } catch (_) {} }
  if (!up) throw new Error('服务没起来');

  chrome = spawn(CHROME, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--headless=new', '--force-device-scale-factor=1',
    '--window-size=1400,900', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); return; }
  });
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 300));
    }
    return d.result ? d.result.value : undefined;
  };

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2200);
  const boot = await EV('({SP:typeof SP, admin:(typeof SP!=="undefined")?SP.admin:null})');
  ok(boot && boot.SP === 'object', '进了主应用', JSON.stringify(boot));
  await EV('openSetPage(document.body)');
  await sleep(900);
  /* 本机 127.0.0.1 免密, 必须是管理员态, 否则 /api/log 会 403, 后面断言全失义 */
  const admin0 = await EV('SP.admin');
  ok(admin0 === true, '本机页面是管理员态 (前提, 不是结论)', String(admin0));
  if (admin0 !== true) throw new Error('管理员态不成立, 边界断言无意义');

  /* 先把运行日志分区渲染出来(#spLogText 才有), 再停掉自动轮询,
     后面全部用显式的 spLogPull 控制节奏, 避免 setInterval 抢 busy. */
  await EV("(async function(){await spLoadConfig();spShowSec('log');return 1})()");
  await sleep(1200);
  await EV('spLogStop(); 1');
  ok((await EV('!!document.getElementById("spLogText")')) === true, '日志面板已渲染 (#spLogText 存在)', true);

  /* ---------------- 1. 真实 900000 裁剪 ----------------
     注意: spStreamPull 里 maxKB 是写死的 256, 所以一次只回 256KB.
     要跨过 900000 必须连续增量拉 4 次以上 -- 这也正是真实使用(开着面板看日志)的形态. */
  console.log('\n[1] 900000 字符裁剪 (真实多轮增量, 不注入缓冲)');
  growTo(1_400_000);
  const size1 = sizeNow();
  ok(size1 > 1_300_000, '合成日志已超过 1.3MB (足够跨过 900000 字符阈值)', size1);

  await EV('(function(){SP.log.text="";SP.log.off=0;SP.log.busy=false;return 1})()');
  let pulls = 0;
  const seen = [];
  for (let i = 0; i < 12; i++) {
    await EV('spLogPull(false).then(function(){return 1}).catch(function(){return 0})');
    pulls++;
    seen.push(await EV('SP.log.text.length'));
    const off = await EV('SP.log.off');
    if (off >= sizeNow() - 1024) break;
    await sleep(120);
  }
  const s1 = {
    pulls, sizes: seen,
    textLen: await EV('SP.log.text.length'),
    off: await EV('SP.log.off'),
    preLen: await EV('(document.getElementById("spLogText")||{}).textContent?document.getElementById("spLogText").textContent.length:null'),
    fileSize: sizeNow(),
  };
  /* 裁剪的直接证据: 某一轮之后长度掉了(约 1MB -> 600KB), 而 off 只增不减.
     光看"最终 < 900000"是假绿 -- 少拉几次也会小于阈值, 证明不了裁过. */
  const drop = seen.findIndex((x, i) => i > 0 && x < seen[i - 1] - 100_000);
  console.log('  pulls=' + s1.pulls + ' 长度序列=' + JSON.stringify(s1.sizes) + ' final=' + s1.textLen + ' off=' + s1.off + '/' + s1.fileSize);
  ok(s1.off === s1.fileSize, '增量已追上文件末尾 (裁剪不是因为没读完)', s1.off + '/' + s1.fileSize);
  ok(drop > 0, '长度出现过一次大幅下降 = 裁剪真的触发 (不是没读满)', JSON.stringify(s1.sizes));
  ok(s1.textLen > 400000, '裁剪后仍保有可观内容 (没被裁成空)', s1.textLen);
  ok(s1.textLen < 900000, '最终缓冲在 900000 以下', s1.textLen);
  /* 2026-11-12 实测发现的小不一致: 裁剪语句排在"渲染到面板"之后, 所以触发裁剪的那一轮
     面板上还留着裁剪前的全量文本(979568), 缓冲已经是 600000. 下一次轮询会把面板也截掉.
     影响有界(最多多一个 256KB 增量块)且自我修正, 但会让人看到日志顶部"突然跳一段".
     这里按**实测事实**断言这个上界, 不写成"完全一致". */
  /* 2026-11-12 整改后: 裁剪挪到了渲染之前, 面板与缓冲必须**完全一致**.
     整改前这里只能断言"面板最多到阈值+一个增量块"(实测 979565 vs 600000). */
  ok(s1.preLen === s1.textLen, '面板文本与缓冲完全一致 (裁剪在渲染之前)', s1.preLen + '/' + s1.textLen);

  /* ---------------- 2. off > size 的 rotated 回退 ----------------
     把 off 顶到文件之外(模拟"期间轮转过"), 服务端会回 rotated 并给最后一段,
     前端 spStreamPull 收到 rotated 要把本地缓冲清空, 否则会重复堆叠. */
  console.log('\n[2] off > size: rotated 回退 + 前端清空缓冲');
  const lenBefore = s1.textLen;
  await EV('(function(){SP.log.off=99999999;return 1})()');
  const r2 = await EV(`fetch('/api/log?src=out&maxKB=8&off=99999999').then(function(r){return r.json()})
    .then(function(d){return JSON.stringify({rotated:d.rotated,off:d.off,next:d.next,size:d.size,len:(d.text||"").length})})`);
  const j2 = JSON.parse(r2);
  console.log('  服务端直读: ' + r2);
  ok(j2.rotated === true, '服务端对 off>size 回 rotated:true', j2.rotated);
  ok(j2.off < j2.size, '服务端把 off 拉回文件内', j2.off + '/' + j2.size);
  ok(j2.len > 0, '回退后仍给一段文本 (不会空白)', j2.len);

  await EV('spLogPull(false).then(function(){return 1}).catch(function(){return 0})');
  await sleep(400);
  const s2 = { textLen: await EV('SP.log.text.length'), off: await EV('SP.log.off') };
  console.log('  前端: textLen=' + s2.textLen + ' off=' + s2.off);
  ok(s2.off < 99999999 && s2.off > 0, '前端 off 落回文件内 (不再粘滞在 99999999)', s2.off);
  ok(s2.textLen > 0 && s2.textLen < lenBefore, '缓冲被清空后只留最后一段 (没重复堆叠)', lenBefore + ' -> ' + s2.textLen);

  /* ---------------- 3. 5MB 档: 单次返回量是否被封住 ----------------
     托盘在 5MB 处轮转, 所以单份文件可以长到 5MB 级别.
     一次要 2MB 时服务端给 2MB, 但前端 spStreamPull 固定 maxKB=256, 页面不会被灌爆. */
  console.log('\n[3] 5MB 级大文件: maxKB 上限与单次 256KB');
  growTo(5_400_000);
  const size3 = sizeNow();
  ok(size3 > 5_000_000, '文件已到 5MB 档 (托盘轮转阈值附近)', size3);

  const r3 = JSON.parse(await EV(`fetch('/api/log?src=out&maxKB=2048').then(function(r){return r.json()})
    .then(function(d){return JSON.stringify({size:d.size,off:d.off,next:d.next,len:(d.text||"").length,more:d.more})})`));
  console.log('  maxKB=2048: ' + JSON.stringify(r3));
  ok(r3.len <= 2048 * 1024 + 4096, 'maxKB 上限 2048KB 生效 (没有整份 5MB 返回)', r3.len);
  ok(r3.len > 1024 * 1024, '要 2MB 就给到 2MB 量级 (不是被砍成 256KB)', r3.len);

  await EV('(function(){SP.log.text="";SP.log.off=0;SP.log.busy=false;return 1})()');
  await EV('spLogPull(false).then(function(){return 1}).catch(function(){return 0})');
  await sleep(300);
  const one = { textLen: await EV('SP.log.text.length'), off: await EV('SP.log.off') };
  console.log('  前端单次: ' + JSON.stringify(one));
  ok(one.textLen <= 256 * 1024 + 4096, '前端单次只拿 256KB (页面不会被 5MB 文本卡死)', one.textLen);
  ok(one.off > 0 && one.off <= size3, 'off 在文件范围内', one.off + '/' + size3);

  const OUT = path.join(os.tmpdir(), 'lanshelf-check',
    `logboundcheck-result-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });   // os.tmpdir()/lanshelf-check 可能不存在
  fs.writeFileSync(OUT, JSON.stringify({
    at: new Date().toISOString(), pass, fails, s1, j2, s2, r3, one,
  }, null, 2));
  console.log('[证据] ' + OUT);

  console.log('\n[结果] ' + pass + ' 通过 / ' + fails.length + ' 失败');
  if (fails.length) { console.log('[红条]'); fails.forEach((f) => console.log('  ' + f)); }
  done(fails.length ? 1 : 0);
} catch (e) {
  console.log('[异常] ' + String(e && e.stack || e));
  done(2);
}
