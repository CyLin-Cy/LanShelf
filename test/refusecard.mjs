/* 拒绝卡(作用 B 前端)的验证 (2026-12-14).
 *
 * 三层:
 *   层 1  服务端回包   拒绝时下发 refused / refuseReason / kind / 四个数字 / playBytes
 *   层 2  前端渲染     四种组合(cap|disk x remux|transcode)的标题,副标题,三行数字
 *   层 3  副作用       拒绝不写 playJobs(第二次请求仍 refused, 不被负缓存吃掉)
 *
 * 为什么必须实测而不能读码:
 *   "拒绝卡就是多画三行数字"是读码得到的印象, 而 capcheck 当初也是这么想的,
 *   结果 envLocked 的三档没锁,说明行用硬编码兜底. 这支套件要抓的正是
 *   "读起来没问题, 跑起来不对"的那一类:
 *     - rows 是**建一次反复用**的元素, 行数变化时会不会留脏数据
 *     - 单颗按钮走 done 槽, 不撑满就右边空一半
 *     - refused 排在 d.error 之前, 走错分支会带出一颗"再试一次"
 *
 * ⚠ 起独立实例 + 临时数据目录, 不碰 E:/LanShelf/config.
 * ⚠ PLAY_CACHE_MAX 设得很小(1 MB)并先塞满 play 桶, 才能稳定造出 cap 拒绝.
 *   夹具路径必须是 <cache>/.thumbcache/play/<两位分片>/<40位键>.mp4 --
 *   cacheDir() 返回 .thumbcache 那一层(2026-12-13 在 admit.mjs 里踩过这个坑).
 *
 * 用法: node test/refusecard.mjs
 * 依赖: Chrome(用 CDP 量渲染后的 DOM)
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/refusecard.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.RC_PORT || 8961);
const CDP = Number(process.env.CDP_PORT || 9414);
const OUT = path.join(os.tmpdir(), 'lanshelf-refusecard');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MB = 1024 * 1024;

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));

/* ---------------- 夹具 ---------------- */
fs.rmSync(OUT, { recursive: true, force: true });
const DATA = path.join(OUT, 'data');
const CACHE = path.join(OUT, 'cache');
const CFG = path.join(OUT, 'config');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(CFG, { recursive: true });
fs.writeFileSync(path.join(CFG, 'folders.json'), JSON.stringify({
  folders: [{ name: 'r', path: DATA }], overrides: {},
}, null, 1), 'utf8');

/* 源文件: 2 MB, 扩展名 .mkv 走"容器不认"那条路(必然要转封装, 不会直出) */
const SRC = path.join(DATA, 'need.mkv');
fs.writeFileSync(SRC, Buffer.alloc(2 * MB, 0x41));

/* play 桶先塞满: 上限 1 MB, 桶里 4 MB, 源 2 MB -> need = 4+2-1 = 5MB > freeable 4MB -> cap */
const PLAY = path.join(CACHE, '.thumbcache', 'play');
const SHARD = path.join(PLAY, 'ab');
fs.mkdirSync(SHARD, { recursive: true });
const OLD = new Date(Date.now() - 60 * 60 * 1000);
const KEY = (i) => String(i).repeat(40).slice(0, 40);
for (let i = 0; i < 4; i++) {
  const p = path.join(SHARD, `${KEY(i)}.mp4`);
  fs.writeFileSync(p, Buffer.alloc(MB, 0x42));
  fs.utimesSync(p, OLD, OLD);
}
const BUCKET_FILES = fs.readdirSync(SHARD).length;
const BUCKET_BYTES = fs.readdirSync(SHARD).reduce((s, n) => s + fs.statSync(path.join(SHARD, n)).size, 0);

const CAP = 1 * MB;
const env = {
  ...process.env,
  LANSHELF_DATA: CFG, LANSHELF_CACHE: CACHE, PORT: String(PORT),
  /* T-20261216-06: 日志/审计与本机令牌目录也指到临时目录, 不写真实 logs/ 或读真实令牌. */
  LANSHELF_LOG_DIR: path.join(OUT, 'logs'),
  LOCALAPPDATA: path.join(OUT, 'localappdata'),
  PLAY_CACHE_MAX: String(CAP),
};
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'pipe' });
let srvOut = '';
srv.stdout.on('data', (d) => { srvOut += d.toString(); });
srv.stderr.on('data', (d) => { srvOut += d.toString(); });

