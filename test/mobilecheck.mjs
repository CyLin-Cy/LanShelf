/* 移动端"模拟真机"检查 (2026-10-17): 用 Chrome 的设备模拟验状态卡的排版.
   为什么要它: 远程办公时没有真机, 而状态卡这类改动必须看"像素级排版"
   (卡片是否居中 / 各行是否左对齐 / 时间行位置 / 有没有重叠), 光看断言不够.

   做法: headless Chrome + Emulation.setDeviceMetricsOverride(361x614 @3.5)
         + 手机 UA + 触摸; 页面里的 /api/play/plan 与 /api/play/status 用桩拦掉,
         **不真起任何转封装任务**(不占 CPU/磁盘, 也不碰用户的片).

   用法:
     node test/mobilecheck.mjs                # 验"转封装中"
     node test/mobilecheck.mjs queue          # 验"排队中"
     BASE=http://127.0.0.1:8787/ node test/mobilecheck.mjs   # 换地址(默认本机 8787)
     DIR=某共享文件夹/某子目录 node test/mobilecheck.mjs cancel   # 想在**指定目录**里挑片时用
   产物: %TEMP%\fb-mobile-<mode>.png

   ⚠ DIR 故意没有默认值: 仓库里不许写死开发机的目录名(2026-10-21 清掉了原来那个).
   ⚠ 也不强制目录里真有"要转封装的片"(2026-10-22): /api/play/* 全被桩拦住了, 不会读真实文件,
     所以目录里找不到视频时**自己造一条夹具**(见下面 prep 里的注释; T-20261224-03 起列表不再带 native,
     按 kind==='video' 挑). 以前那种
     "找不到就报错退出"只会让换机器的人先修环境, 而不是看到排版结果.
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'mobilecheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MODE = (['cancel', 'queue', 'fail'].includes((process.argv[2] || '').trim()) ? (process.argv[2] || '').trim() : 'progress');
const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const DIR = process.env.DIR || '';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const PORT = Number(process.env.CDP_PORT || 9333);
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 7 Build/TQ3A.230805.001) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.7204.179 Mobile Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mc-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=420,760', 'about:blank',
], { stdio: 'ignore' });

let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('  OK  ' + label); } else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); } };

try {
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  // 设备模拟: 361x614 @3.5x, 手机 UA, 触摸
  await cmd('Emulation.setDeviceMetricsOverride', { width: 361, height: 614, deviceScaleFactor: 3.5, mobile: true });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA });
  await cmd('Page.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2600);

  const st = await EV(`JSON.stringify({ ok: typeof state !== 'undefined', n: (typeof state !== 'undefined' && state.items ? state.items.length : -1), href: location.href })`);
  if (!/"ok":true/.test(st)) throw new Error('页面没就绪(可能要认证/服务没起): ' + st);

  // 页面内打桩: plan + status, 不真起任务
  const prep = await EV(`(async function(){
    var out = {};
    var items = state.items || [];
    var pick = function (l) {
      var j = l.findIndex(function (e) { return e.kind === 'video' && e.rel === '待转封装.mkv'; });
      return j >= 0 ? j : l.findIndex(function (e) { return e.kind === 'video'; });
    };
    var idx = pick(items);
    if (idx < 0) { await load(${JSON.stringify(DIR)}, { fromHistory: false }); items = state.items || []; idx = pick(items); }
    /* 夹具(2026-10-22): 列表里没有"要转封装"的片时, 自己造一条塞进去.
       为什么可以造: 下面把 /api/play/plan 与 /api/play/status 整个拦成桩了, 一个字节都不会去读
       真实文件 -- 这份测试验的是状态卡的排版, 不是 ffmpeg. 以前要求 DIR 指向一个真有
       需转封装的目录, 换台机器/换个临时实例就红, 而那条红既没信息量又挡着别的改动.
       造出来的这条只要**形状对**: 灯箱按 kind 收进列表, 按 rel 拼地址, 有 ffmpeg 时由 plan 桩决定走不走转封装. */
    if (idx < 0) {
      items.push({ name: '转封装夹具.mkv', rel: '__fixture__.mkv', kind: 'video',
                   size: 6056400000, mtime: 0, dir: false });
      idx = items.length - 1;
      out.fixture = true;
    }
    /* 走不走转封装还看 state.cfg.remux(服务端探到的"有没有 ffmpeg"). 这条测试不验那个探测,
       所以按"有 ffmpeg"钉住: 否则在没装 ffmpeg 的机器上页面会去直出, 状态卡根本不出现,
       红的是环境而不是排版. */
    if (state.cfg) state.cfg.remux = true; else state.cfg = { remux: true };
    out.rel = items[idx].rel;
    var MODE = ${JSON.stringify(MODE)};
    if (!window.__origFetch) window.__origFetch = window.fetch;
    // 音轨清单(2026-10-18 第二轮): 选择屏把音轨画成**按钮**, 还能点选 -- 这里的数据要跟着形状走.
    // 三条轨故意做成"默认轨不是第 1 条"(用户报的那类片):
    //   1 中文/国语 AC-3(会被换成 AAC) - 2 中文 AAC(copy=true = 音轨无损) - 3 英语 AC-3(**默认**)
    // copy 的语义见 server.js 的 playReason; def 决定"打开时预选哪一条"(见 index.html 的 pickInitialAudio).
    var AU3 = [
      { index: 0, codec: 'ac-3', codecName: 'ac3', channels: 6, channel_layout: '5.1(side)', lang: 'zh', title: '国语', def: false, copy: false, bitRate: 640000 },
      { index: 1, codec: 'aac', codecName: 'aac', channels: 2, channel_layout: 'stereo', lang: 'zh', title: '', def: false, copy: true, bitRate: 128000 },
      { index: 2, codec: 'ac-3', codecName: 'ac3', channels: 6, channel_layout: '5.1', lang: 'en', title: '', def: true, copy: false, bitRate: 448000 },
    ];
    // 10 条那种"轨多到要滚"的片子(只给 progress 那趟的第二个相位用)
    var AU10 = AU3.concat([3, 4, 5, 6, 7, 8, 9].map(function (k) {
      return { index: k, codec: k % 2 ? 'aac' : 'ac-3', codecName: k % 2 ? 'aac' : 'ac3',
               channels: k % 2 ? 2 : 6, channel_layout: k % 2 ? 'stereo' : '5.1',
               lang: k % 2 ? 'en' : 'ja', title: '', def: false, copy: !!(k % 2) };
    }));
    var labelOf = function (t) { return t.codecName === 'ac3' ? 'AC-3' : (t.codec === 'aac' ? 'AAC' : 'TrueHD'); };
    window.fetch = function (u) {
      var s = String(u);
      if (s.indexOf('/api/play/plan') === 0) {
        var mm = /[?&]audio=(\\d+)/.exec(s);
        var ai = mm ? Number(mm[1]) : 0;
        var AUL = window.__manyAu ? AU10 : AU3;
        if (!(ai >= 0 && ai < AUL.length)) ai = 0;
        var sel0 = AUL[ai];
        return Promise.resolve(new Response(JSON.stringify({
          rel: out.rel, size: 6056400000, tier: 1, kind: 'remux', lossy: false,
          audioIdx: ai, audios: AUL,
          audio: sel0.codec, video: 'avc1', audioBad: sel0.codec !== 'aac', videoBad: false, containerBad: false,
          audioLabel: labelOf(sel0), videoLabel: 'H.264',
          ready: false, converting: MODE === 'queue', queue: MODE === 'queue' ? 1 : 0, active: MODE === 'queue' ? 1 : 0, max: 1,
          ...(MODE === 'queue' ? { waiting: true, ahead: 1, blocking: { rel: out.rel, pct: 46, stage: '音轨转 AAC', seconds: 120, speed: '18.7x' } } : {}),
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (s.indexOf('/api/play/status') === 0 || s.indexOf('/api/play/start') === 0) return Promise.resolve(new Response(JSON.stringify(MODE === 'cancel'
        ? { cancelled: true, cancelledFrom: 'page', error: '你在网页取消了这次的转封装' }
        : MODE === 'queue'
        ? { converting: true, waiting: true, ahead: 1, queue: 1, active: 1, max: 1, tier: null, stage: '排队中', pct: null, speed: '',
            blocking: { rel: out.rel, pct: 46, stage: '音轨转 AAC', seconds: 120, speed: '18.7x' } }
        : { converting: true, tier: 1, stage: '音轨转 AAC', pct: 45, speed: '18.7x', seconds: 40, queue: 0, active: 1, max: 1, waiting: false }
      ), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (s.indexOf('/api/play/cancel') === 0) return Promise.resolve(new Response('{"ok":true,"stopped":true,"cancelled":true}', { status: 200 }));
      // 顶栏"用播放器打开"按钮只在有损视频上显示(applyOpenInfo): 桩里把选中的片报成有损,
      // 让"选择屏在场时顶栏按钮仍可点"这条几何断言不依赖真实文件是否恰好有损.
      if (s.indexOf('/api/fileinfo') === 0) return Promise.resolve(new Response(JSON.stringify({
        rel: out.rel, lossy: true, audioBad: true, videoBad: false, subCount: 0, direct: '/file?rel=' + encodeURIComponent(out.rel) + '&k=x',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      return window.__origFetch.apply(this, arguments);
    };
    openViewer(items, idx);
    await new Promise(function (r) { setTimeout(r, 1300); });
    // 选择屏几何(点按钮之前量): 卡片居中 / 两颗按钮是否同一行且不溢出
    var chCard = document.querySelector('#vChoose .vc-card');
    var chRect = chCard ? (function(){ var r = chCard.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; })() : null;
    var chBtns = Array.prototype.map.call(document.querySelectorAll('#vChoose .vc-btns button'), function (b) {
      var r = b.getBoundingClientRect();
      return { t: (b.textContent || '').trim(), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), r: Math.round(r.right) };
    });
    var chEl = document.getElementById('vChoose');
    out.chooseBg = chEl ? getComputedStyle(chEl).backgroundColor : null;   // queue 模式可能压根没有这个元素(plan 直接说在转)
    // 音轨行(2026-10-18 第二轮: 一行一个**按钮**, 可点选): 量行高 / 选中态 / badge / 有没有被省略号截断
    var auRows = Array.prototype.map.call(document.querySelectorAll('#vcAudios [data-audio]'), function (b) {
      var r = b.getBoundingClientRect();
      var tb = b.querySelector('.au-t');
      var nb = b.querySelector('.au-n');
      var cs = getComputedStyle(b);
      return {
        i: Number(b.getAttribute('data-audio')),
        on: b.getAttribute('aria-pressed') === 'true',
        n: nb ? String(nb.textContent || '') : '',
        t: tb ? String(tb.textContent || '').trim() : '',
        b: Array.prototype.map.call(b.querySelectorAll('.au-b'), function (x) {
          return String(x.textContent || '').trim(); }).join('/'),
        tt: String(b.getAttribute('title') || ''),
        bh: Array.prototype.map.call(b.querySelectorAll('.au-b'), function (x) {
          return Math.round(x.getBoundingClientRect().height); }),
        h: Math.round(r.height), y: Math.round(r.top), r: Math.round(r.right),
        bg: cs.backgroundColor,
        clip: !!(tb && tb.scrollWidth > tb.clientWidth + 1),
      };
    });
    var auBox = document.getElementById('vcAudios');
    out.choose = {
      shown: !!(document.getElementById('vChoose') && document.getElementById('vChoose').classList.contains('show')),
      rect: chRect, btns: chBtns, rows: auRows,
      hasAudio: !!document.querySelector('#vChoose .vc-card.has-audio'),
      scroll: auBox ? { sh: auBox.scrollHeight, ch: auBox.clientHeight } : null,
    };
    // 左右翻页箭头也要能点(2026-10-18): 贴边的元素中心点可能落在视口外, 取点要夹进视口
    (function () {
      var probeNav = function (sel, label) {
        var el = document.querySelector(sel);
        if (!el) return { label: label, missing: true };
        var r = el.getBoundingClientRect();
        if (r.width < 1) return { label: label, hidden: true };
        var x = Math.max(2, Math.min(innerWidth - 2, Math.round(r.left + r.width / 2)));
        var y = Math.max(2, Math.min(innerHeight - 2, Math.round(r.top + r.height / 2)));
        var hit = document.elementFromPoint(x, y);
        return {
          label: label, at: { x: x, y: y },
          hitId: hit ? (hit.id || hit.className || hit.tagName) : null,
          blockedByOverlay: !!(hit && hit.closest && hit.closest("#vChoose")),
          reaches: !!(hit && (hit === el || el.contains(hit) || (hit.closest && hit.closest(sel)))),
        };
      };
      out.navPrev = probeNav("#vPrev", "翻页-左");
      out.navNext = probeNav("#vNext", "翻页-右");
    })();
    // ⚠ 2026-10-18 用户报的: 遮罩 pointer-events:auto 把顶栏/导航的点击全吃了.
    //   这里直接量"顶栏那颗按钮的中心点上, 命中的元素是不是遮罩".
    (function () {
      var hb = document.getElementById('vOpen');
      if (!hb || hb.hidden) { out.headerHit = null; return; }
      var r = hb.getBoundingClientRect();
      var hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
      out.headerHit = { blockedByOverlay: !!(hit && hit.closest && hit.closest('#vChoose')), hit: hit ? (hit.id || hit.className || hit.tagName) : null };
    })();
    if (MODE === 'fail') {
      // 失败卡: 直接调渲染原语(参数与 finalFail 一致), 不真跑一次失败.
      // ⚠ 先把选择屏收掉(2026-10-18): 真流程里失败一定发生在点完[使用]之后, 那时选择屏早就关了.
      //   不收的话截图里是一张选择屏压着失败卡, 量到的几何是对的, 但看不出这张卡长什么样.
      hideChooseDialog();
      // ⚠ 参数要和 finalFail 传的那套一致(2026-10-18): note 现在**是空的**
      //   (那句"可以再试一次/右键另存为"已按用户要求删掉), 少传一颗按钮下面那组几何也量不到.
      showViewerCard({ tone: 'fail', what: '这次没能转好', why: '转封装失败: ffmpeg 报错(测试桩)',
        note: '', btn: '再试一次', onBtn: function () {},
        alt: '回到选择', onAlt: function () {}, done: '返回列表', onDone: function () {} });
      await new Promise(function (r) { setTimeout(r, 600); });
      out.done = true; return out;
    }
    // 多轨相位(2026-10-18, 只跑 progress 那趟): 10 条轨时**只有列表滚, 按钮行钉在卡片底部**.
    // 做法: 把桩切成 10 条 -> 重开那一屏 -> 量 -> 滚到底再量一次按钮行 -> 切回 3 条.
    if (MODE === 'progress') {
      window.__manyAu = true;
      openViewer(items, idx);
      await new Promise(function (r) { setTimeout(r, 1500); });
      var mBox = document.getElementById('vcAudios');
      var mWrap = document.getElementById('vcAudioWrap');
      var mCard = document.querySelector('#vChoose .vc-card');
      var mBtns = document.querySelector('#vChoose .vc-btns');
      var cR = mCard.getBoundingClientRect(), bR = mBtns.getBoundingClientRect();
      var many = {
        rows: document.querySelectorAll('#vcAudios [data-audio]').length,
        sh: mBox ? mBox.scrollHeight : -1, ch: mBox ? mBox.clientHeight : -1,
        hasMore: !!(mWrap && mWrap.classList.contains('has-more')),
        cardBottom: Math.round(cR.bottom), vh: innerHeight,
        btnY: Math.round(bR.top), btnBottom: Math.round(bR.bottom), btnYAfter: -1, scrolled: -1,
      };
      if (mBox) { mBox.scrollTop = mBox.scrollHeight; }
      await new Promise(function (r) { setTimeout(r, 150); });
      many.scrolled = mBox ? Math.round(mBox.scrollTop) : -1;
      many.btnYAfter = Math.round(mBtns.getBoundingClientRect().top);
      // 滚到底之后, 选中那条(第 3 条)还在不在可视区里(不该被滚丢了)
      var selRow = document.querySelector('#vcAudios .au-row[aria-pressed="true"]');
      many.selVisible = !!(selRow && mBox && selRow.getBoundingClientRect().top >= mBox.getBoundingClientRect().top - 1
        && selRow.getBoundingClientRect().bottom <= mBox.getBoundingClientRect().bottom + 1);
      out.many = many;
      window.__manyAu = false;
      openViewer(items, idx);                 // 切回 3 条: 下面 progress 那条路要照原样点[使用]
      await new Promise(function (r) { setTimeout(r, 1500); });
      var back = document.querySelectorAll('#vcAudios [data-audio]');
      out.backRows = back.length;
    }
    var use = document.getElementById('vcUse');
    if (use) use.click();
    await new Promise(function (r) { setTimeout(r, 1800); });
    out.done = true;
    return out;
  })()`);
  if (!prep || !prep.done) throw new Error('准备失败: ' + JSON.stringify(prep));

  const geo = await EV(`(function(){
    var R = function (sel) { var el = document.querySelector(sel); if (!el) return null; var r = el.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), b: Math.round(r.bottom), r: Math.round(r.right) }; };
    var cancelEl = document.getElementById('vCancelled');
    var cancelShown = !!(cancelEl && cancelEl.classList.contains('show'));
    var cancelCard = cancelEl ? cancelEl.querySelector('.can-card') : null;
    var cancelRect = cancelCard ? (function(){ var r = cancelCard.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; })() : null;
    var cancelBtn = cancelEl ? cancelEl.querySelector('#vRetryRemux') : null;
    var cancelBtnRect = cancelBtn ? (function(){ var r = cancelBtn.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) }; })() : null;
    var card = document.getElementById('vStatus');
    var rows = [];
    ['sp-state','sp-stage','sp-row','sp-eta'].forEach(function (cls) {
      var el = document.querySelector('#vPct .' + cls);
      if (el) { var r = el.getBoundingClientRect(); rows.push({ cls: cls, x: Math.round(r.left), y: Math.round(r.top), b: Math.round(r.bottom), t: (el.textContent || '').trim() }); }
    });
    return JSON.stringify({
      vw: innerWidth, vh: innerHeight,
      card: card ? R('#vStatus') : null,
      pct: R('#vPct'), bar: R('#vConvert'), spin: R('#vPct .sp-spin'),
      spinAnim: (function () {
        var el = document.querySelector('#vPct .sp-spin');
        if (!el) return null;
        var cs = getComputedStyle(el);
        return { name: cs.animationName, dur: cs.animationDuration, iter: cs.animationIterationCount,
                 top: cs.borderTopColor, cls: el.className };
      })(),
      rows: rows,
      pctText: (document.getElementById('vPct') || {}).textContent || '',
      hintShown: !!(document.getElementById('vHint') && document.getElementById('vHint').classList.contains('show')),
      // 有没有"全屏半透明层"在压暗画面(2026-10-18 用户要求: 压暗不要了)
      veil: (function () {
        var bad = [];
        var all = document.querySelectorAll("#viewer *");
        for (var i = 0; i < all.length; i++) {
          var el = all[i];
          var r = el.getBoundingClientRect();
          if (r.width < innerWidth * 0.9 || r.height < innerHeight * 0.9) continue;
          var cs = getComputedStyle(el);
          var bg = cs.backgroundColor || "";
          var m = /rgba?\(([^)]+)\)/.exec(bg);
          if (!m) continue;
          var parts = m[1].split(",").map(function (x) { return Number(x); });
          var a = parts.length > 3 ? parts[3] : 1;
          if (a > 0.01) bad.push((el.id || el.className || el.tagName) + " a=" + a);
        }
        return bad;
      })(),
      cancelShown: cancelShown, cancelRect: cancelRect, cancelBtn: cancelBtnRect,
      // 第二行那两颗(2026-10-18): 回到选择 / 返回列表 -- 要量同一行,等宽,不被裁掉
      cancelFoot: (function () {
        var f = document.getElementById('vCanFoot');
        return !!(f && f.style.display !== 'none');
      })(),
      cancelSubs: Array.prototype.map.call(cancelEl ? cancelEl.querySelectorAll('.can-sub') : [], function (b) {
        var r = b.getBoundingClientRect();
        return { t: String(b.textContent || '').trim(), shown: b.style.display !== 'none',
                 x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width),
                 h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) };
      }),
      cancelText: cancelEl ? String(cancelEl.innerText || '') : '',
      cancelFailClass: !!(cancelEl && cancelEl.classList.contains('is-fail')),
      statusShown: !!(document.getElementById('vStatus') && document.getElementById('vStatus').classList.contains('show')),
    });
  })()`);
  const g = JSON.parse(geo);
  const shot = await cmd('Page.captureScreenshot', { format: 'png' });
  const png = path.join(os.tmpdir(), 'fb-mobile-' + MODE + '.png');
  fs.writeFileSync(png, Buffer.from(shot.result.data, 'base64'));

  console.log('\n视口: ' + g.vw + 'x' + g.vh + '   卡片: ' + JSON.stringify(g.card));
  console.log('各行: ' + JSON.stringify(g.rows));
  console.log('转圈: ' + JSON.stringify(g.spinAnim));
  console.log('截图: ' + png + '\n');

  ok((MODE === 'cancel' || MODE === 'fail') ? g.cancelShown === true : !!g.card, (MODE === 'cancel' || MODE === 'fail') ? '卡片(取消/失败)存在' : '状态卡存在');
  /* 三颗按钮(2026-10-18 用户定: 布局 B = 一主两小). 取消卡和失败卡共用同一套结构,
     只是主按钮文案不同(重新转封装 / 再试一次), 第二行两颗两边一样: [回到选择] [返回列表].
     ⚠ 主按钮还是 #vRetryRemux 且整宽 -- 那条"按钮接近整宽"的断言量的是它, 别把 id 挪走. */
  const subCheck = (label, want) => {
    const subs = g.cancelSubs || [];
    ok(g.cancelFoot === true && subs.length === 2, label + ': 第二行两颗按钮在场',
      JSON.stringify({ foot: g.cancelFoot, subs: subs.map((x) => x.t) }));
    if (subs.length !== 2) return;
    ok(subs[0].t === want[0] && subs[1].t === want[1], label + ': 第二行文案 ' + want.join(' / '),
      JSON.stringify(subs.map((x) => x.t)));
    ok(subs[0].y === subs[1].y && subs[0].h === subs[1].h, label + ': 两颗同一行同高(没被挤到换行)',
      JSON.stringify(subs));
    ok(Math.abs(subs[0].w - subs[1].w) <= 2, label + ': 两颗等宽', JSON.stringify(subs.map((x) => x.w)));
    ok(subs.every((x) => x.w >= 100 && x.h >= 28), label + ': 每颗够大(宽>=100 高>=28)',
      JSON.stringify(subs.map((x) => [x.w, x.h])));
    ok(g.cancelRect && subs[0].x >= g.cancelRect.x + 8 && subs[1].r <= g.cancelRect.r - 8,
      label + ': 两颗都在卡片内边距里', JSON.stringify({ card: g.cancelRect, subs }));
    ok(g.cancelRect && g.cancelRect.b <= g.vh, label + ': 卡片没超出视口底部',
      JSON.stringify({ bottom: g.cancelRect && g.cancelRect.b, vh: g.vh }));
  };
  if (MODE !== 'cancel' && MODE !== 'fail' && g.card) {
    ok(Math.abs((g.card.x + g.card.w / 2) - g.vw / 2) <= 2, '卡片水平居中', '中心=' + (g.card.x + g.card.w / 2) + ' 视口中线=' + g.vw / 2);
    ok(Math.abs((g.card.y + g.card.h / 2) - g.vh / 2) <= 8, '卡片垂直居中', '中心=' + (g.card.y + g.card.h / 2) + ' 中线=' + g.vh / 2);
    ok(g.card.x >= 0 && g.card.r <= g.vw, '卡片没超出视口', JSON.stringify(g.card));
    const inner = g.card.x + 16;
    g.rows.forEach((r) => ok(Math.abs(r.x - inner) <= 3, '行左对齐到卡片内边距(' + r.cls + ')', 'x=' + r.x + ' 期望=' + inner));
    for (let i = 1; i < g.rows.length; i++) ok(g.rows[i].y >= g.rows[i - 1].b - 1, '行间不重叠: ' + g.rows[i - 1].cls + ' -> ' + g.rows[i].cls);
  }
  ok(!g.hintShown, '说明行已移除(#vHint 不在显示状态)');
  ok(!g.veil || g.veil.length === 0, '没有任何全屏半透明层在压暗画面', JSON.stringify(g.veil));
  // ---- 选择屏几何(每趟都量, 它是转封装必经的第一屏) ----
  const ch = prep.choose || null;
  if (ch && ch.shown) {
    ok(true, '选择屏出现过(记录几何)');
    if (ch.rect) {
      ok(Math.abs((ch.rect.x + ch.rect.w / 2) - g.vw / 2) <= 2, '选择屏水平居中', JSON.stringify(ch.rect));
      ok(ch.rect.x >= 0 && ch.rect.r <= g.vw, '选择屏不超视口(横向)', JSON.stringify(ch.rect));
      ok(ch.rect.b <= g.vh, '选择屏不超视口(纵向)', 'bottom=' + ch.rect.b + ' vh=' + g.vh);
    }
    const bt = ch.btns || [];
    ok(bt.length === 2, '选择屏两颗按钮', JSON.stringify(bt.map((b) => b.t)));
    ok(prep.headerHit && prep.headerHit.blockedByOverlay === false, '选择屏在场时顶栏按钮仍可点(没被遮罩吃掉)', JSON.stringify(prep.headerHit));
    const navs = [prep.navPrev, prep.navNext].filter((x) => x && !x.missing && !x.hidden);
    ok(navs.length >= 1, '翻页箭头在场(至少一个)', JSON.stringify([prep.navPrev, prep.navNext]));
    // ⚠ 只要求"没被遮罩吃掉"; 是否被**卡片自己**挡住要看几何(卡片占了大半屏宽),
    //   那是产品取舍, 不是 bug -- 这里把两种情况分别记下来.
    navs.forEach((x) => ok(x.blockedByOverlay === false, '选择屏在场时' + x.label + '没被遮罩吃掉', JSON.stringify(x)));
    navs.forEach((x) => { if (x.reaches === false) console.log('  .. ' + x.label + ' 被卡片压住(几何重叠, 非遮罩问题): ' + JSON.stringify(x)); });
    ok(prep.chooseBg === 'rgba(0, 0, 0, 0)', '选择屏不再压暗画面(遮罩已去掉, 三张卡统一)', String(prep.chooseBg));
    // ---- 音轨按钮(2026-10-18 第二轮: 一行一个按钮, 可点选, 预选默认轨) ----
    const au = ch.rows || [];
    ok(au.length === 3, '选择屏把音轨画成 3 个按钮', JSON.stringify(au.map((l) => l.n)));
    ok(au.every((l) => /^音轨 \d+$/.test(l.n)) && au.every((l) => !/undefined|NaN|\[object/.test(l.t + l.b)),
      '音轨行形态 "音轨 N"(没有 undefined/NaN)', JSON.stringify(au.map((l) => [l.n, l.t, l.b])));
    ok(au.every((l) => l.h >= 32 && l.h <= 40), '每行 34px 左右(手机段触碰目标门槛)',
      JSON.stringify(au.map((l) => l.h)));
    ok(au.length > 0 && au.every((l) => !l.clip), '音轨行正文没被省略号截断',
      JSON.stringify(au.map((l) => ({ t: l.t, clip: l.clip }))));
    // 码率不进正文字(一行 293px 塞不下), 放行的 title: 每行都要有, 且带"音轨 N"与 kbps/Mbps
    ok(au.length > 0 && au.every((l) => /^音轨 \d+ · /.test(l.tt || '') && /(kbps|Mbps)/.test(l.tt || '')),
      '音轨行的 title 带完整说法(编码 + 码率)', JSON.stringify(au.map((l) => l.tt)));
    // 预选默认轨: 桩里第 3 条 def=true, 打开就该选中它(不是"当然是第 1 条")
    ok(ch.rows.filter((l) => l.on).length === 1 && ch.rows[2] && ch.rows[2].on,
      '打开时预选作者标的默认轨(第 3 条)', JSON.stringify(ch.rows.map((l) => ({ i: l.i, on: l.on }))));
    // 选中态是**看得见的**: 底色和别的行不一样(2px 竖条是伪元素, 量不到, 用它兜底)
    ok(ch.rows[2] && ch.rows[0] && ch.rows[2].bg !== ch.rows[0].bg,
      '选中行有可见底色(和未选中行不同)', JSON.stringify({ 选中: ch.rows[2] && ch.rows[2].bg, 未选中: ch.rows[0] && ch.rows[0].bg }));
    // badge: AAC 那条"无损", 默认那条"默认 + 转 AAC"; ⚠ 还要**一样高** -- 页面里有一条全局
    //   `.warn`(提示条, display:flex + padding), badge 类名写成裸 .warn 会被它撑成 33px
    //   (2026-10-18 实测踩过), 所以修饰类必须带前缀(au-ok / au-warn), 高度就是那条的守卫.
    ok(ch.rows[1] && /无损/.test(ch.rows[1].b) && ch.rows[2] && /默认/.test(ch.rows[2].b)
      && /转 AAC/.test(ch.rows[2].b) && /转 AAC/.test(ch.rows[0].b),
      'badge: 默认 / 无损 / 转 AAC 各就各位', JSON.stringify(ch.rows.map((l) => l.b)));
    {
      const bh = ch.rows.reduce((a, l) => a.concat(l.bh || []), []);
      ok(bh.length >= 3 && Math.max(...bh) - Math.min(...bh) <= 1 && Math.max(...bh) <= 24,
        'badge 高度一致(没被全局 .warn 撑大)', JSON.stringify({ 高: bh }));
    }
    ok(ch.hasAudio === true && ch.rect && Math.abs((ch.rect.x + ch.rect.w / 2) - g.vw / 2) <= 2,
      '有音轨列表时卡片仍居中(卡片挂 has-audio)', JSON.stringify(ch.rect));
    // 多轨相位(只 progress 那趟跑): 列表自己滚, 按钮行钉住不动
    if (prep.many) {
      const m = prep.many;
      ok(m.rows === 10, '10 条轨就有 10 个按钮', String(m.rows));
      ok(m.sh > m.ch + 40, '列表在滚(内容比可视区高)', JSON.stringify({ sh: m.sh, ch: m.ch }));
      ok(m.hasMore === true, '列表底部渐隐只在"还能往下滚"时出现', JSON.stringify({ hasMore: m.hasMore }));
      ok(m.scrolled > 0, '列表能滚到底', String(m.scrolled));
      ok(m.btnYAfter === m.btnY, '列表滚动时按钮行不动(钉在卡片底部)',
        JSON.stringify({ 滚之前: m.btnY, 滚之后: m.btnYAfter }));
      ok(m.cardBottom <= m.vh, '10 条轨时卡片仍不超视口', JSON.stringify({ bottom: m.cardBottom, vh: m.vh }));
      ok(prep.backRows === 3, '切回 3 条轨也照原样(没有残留 10 行)', String(prep.backRows));
    }
    if (bt.length === 2 && ch.rect) {
      ok(bt[0].y === bt[1].y, '两颗按钮**同一行**(没有被挤到换行)', JSON.stringify(bt));
      // ⚠ 别量"按钮右边到卡片右边": .vc-btns 右对齐, 那个数永远约 1px(假象).真正该量整行宽度.
      const rowW = bt[bt.length - 1].r - bt[0].x;
      const innerW = ch.rect.w - 32;
      ok(innerW - rowW >= 8, '按钮整行宽度 <= 卡片内宽 - 8(行宽 ' + rowW + ' / 可用 ' + innerW + ')', JSON.stringify(bt));
    }
  }
  // ---- 失败卡 ----
  if (MODE === 'fail') {
    ok(g.cancelShown === true, '失败卡出现(与取消卡共用一张)');
    ok(g.cancelRect && Math.abs((g.cancelRect.x + g.cancelRect.w / 2) - g.vw / 2) <= 2, '失败卡水平居中', JSON.stringify(g.cancelRect));
    ok(/没能转好/.test(g.cancelText), '失败卡标题', g.cancelText);
    ok(/再试一次/.test(g.cancelText), '失败卡按钮文案', g.cancelText);
    ok(/ffmpeg|转封装失败/.test(g.cancelText), '失败卡带服务端错因', g.cancelText);
    ok(g.cancelFailClass === true, '失败卡挂了 is-fail 类(图标转警示色)');
    subCheck('失败卡', ['回到选择', '返回列表']);
    if (g.cancelBtn && g.cancelRect) {
      ok(g.cancelBtn.w >= g.cancelRect.w - 34, '失败卡主按钮接近整宽', JSON.stringify(g.cancelBtn));
    }
  }
  if (MODE === 'cancel') {
    ok(g.cancelShown === true, '取消卡出现');
    ok(g.statusShown === false, '取消时状态卡已收起');
    if (g.cancelRect) {
      ok(Math.abs((g.cancelRect.x + g.cancelRect.w / 2) - g.vw / 2) <= 2, '取消卡水平居中', JSON.stringify(g.cancelRect));
      ok(g.cancelRect.x >= 0 && g.cancelRect.r <= g.vw, '取消卡没超出视口', JSON.stringify(g.cancelRect));
      ok(g.cancelRect.w <= 340, '取消卡宽度受限(不铺满)', 'w=' + g.cancelRect.w);
    }
    ok(/任务已取消/.test(g.cancelText), '取消卡标题', g.cancelText);
    ok(/你在网页取消|你在设置页取消/.test(g.cancelText), '取消卡原因(说清是谁取消的)', g.cancelText);
    ok(/已删除/.test(g.cancelText), '取消卡保证那句', g.cancelText);
    ok(/重新转封装|重新转码/.test(g.cancelText), '取消卡按钮文案', g.cancelText);
    ok(g.cancelBtn && g.cancelRect && g.cancelBtn.w >= g.cancelRect.w - 34, '按钮接近整宽(主按钮)', JSON.stringify(g.cancelBtn));
    subCheck('取消卡', ['回到选择', '我知道了']);
  }
  if (MODE === 'queue') {
    ok(/排队中/.test(g.pctText) && /第 \d+ 位/.test(g.pctText), '排队卡文案: 状态 + 位次', g.pctText);
    ok(/45%|46%/.test(g.pctText), '排队卡带阻塞者百分比', g.pctText);
    ok(g.spinAnim && g.spinAnim.dur === '1.8s' && /255, 255, 255/.test(g.spinAnim.top), '排队那颗圈: 灰 + 慢转 1.8s(和在转的蓝快区分)', JSON.stringify(g.spinAnim));
  } else if (MODE === 'progress') {
    ok(/转封装中|转码中/.test(g.pctText), '转封装卡状态行正确', g.pctText);
    ok(/转码倍速/.test(g.pctText), '阶段行带倍速', g.pctText);
    ok(/\d+%/.test(g.pctText), '有百分比', g.pctText);
    ok(/分钟/.test(g.pctText), '有时间行', g.pctText);
    ok(!!g.spin, '状态行左侧有小转圈');
    ok(g.spinAnim && g.spinAnim.dur === '0.9s', '转封装那颗圈: 0.9s 快转', JSON.stringify(g.spinAnim));
  }
  ws.close();
} catch (e) {
  fail++;
  console.log('  XX  异常: ' + e.message);
} finally {
  try { chrome.kill(); } catch (_) {}
  await sleep(300);
  console.log('\nmobilecheck(' + MODE + '): 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
  process.exit(fail ? 1 : 0);
}
