/* 设置页宽度回归(2026-10-28 建, 2026-10-31 改为"单列"判据).
   背景: 2026-10-28 曾给字幕样式 / 封面图 / 缓存与清理三页做两栏 + 1240 封顶,
   2026-10-31 用户裁决全部撤掉, 三页回与其他分区同一条 620 单列.
   所以这支测试现在钉的是"两栏真的没了":
     >=1180: 三页分区宽 620 且居中; 面板纵向排列, 每个面板都是整幅 620;
     顶栏那句"改动即时生效"已撤(2026-11-02 用户点单), 只验元素不存在;
     #spFolders 仍铺满(豁免); 表单页仍 620 居中.
     < 1180: 620 贴左(不居中), 没有任何两栏残留; 361 无横向溢出.
   例外(2026-10-31 晚点单): 管理员与远程访问页做两栏 -- 左列 通道/会话/审计,
   右列通高权限, 门槛 1440(不是 1180), 封顶 1250. 相关判据在 [2560]/[1440]/[1160] 段.
   ⚠ 起临时实例: 会写 thumbs.json(造一个旧缓存位置)与自动清理配置, 绝对不要对着正在用的实例跑.
   用法: node test/widecheck.mjs        (WPORT 8897 / W_CDP_PORT 9347 可覆盖)
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'widecheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.WPORT || 8897);
const CDP_PORT = Number(process.env.W_CDP_PORT || 9347);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};
const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 2 : tol);

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

/* 临时数据/缓存目录 + 一个"旧缓存位置". 后者让 data-acc="prev" 那块真的渲染出来,
   用来确认单列下面板顺序与整幅宽度(prev 曾经是通栏垫底, 现在应与其余面板同宽). */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-wide-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const oldDir = path.join(tmpRoot, 'oldcache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(path.join(cacheDir, '.thumbcache', 'aa'), { recursive: true });
fs.writeFileSync(path.join(cacheDir, '.thumbcache', 'aa', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg'), 'x');
fs.mkdirSync(path.join(oldDir, '.thumbcache', 'aa'), { recursive: true });
fs.writeFileSync(path.join(oldDir, '.thumbcache', 'aa', 'cccccccccccccccccccccccccccccccccccccccc.jpg'), 'x');
/* ⚠ prevDir 指向的是**上一次的 cacheDir()**, 而 cacheDir() 本身就带着 .thumbcache 这一层
   (DEFAULT_CACHE_DIR = <CACHE_ROOT>\.thumbcache). 写成父目录时 cacheStat 从父目录往下扫,
   第一层 .thumbcache 既不是分片也不是桶 -> 扫不到, prevFiles 恒为 0, 面板永远不出现. */
fs.writeFileSync(path.join(dataDir, 'thumbs.json'),
  JSON.stringify({ prevDir: path.join(oldDir, '.thumbcache') }, null, 2));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lsw-'));

let server = null, chrome = null, ws = null;
const done = (c) => {
  try { ws && ws.close(); } catch (_) {}
  try { chrome && chrome.kill(); } catch (_) {}
  try { server && server.kill(); } catch (_) {}
  setTimeout(() => process.exit(c), 400);
};

try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: dataDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { await sleep(250); try { up = (await fetch(BASE, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) {} }
  if (!up) throw new Error('服务没起来');

  /* ⚠ 别加 --hide-scrollbars: 它会把 scrollbar-gutter:stable 预留的 11px 一起消掉,
     于是"居中"量出来是偏的(可用宽多 11), 与真机对不上. */
  chrome = spawn(CHROME, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--force-device-scale-factor=1',
    '--window-size=2600,1200', 'about:blank'], { stdio: 'ignore' });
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
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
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
  const view = (w, h) => cmd('Emulation.setDeviceMetricsOverride',
    { width: w, height: h, deviceScaleFactor: 1, mobile: false });

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2200);
  /* 设置页是从首页的 [高级设置] 进去的; 直接调它的入口函数, 省掉找按钮与动画等待 */
  await EV('openSetPage(document.body)');
  await sleep(1200);

  const goto = async (sec) => {
    /* 点完回读实际显示的分区: 名不符实说明导航没切过去(后面所有断言都会跟着说谎),
       与其让下游量出 0 宽再猜, 不如在源头喊出来. */
    const r = await EV(`(function(){
      var b=document.querySelector('#spNav [data-sec="${sec}"]');
      if(!b) return 'nobtn';
      b.click();
      var on=document.querySelector('.sp-sec:not([hidden])');
      return on ? on.id : 'none';
    })()`);
    if (r && r.toLowerCase() !== ('sp' + sec).toLowerCase()) console.log('  !! goto(' + sec + ') 实际落在 ' + r);
    await sleep(700);
  };
  /* ⚠ 留白必须相对**内容框**量, 不能拿 .sp-main 的 border box 减:
     border box 的右缘已经扣掉了 padding-right 22 与 scrollbar-gutter 预留的 11,
     直接 rm.right - r.right 会把这两段算成"右侧留白". */
  const probe = (bodyId) => EV(`(function(){
    var b=document.getElementById('${bodyId}');
    var sec=b.closest('.sp-sec');
    var main=document.querySelector('.sp-main');
    var hint=document.querySelector('.sp-hint');
    var r=sec.getBoundingClientRect(), rm=main.getBoundingClientRect();
    var mc=getComputedStyle(main);
    var contentL=rm.left+parseFloat(mc.paddingLeft);
    var contentR=rm.left+main.clientWidth-parseFloat(mc.paddingRight);
    var accs=[].slice.call(b.querySelectorAll(':scope > .acc')).map(function(a){
      var q=a.getBoundingClientRect();
      return {k:a.getAttribute('data-acc'),x:Math.round(q.left*10)/10,y:Math.round(q.top*10)/10,
              w:Math.round(q.width*10)/10,h:Math.round(q.height*10)/10,
              pos:getComputedStyle(a).position};
    });
    var rh=hint?hint.getBoundingClientRect():null;
    var top=document.querySelector('.sp-top');
    var topR=top?top.getBoundingClientRect().right-parseFloat(getComputedStyle(top).paddingRight):null;
    return JSON.stringify({
      vw:innerWidth, navW:Math.round(document.querySelector('.sp-nav').getBoundingClientRect().width),
      mainW:Math.round(rm.width), contentW:Math.round((contentR-contentL)*10)/10,
      secW:Math.round(r.width*10)/10, secX:Math.round(r.left*10)/10,
      secHidden:sec.hidden, secId:sec.id,
      gapL:Math.round((r.left-contentL)*10)/10, gapR:Math.round((contentR-r.right)*10)/10,
      display:getComputedStyle(b).display,
      cols:getComputedStyle(b).gridTemplateColumns,
      bodyH:Math.round(b.getBoundingClientRect().height*10)/10,
      accs:accs,
      hintR:rh?Math.round(rh.right*10)/10:null,
      contentR:Math.round(contentR*10)/10,
      topR:topR===null?null:Math.round(topR*10)/10,
      overflowX:document.documentElement.scrollWidth-innerWidth
    });
  })()`).then(JSON.parse);

  /* 字幕样式没有 xxxBody 容器, 单独量它的外壳与两个分组 */
  const probeCue = () => EV(`(function(){
    var sec=document.getElementById('spCue');
    var grid=sec.querySelector('.cue-grid');
    var ctl=sec.querySelector('.cue-ctl');
    var r=sec.getBoundingClientRect();
    return JSON.stringify({
      secW:Math.round(r.width*10)/10,
      gridDisplay:getComputedStyle(grid).display,
      ctlHeight:Math.round(ctl.getBoundingClientRect().height*10)/10,
      overflowX:document.documentElement.scrollWidth-innerWidth
    });
  })()`).then(JSON.parse);

  const stacked = (accs) => accs.every((a, i) => i === 0
    ? true : a.y >= accs[i - 1].y + accs[i - 1].h - 2);

  /* ---------- 2560: 单列 620 居中 ---------- */
  console.log('\n[2560] 三页回 620 单列');
  await view(2560, 1200); await sleep(400);
  await goto('cache');
  let c = await probe('spCacheBody');
  ok(c.secW === 620, '缓存分区宽 620(不再是 1240)', c.secW);
  ok(near(c.gapL, c.gapR, 2), '缓存分区居中(两侧留白相等)', c.gapL + '/' + c.gapR);
  ok(c.display === 'block', '缓存容器回 block(没有 grid)', c.display);
  ok(c.accs.every((a) => near(a.w, 620, 2)), '每个面板都是整幅 620', c.accs.map((a) => a.w).join('/'));
  ok(c.accs.every((a) => near(a.x, c.secX, 2)), '面板左缘对齐分区', c.accs.map((a) => a.x).join('/'));
  ok(stacked(c.accs), '面板纵向排列(没有并排)', c.accs.map((a) => a.k + '@' + a.y).join(' '));
  /* 缓存页面板数: 2026-12-13 起是 5 块 -- 新增了"视频缓存上限"(Q1 第 15 版).
     顺序: place, prev, occupy, cap, auto. prev 是条件渲染的(只在旧位置有缓存时出现),
     这条跑的是有 prev 的那种场景. */
  ok(c.accs.length === 5, '五块面板都在(含 prev 与 cap)', c.accs.map((a) => a.k).join(','));
  /* 顶栏那句"改动即时生效" 2026-11-02 用户点单撤了: 元素不存在即通过.
     (旧判据是"hint 贴右", 元素没了之后 hintR 恒 null.) */
  ok(c.hintR === null, '顶栏提示已撤(元素不存在)', String(c.hintR));

  await goto('thumb');
  const t = await probe('spThumbBody');
  ok(t.secW === 620, '封面图分区宽 620', t.secW);
  ok(t.display === 'block', '封面图容器回 block(两栏已撤)', t.display);
  ok(t.accs.length === 5 && t.accs.every((a) => near(a.w, 620, 2)), '五个面板各占整幅 620 (含拆出的 Sharp)',
    t.accs.map((a) => a.w).join('/'));
  ok(stacked(t.accs), '封面图面板纵向排列', t.accs.map((a) => a.k + '@' + a.y).join(' '));

  await goto('cue');
  const cu = await probeCue();
  ok(cu.secW === 620, '字幕样式分区宽 620', cu.secW);
  ok(cu.gridDisplay === 'block', '.cue-grid 回 block(520 + 自适应两栏已撤)', cu.gridDisplay);
  ok(cu.ctlHeight < 340, '控件组不再固定 390 高(跟着内容走)', cu.ctlHeight);

  await goto('play');
  const pl2 = await probe('spPlayBody');
  ok(pl2.secW === 620, '表单分区仍是 620', pl2.secW);
  ok(near(pl2.gapL, pl2.gapR, 2), '表单分区居中(不再贴左)', pl2.gapL + '/' + pl2.gapR);

  await goto('folders');
  const fd = await probe('spFoldersBody');
  ok(near(fd.secW, fd.contentW, 1), '共享文件夹铺满主区(豁免)', fd.secW + ' vs ' + fd.contentW);

  /* ---------- [2560] 管理员与远程访问两栏(2026-10-31 晚点单) ---------- */
  console.log('\n[2560] 管理页两栏');
  await goto('admin');
  let ad = await probe('spAdminBody');
  const byK = (k) => ad.accs.find((a) => a.k === k);
  ok(ad.display === 'grid', '管理容器是 grid(两栏开着)', ad.display);
  ok(ad.cols.split(' ').length === 2, '两列', ad.cols);
  ok(ad.secW === 1250, '分区宽 1250(= 620 * 2 + 10, 不随视口拉宽)', ad.secW);
  ok(near(ad.gapL, ad.gapR, 2), '分区居中', ad.gapL + '/' + ad.gapR);
  const chan = byK('chan'), perms = byK('perms'), sess = byK('sess'), audit = byK('audit');
  ok(chan && perms && sess && audit, '四块面板都在', ad.accs.map((a) => a.k).join(','));
  ok(near(chan.w, 620, 2) && near(perms.w, 620, 2) && near(sess.w, 620, 2) && near(audit.w, 620, 2),
    '四块面板各占整列 620', [chan.w, perms.w, sess.w, audit.w].join('/'));
  ok(near(chan.x, ad.secX, 2) && near(sess.x, ad.secX, 2) && near(audit.x, ad.secX, 2)
    && near(perms.x, ad.secX + 630, 2),
    '左列 通道/会话/审计, 权限在右列(左缘 = 分区 + 620 + 10)',
    [chan.x, sess.x, audit.x, perms.x].join('/'));
  ok(near(sess.y, chan.y + chan.h + 10, 2) && near(audit.y, sess.y + sess.h + 10, 2),
    '左列三块缝恒定 10(权限块脱离行耦合的证人)',
    (sess.y - chan.y - chan.h) + '/' + (audit.y - sess.y - sess.h));
  ok(perms.pos === 'absolute', '权限块绝对定位(不把 129px 高差摊进左列行高)', perms.pos);
  ok(near(perms.y, chan.y, 2), '权限块与左列顶对齐', perms.y + ' vs ' + chan.y);
  /* 两栏连带: 审计[全屏 文本区]的覆盖层 (2026-11-12 改成 fixed 整屏, 不再以 .sp-main 为基准).
     仍要钉 spAdminBody 的 position: relative 不会把定位基准抢走(CSS 里 auditbig 时还原 static) --
     这条是两栏档的连带风险, 留着它. 几何改成"整屏覆盖": 四边都贴视口, 0 空位. */
  await EV('document.querySelector(".sp-main").scrollTop=600'); await sleep(200);
  await EV('(function(){var b=document.querySelector(\'[data-acc="audit"] button[data-a="au-big"]\');b.click();})()');
  await sleep(600);
  const big = await EV(`(function(){
    var box=document.getElementById('spAuditBox');
    var r=box.getBoundingClientRect();
    return JSON.stringify({pos:getComputedStyle(document.getElementById('spAdminBody')).position,
      dx:Math.round(r.left), dy:Math.round(r.top),
      dw:Math.round(innerWidth-r.right), dh:Math.round(innerHeight-r.bottom),
      h:Math.round(r.height), ih:innerHeight});
  })()`).then(JSON.parse);
  ok(big.pos === 'static', '全屏态 spAdminBody 回 static(不被它的 relative 抢基准)', big.pos);
  ok(near(big.dx, 0, 2) && near(big.dy, 0, 2) && near(big.dw, 0, 2) && near(big.dh, 0, 2)
    && near(big.h, big.ih, 2),
    '审计全屏整屏覆盖视口(四边 0 空位)', big.dx + '/' + big.dy + '/' + big.dw + '/' + big.dh);
  await EV('(function(){var b=document.querySelector(\'[data-acc="audit"] button[data-a="au-big"]\');b.click();})()');
  await sleep(400);

  /* ---------- 1440: 仍是 620 居中(管理页例外: 两栏门槛就在这里) ---------- */
  console.log('\n[1440] 单列 620 居中 / 管理页两栏开');
  await view(1440, 1000); await sleep(400);
  await goto('cache');
  c = await probe('spCacheBody');
  ok(c.secW === 620 && near(c.gapL, c.gapR, 2), '1440 仍是 620 居中', c.secW + ' / ' + c.gapL);
  ok(c.display === 'block', '1440 容器仍 block', c.display);
  /* 管理页在 1440 刚过门槛: 每列 (1133-10)/2 = 561.5, 比 620 窄 58.5, 项名还读得全.
     2026-11-02 侧栏 184 -> 252 (卡片磁贴), 内容区跟着窄 68, 这两个数是一起改的. */
  await goto('admin');
  ad = await probe('spAdminBody');
  ok(ad.display === 'grid' && ad.cols.split(' ').length === 2, '1440 管理页两栏开(门槛不虚高)',
    ad.display + ' / ' + ad.cols);
  ok(near(ad.secW, 1133, 2), '分区取满内容宽(封顶 1250 还没够到)', ad.secW);
  ok(ad.accs.filter((a) => a.k !== 'perms').every((a) => near(a.w, 561.5, 2)),
    '左列面板宽 561.5', ad.accs.map((a) => a.w).join('/'));
  /* 切回缓存: 后面 [1160] [361] 暗色段都不再 goto, 直接探针 --
     这条隐含约定(停在缓存页)被 [1440] 的管理页探测打破过一次, 实测三处量到 hidden 的 0 宽. */
  await goto('cache');

  /* ---------- 1160: 断点以下, 贴左 ---------- */
  console.log('\n[1160] 断点以下');
  await view(1160, 1000); await sleep(400);
  c = await probe('spCacheBody');
  ok(c.display === 'block', '缓存容器 block', c.display);
  ok(c.secW === 620, '缓存分区宽 620', c.secW);
  ok(near(c.gapL, 0, 2), '1160 时贴左不居中', c.gapL);
  /* 1160 < 1440: 管理页两栏必须没开 -- 558 的列宽会把权限项名挤进省略号 */
  await goto('admin');
  ad = await probe('spAdminBody');
  ok(ad.display === 'block', '1160 管理页仍是单列(两栏没开)', ad.display);
  ok(ad.accs.every((a) => near(a.w, 620, 2)), '面板都是整幅 620', ad.accs.map((a) => a.w).join('/'));
  /* 同 [1440] 末尾那条: [361] 与暗色段都直接探针缓存分区, 这里把"停在缓存页"还回去 */
  await goto('cache');

  /* ---------- 361: 手机 ---------- */
  console.log('\n[361] 手机档');
  await view(361, 780); await sleep(500);
  c = await probe('spCacheBody');
  ok(c.display === 'block', '手机档缓存仍是单列', c.display);
  ok(c.overflowX <= 0, '没有横向溢出', c.overflowX);
  ok(c.accs.every((a) => a.w <= 361), '面板不超出视口', c.accs.map((a) => a.w).join('/'));

  /* ---------- 暗色不改变布局 ---------- */
  console.log('\n[2560 暗色]');
  await view(2560, 1200); await sleep(300);
  await EV('document.documentElement.setAttribute("data-theme","dark")');
  await sleep(400);
  c = await probe('spCacheBody');
  ok(c.display === 'block' && c.secW === 620, '暗色下单列与 620 都还在', c.display + ' / ' + c.secW);
  await EV('document.documentElement.removeAttribute("data-theme")');

  /* ---------- 网格铺满 / 720 断点 ----------
     2026-11-11 收的护栏原先钉"2560 宽网格容器封顶 1600px"; 2026-12-10 该上限按用户要求
     撤掉(三处共用的 --grid-max), 判据跟着翻面: 容器必须**铺满**内容区, 而"卡片别被视口
     拉成巨卡"改由 --card-min 的 clamp 上限承担(大号档 360).
     ⚠ 卡片实际列宽会略大于 --card-min: 它是 minmax 的**下限**, 1fr 再把取整余量摊给每列,
     所以 2560 下 360 档量出来约 401((2517 - 5x22) / 6). 这里钉的是"别离谱", 不是"等于 360".
     ⚠ 临时实例可能一个文件都没有 -> 主页没有 #vgrid 真节点, 所以 .vgrid 用探针量,
     不去 getElementById (第一版就是这么假红的). */
  console.log('\n[网格 铺满 / 720 断点]');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2200);
  await EV("setViewMode('grid','l'); 1");
  await sleep(600);
  const gm = async (w) => {
    await view(w, 900); await sleep(340);
    return JSON.parse(await EV(`(function(){
      var m=measureCardGrid(null);
      var p=document.createElement('div');p.className='grid';
      p.style.cssText='position:absolute;left:-99999px;top:0;width:'+mainContentWidth()+'px;visibility:hidden';
      document.body.appendChild(p);
      var pw=Math.round(p.getBoundingClientRect().width);p.remove();
      var v=document.createElement('div');v.className='vgrid';
      v.style.cssText='position:absolute;left:-99999px;top:0;width:'+mainContentWidth()+'px;visibility:hidden';
      document.body.appendChild(v);
      var vmax=getComputedStyle(v).maxWidth;
      var vw=Math.round(v.getBoundingClientRect().width);v.remove();
      return JSON.stringify({win:innerWidth,probeW:pw,mainW:Math.round(mainContentWidth()),
        vgMaxW:vmax,vgW:vw,
        cols:m.cols,cardW:Math.round(m.cardW*10)/10,cardH:Math.round(m.cardH*10)/10});})()`));
  };
  const g2560 = await gm(2560);
  /* 铺满: 探针宽度应当就是 #main 内容区宽度, 且明显越过旧上限 1600.
     留 2px 余量 -- clientWidth 与 getBoundingClientRect 的取整口径差 1 是常态. */
  ok(g2560.probeW > 1600 && near(g2560.probeW, g2560.mainW, 2),
    '2560 宽: 网格容器铺满内容区(不再封顶 1600px)', JSON.stringify(g2560));
  ok(g2560.vgMaxW === 'none' && g2560.vgW === g2560.probeW,
    '2560 宽: 窗口化宿主 .vgrid 也铺满(与 .grid 同宽, 没有 max-width)',
    g2560.vgMaxW + ' / ' + g2560.vgW + ' vs ' + g2560.probeW);
  ok(g2560.cardW < 360 * 1.25,
    '2560 宽: 卡片列宽仍贴着 --card-min 档位(360 档的取整余量内, 没被视口拉成巨卡)',
    g2560.cardW + ' / cols=' + g2560.cols);
  ok(Math.abs(g2560.cardW - g2560.cardH) < 1.5,
    '2560 宽: 探针量出的整卡仍是 1:1(铺满没让探针与真卡片错位)',
    g2560.cardW + ' / ' + g2560.cardH);
  const g720 = await gm(720), g721 = await gm(721);
  ok(g720.cardW > 0 && g721.cardW / g720.cardW < 2,
    '720 -> 721 卡片不再 4 倍暴涨(只剩列数锯齿)',
    g720.cardW + ' -> ' + g721.cardW);
  await view(361, 780); await sleep(340);
  for (const [sz, want] of [['s', 4], ['m', 3], ['l', 2]]) {
    await EV("setViewMode('grid','" + sz + "'); 1");
    await sleep(420);
    const cols = await EV('measureCardGrid(null).cols');
    ok(cols === want, '361 手机档 ' + sz + ' 仍是 ' + want + ' 列', String(cols));
  }

  console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
  done(fail ? 1 : 0);
} catch (e) {
  console.log('ERR', e.message);
  done(1);
}