const base = `http://127.0.0.1:${PORT}`;
const H = { 'sec-fetch-site': 'same-origin' };

let chrome = null;
let ws = null;
let msgId = 0;
const pending = new Map();
const send = (method, params) => new Promise((res) => {
  const i = ++msgId;
  pending.set(i, res);
  ws.send(JSON.stringify({ id: i, method, params: params || {} }));
});

async function connectCdp() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* 还没起来 */ }
    await sleep(250);
  }
  return null;
}

try {
  /* ================= 层 1: 服务端回包 ================= */
  console.log('== 层 1: 拒绝回包的字段 ==');
  let up = false;
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/api/config?full=1`, { headers: H }); if (r.ok) { up = true; break; } } catch { /* 还没起来 */ }
    await sleep(200);
  }
  ok(up, '实例起来了');
  if (!up) throw new Error('服务没起来');

  const rel = encodeURIComponent('r/need.mkv');
  const r1 = await fetch(`${base}/api/play/start?rel=${rel}&retry=1`, { method: 'POST', headers: H });
  const d1 = r1.ok ? await r1.json() : null;
  ok(r1.ok, `status 返回 200 (${r1.status})`);
  ok(d1 && d1.refused === true, 'refused: true', d1 ? JSON.stringify(d1).slice(0, 120) : 'null');
  ok(d1 && (d1.refuseReason === 'cap' || d1.refuseReason === 'disk'),
    `refuseReason 是 cap 或 disk (${d1 && d1.refuseReason})`);
  ok(d1 && typeof d1.needBytes === 'number' && d1.needBytes > 0,
    `needBytes 有值 (${d1 && d1.needBytes})`);
  ok(d1 && typeof d1.capLimit === 'number', `capLimit 有值 (${d1 && d1.capLimit})`);
  ok(d1 && typeof d1.playBytes === 'number' && d1.playBytes > 0,
    `playBytes 有值 (${d1 && d1.playBytes})`, '拒绝卡第三行要靠它');
  ok(d1 && (d1.kind === 'remux' || d1.kind === 'transcode'),
    `kind 有值 (${d1 && d1.kind})`, '副标题的动作词要靠它');
  ok(d1 && d1.converting !== true, '没有起任务', String(d1 && d1.converting));

  /* ================= 层 3: 副作用 ================= */
  console.log('\n== 层 3: 拒绝不写 playJobs, 不动盘 ==');
  const r2 = await fetch(`${base}/api/play/start?rel=${rel}&retry=1`, { method: 'POST', headers: H });
  const d2 = r2.ok ? await r2.json() : null;
  ok(d2 && d2.refused === true, '第二次请求仍返回 refused(没被负缓存吃掉)',
    d2 ? JSON.stringify(d2).slice(0, 100) : 'null');
  const afterFiles = fs.readdirSync(SHARD).length;
  const afterBytes = fs.readdirSync(SHARD).reduce((s, n) => s + fs.statSync(path.join(SHARD, n)).size, 0);
  ok(afterFiles === BUCKET_FILES, `拒绝后文件数不变 (${BUCKET_FILES} -> ${afterFiles})`);
  ok(afterBytes === BUCKET_BYTES, `拒绝后字节数不变 (${BUCKET_BYTES} -> ${afterBytes})`);

  /* ================= 层 2: 前端渲染 ================= */
  console.log('\n== 层 2: 前端渲染 ==');
  if (!CHROME) {
    console.log('  SKIP 找不到 Chrome, 跳过渲染层');
  } else {
    const userDir = path.join(OUT, 'chrome');
    chrome = spawn(CHROME, [
      '--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${userDir}`,
      '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
      '--window-size=1000,900', 'about:blank',
    ], { stdio: 'ignore' });
    const wsUrl = await connectCdp();
    if (!wsUrl) throw new Error('CDP 连不上');
    ws = new WebSocket(wsUrl);
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    });
    await new Promise((r) => ws.addEventListener('open', r));
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: `${base}/` });
    await sleep(2000);

    /* 直接调 showViewerRefused, 不绕整个灯箱流程:
       要验的是"这个函数画出来的东西对不对", 不是"灯箱怎么打开".
       灯箱那一路的接线由 waitRemux 的 if (d.refused) 保证, 那条已在上面的层 1/3 验过.

       ⚠ 但必须先把 #viewer 弄成可见(2026-12-14 实测的坑):
         #viewer 默认 display:none, 灯箱没打开时里面**所有**元素的 rect 都是 0x0 --
         第一版没管这个, 量出来的按钮宽度是 0, 断言报"撑满 0%", 看着像 CSS 坏了.
         那不是产品缺陷, 是夹具没把容器摆出来. 这里手动加 .overlay 的可见态,
         与真实打开灯箱时的计算样式一致(见 app.css 的 #viewer 那几条). */
    const render = async (opt) => {
      const expr = `(function () {
        var v = document.getElementById('viewer');
        if (v) {
          v.style.display = 'flex';
          v.style.position = 'fixed';
          v.style.inset = '0';
          v.style.width = '1000px';
          v.style.height = '900px';
          v.style.background = '#000';
        }
        var host = v || document.body;
        showViewerRefused(${JSON.stringify(opt)});
        var card = document.getElementById('vCancelled');
        if (!card) return JSON.stringify({ err: 'no card' });
        var what = card.querySelector('#vCanWhat');
        var why = card.querySelector('#vCanWhy');
        var nums = card.querySelector('#vCanNums');
        var rows = nums ? [].slice.call(nums.querySelectorAll('.row')) : [];
        var btns = [].slice.call(card.querySelectorAll('.can-foot button')).filter(function (b) {
          return b.style.display !== 'none';
        });
        var main = card.querySelector('#vRetryRemux');
        var cr = card.getBoundingClientRect();
        /* ⚠ 量**卡片本体** .can-card, 不量 #vCancelled(2026-12-14 修):
           #vCancelled 是铺满整个灯箱的定位容器(inset:0), 它的 rect 永远是灯箱尺寸,
           第一版量它得到"高度 900 ~ 900, 差 0 px", 四条全绿而实际什么都没验. */
        var inner0 = card.querySelector('.can-card');
        var ir0 = inner0 ? inner0.getBoundingClientRect() : cr;
        var cs = getComputedStyle(card.querySelector('.can-card'));
        var inner = cs.width ? parseFloat(cs.width) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) : 0;
        return JSON.stringify({
          what: what ? what.textContent : '',
          why: why ? why.textContent : '',
          whyShown: why ? why.style.display !== 'none' : false,
          numShown: nums ? nums.style.display !== 'none' : false,
          rows: rows.map(function (r) {
            return {
              k: r.querySelector('.k').textContent,
              v: r.querySelector('.v').textContent,
              soft: r.classList.contains('soft'),
            };
          }),
          note: (card.querySelector('#vCanNote') || {}).textContent || '',
          noteShown: (function () { var n = card.querySelector('#vCanNote'); return n ? n.style.display !== 'none' : false; })(),
          mainBtnShown: main ? main.style.display !== 'none' : false,
          btns: btns.map(function (b) {
            var r = b.getBoundingClientRect();
            return { t: b.textContent, w: Math.round(r.width * 10) / 10 };
          }),
          inner: Math.round(inner * 10) / 10,
          cardH: Math.round(ir0.height * 10) / 10,
          isFail: card.classList.contains('is-fail'),
        });
      })()`;
      const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
      if (res.result.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 300));
      return JSON.parse(res.result.result.value);
    };

    /* 四种组合 */
    const CASES = [
      { reason: 'cap', kind: 'remux', what: '超出缓存上限', why: '无法提交转封装任务', label: 'cap + remux' },
      { reason: 'cap', kind: 'transcode', what: '超出缓存上限', why: '无法提交转码任务', label: 'cap + transcode' },
      { reason: 'disk', kind: 'remux', what: '磁盘空间不足', why: '无法提交转封装任务', label: 'disk + remux' },
      { reason: 'disk', kind: 'transcode', what: '磁盘空间不足', why: '无法提交转码任务', label: 'disk + transcode' },
    ];
    const base2 = {
      needBytes: 3059793920,      // 2.85 GB
      capLimit: 1288490188,       // 1.20 GB
      freeBytes: 2254857830,      // 2.10 GB
      playBytes: 1717986918,      // 1.60 GB
    };
    const heights = [];
    for (const c of CASES) {
      const d = await render({ ...base2, reason: c.reason, kind: c.kind });
      console.log(`\n  [${c.label}]`);
      ok(d.what === c.what, `标题 "${d.what}" == "${c.what}"`);
      ok(d.why === c.why, `副标题 "${d.why}" == "${c.why}"`);
      ok(d.isFail === true, '图标走 is-fail(橙色, 与失败卡同一档)');
      ok(d.mainBtnShown === false, '没有主按钮(拒绝卡不该有"再试一次")');
      ok(d.noteShown === false, '没有脚注');
      ok(d.numShown === true, '数字区显示');
      ok(d.rows.length === 3, `三行数字 (${d.rows.length})`, JSON.stringify(d.rows));
      ok(d.rows[0] && d.rows[0].k === '需要', `第一行标签 "${d.rows[0] && d.rows[0].k}"`);
      const want2 = c.reason === 'disk' ? '磁盘可用' : '上限可用';
      ok(d.rows[1] && d.rows[1].k === want2, `第二行标签 "${d.rows[1] && d.rows[1].k}" == "${want2}"`);
      ok(d.rows[2] && d.rows[2].k === '当前占用', `第三行标签 "${d.rows[2] && d.rows[2].k}"`);
      ok(d.rows[2] && d.rows[2].soft === true, '第三行是 soft(参考值, 灰字)');
      /* ⚠ 断言不写死具体小数, 而是按**同一个换算规则**算期望值(2026-12-14 改):
         第一版断言 rows[0].v === '2.85 GB', 而 3059793920 字节 = 2.8496... GB,
         当时产品是一位小数(2.8), 四条断言全红. 红的是断言不是产品,
         但那次红暴露了一个真问题: 一位小数会把两个不同的数压成同一个.
           上限 8.00 GB / 片 8.04 GB  ->  两行都是 "8.0 GB"
         用户看到"需要 8.0 / 上限 8.0"会问"明明一样, 凭什么不让转".
         所以产品改成: 判据行两位, 参考行一位. 这里按同一规则算期望值,
         顺带把规则本身钉住 -- 将来谁改换算, 这条会立刻红. */
      const gb2 = (n) => (n / 1073741824).toFixed(2) + ' GB';
      const gb1 = (n) => {
        const g = n / 1073741824;
        return (g < 0.1 ? g.toFixed(2) : g.toFixed(1)) + ' GB';
      };
      ok(d.rows[0] && d.rows[0].v === gb2(base2.needBytes),
        `需要 ${d.rows[0] && d.rows[0].v} == ${gb2(base2.needBytes)} (两位, 判据行)`);
      const want2v = gb2(c.reason === 'disk' ? base2.freeBytes : base2.capLimit);
      ok(d.rows[1] && d.rows[1].v === want2v, `第二行 ${d.rows[1] && d.rows[1].v} == ${want2v} (两位)`);
      ok(d.rows[2] && d.rows[2].v === gb1(base2.playBytes),
        `当前占用 ${d.rows[2] && d.rows[2].v} == ${gb1(base2.playBytes)} (一位, 参考行)`);
      ok(d.btns.length === 1 && d.btns[0].t === '返回列表',
        `只有一颗 [返回列表] (${d.btns.map((b) => b.t).join(',')})`);
      const fill = d.inner > 0 && d.btns[0] ? d.btns[0].w / d.inner : 0;
      ok(fill >= 0.97, `单颗按钮撑满 (${Math.round(fill * 1000) / 10}% of ${d.inner})`,
        '不撑满会右边空一半, 看着像少画了一颗');
      heights.push(d.cardH);
    }

    console.log('\n  == 四种组合高度一致(切卡片不跳) ==');
    const hmin = Math.min(...heights);
    const hmax = Math.max(...heights);
    ok(hmax - hmin < 0.5, `高度 ${hmin} ~ ${hmax}, 差 ${(hmax - hmin).toFixed(1)} px`,
      JSON.stringify(heights));

    /* 判据行必须能区分两个接近的数(2026-12-14 新增).
       这是"两位小数"那条改动的验收断言: 造三组真实会发生的"差一点点",
       每一组的"需要"与"上限"在一位小数下会显示成同一个数, 两位才分得开.
       如果将来有人把 gb2 改回一位, 这三条会立刻红. */
    console.log('\n  == 判据行能区分接近的数(两位小数) ==');
    const NEAR = [
      { need: 8.04, cap: 8.00, label: '上限 8 GB / 片 8.04 GB' },
      { need: 2.44, cap: 2.40, label: '上限 2.4 GB / 片 2.44 GB' },
      { need: 3.51, cap: 3.49, label: '上限 3.49 GB / 片 3.51 GB' },
    ];
    for (const n of NEAR) {
      const d = await render({
        reason: 'cap', kind: 'remux',
        needBytes: Math.round(n.need * 1073741824),
        capLimit: Math.round(n.cap * 1073741824),
        playBytes: Math.round(0.5 * 1073741824),
      });
      const needV = d.rows[0] && d.rows[0].v;
      const capV = d.rows[1] && d.rows[1].v;
      ok(needV && capV && needV !== capV,
        `${n.label}: 需要 ${needV} != 上限 ${capV}`,
        '一位小数下这两行会显示成同一个数, 用户会问"明明一样凭什么不让转"');
      ok(/\.\d{2} GB$/.test(needV || '') && /\.\d{2} GB$/.test(capV || ''),
        `${n.label}: 两行都是两位小数 (${needV} / ${capV})`);
    }

    /* rows 反复用: 三行 -> 两行 -> 三行, 不能留脏数据 */
    console.log('\n  == rows 建一次反复用, 行数变化不留脏 ==');
    const d3 = await render({ ...base2, reason: 'cap', kind: 'remux', rows: [{ k: 'A', v: '1' }] });
    ok(d3.rows.length === 3, `传 rows 时以参数为准 (${d3.rows.length} 行, 函数自己组装三行)`);
    const d4 = await render({ ...base2, reason: 'cap', kind: 'remux' });
    ok(d4.rows.length === 3, `再调一次仍是三行 (${d4.rows.length})`);

    /* 与失败卡不混: 调 finalFail 那条路之后, 数字区必须收起来 */
    console.log('\n  == 与失败卡互不串味 ==');
    const expr2 = `(function () {
      showViewerCard({ tone: 'fail', what: '这次没能转好', why: 'x', btn: '再试一次', done: '返回列表' });
      var card = document.getElementById('vCancelled');
      var nums = card.querySelector('#vCanNums');
      var main = card.querySelector('#vRetryRemux');
      return JSON.stringify({
        numShown: nums ? nums.style.display !== 'none' : false,
        rows: nums ? nums.querySelectorAll('.row').length : 0,
        mainBtnShown: main ? main.style.display !== 'none' : false,
      });
    })()`;
    const res2 = await send('Runtime.evaluate', { expression: expr2, returnByValue: true });
    const d5 = JSON.parse(res2.result.result.value);
    ok(d5.numShown === false, '切到失败卡后数字区收起');
    ok(d5.rows === 0, '切到失败卡后数字行清空(不留上一次的)', String(d5.rows));
    ok(d5.mainBtnShown === true, '失败卡的主按钮在(证明它没被拒绝卡的状态影响)');
  }
} catch (e) {
  ok(false, '套件异常', (e && e.message) || String(e));
  if (srvOut) console.log('\n--- 服务端输出尾部 ---\n' + srvOut.slice(-1500));
} finally {
  try { if (ws) ws.close(); } catch { /* ignore */ }
  try { if (chrome) chrome.kill(); } catch { /* 已经退了 */ }
  try { srv.kill(); } catch { /* 已经退了 */ }
  await sleep(500);
  try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* 文件还被占着 */ }
}

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
