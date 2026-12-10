/* 真实转屏专项 (2026-11-11 建).
   目的: 验证 2026-11-11 那轮"720 断点跨断点一体化 clamp"(2026-12-10 起网格已铺满,
         1600 封顶撤掉)在**真 OS 旋转**下
         (而不是 CDP Emulation.setDeviceMetricsOverride 假改视口) 是否站得住:
           361(竖, <=720) -> 747(横, >720) -> 361(竖)
         每阶段读 innerWidth / clientWidth / 100vw / --card-min / --card-square /
         网格列数与卡片宽高 / 横向溢出 / 窗口化度量是否跟手 / 页面是否被重建.

   纪律 (见 MOBILE_TESTING_PLAN.md §0.5 必踩坑 6):
     * 旋转序列中**零注入**: 事前一趟装好只读记录器(resize/orientationchange/visualViewport),
       事中用 `settings put system user_rotation` 做真系统旋转, 事后才读 sessionStorage 日志 + 采样.
     * 不截图, 不 adb input tap, 不用 CDP Emulation 改视口, 不用 JS history.back().
     * 只在主页量几何; measureCardGrid(null) 自造 25 张假卡, 不依赖库里有没有真实文件.

   用法: node test/rotatecheck.mjs
   环境: emulator-5554 (Play 镜像 API35, 1264x2780 @560dpi), Via (mark.via) 已开且可调试,
         服务已起. 默认沿用 Via 当前页面的 host (http://192.168.0.150:8787/), 避免换 host 踩 §5 第 12 条.
   产物: stdout 判定表 + test/rotatecheck-output-<时间戳>.json (原始证据).
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/rotatecheck.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const DEV = 'emulator-5554';
const CDP_PORT = 9224;
const CDP_HTTP = `http://127.0.0.1:${CDP_PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'lanshelf-check', `rotatecheck-output-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });   // os.tmpdir()/lanshelf-check 可能不存在

const adb = (args) => execFileSync('adb', ['-s', DEV, ...args], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000,
});
const shell = (cmd) => {
  try { return adb(['shell', cmd]).trim(); } catch (e) { return String(e.stdout || e.message || ''); }
};

/* dumpsys 返回的是度数(mCurrentRotation=ROTATION_90), 不是 0/1/2/3 步进值;
   settings user_rotation 反过来要的是步进值. 两者别混(第一版就是混在这里超时的). */
const rotation = () => {
  const m = shell('dumpsys window | grep mCurrentRotation').match(/mCurrentRotation=ROTATION_(\d+)/);
  return m ? Number(m[1]) : null;
};
async function setRotation(deg) {
  shell('settings put system accelerometer_rotation 0');
  shell(`settings put system user_rotation ${deg / 90}`);
  for (let i = 0; i < 48; i++) {
    if (rotation() === deg) return true;
    await sleep(250);
  }
  throw new Error(`系统旋转到 ROTATION_${deg} 超时 (当前 ${rotation()})`);
}

/* ---------------- CDP 连接 (Node 22 原生 WebSocket, 零依赖) ---------------- */
class Conn {
  constructor() { this.ws = null; this.id = 0; this.pend = new Map(); this.errors = []; }
  async connect() {
    if (this.ws) { try { this.ws.close(); } catch (_) {} }
    const list = await (await fetch(`${CDP_HTTP}/json/list`)).json();
    const pages = list.filter((t) => t.type === 'page');
    const page = pages.find((t) => /:8787\//.test(t.url)) || pages.find((t) => /^http/.test(t.url)) || pages[0];
    if (!page) throw new Error(`/json/list 里没有 page target: ${JSON.stringify(list).slice(0, 300)}`);
    this.targetUrl = page.url;
    this.ws = new WebSocket(page.webSocketDebuggerUrl, { maxPayload: 16 * 1024 * 1024 });
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
      if (m.id && this.pend.has(m.id)) { const p = this.pend.get(m.id); this.pend.delete(m.id); p(m); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        this.errors.push('exception: ' + String((d && d.text) || JSON.stringify(d)).slice(0, 200));
      } else if (m.method === 'Log.entryAdded') {
        const e = m.params && m.params.entry;
        if (e && e.level === 'error') this.errors.push('log: ' + String(e.text).slice(0, 200));
      } else if (m.method === 'Runtime.consoleAPICalled') {
        if (m.params && m.params.type === 'error') {
          this.errors.push('console: ' + (m.params.args || []).map((a) => a.value || a.description || '').join(' ').slice(0, 200));
        }
      }
    });
    await this.cmd('Runtime.enable');
    await this.cmd('Log.enable');
    await this.cmd('Page.enable');
    return this.targetUrl;
  }
  cmd(method, params) {
    return new Promise((res, rej) => {
      if (!this.ws || this.ws.readyState !== 1) { rej(new Error('CDP 未连接')); return; }
      const id = ++this.id;
      const t = setTimeout(() => { this.pend.delete(id); rej(new Error('CDP 超时: ' + method)); }, 12000);
      this.pend.set(id, (m) => { clearTimeout(t); res(m.result || {}); });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  async ev(expr) {
    const r = await this.cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('页面异常: ' + String((d.exception && d.exception.description) || d.text).slice(0, 300));
    }
    return r.result ? r.result.value : undefined;
  }
  alive() { return this.ws && this.ws.readyState === 1; }
}

/* ---------------- 页面内只读记录器 ----------------
   只装监听 + 往 sessionStorage 写快照; 不点击,不导航,不改布局(100vw 探针 position:fixed
   且立刻移除). resize 用 60ms 合流, 避免旋转时地址栏动画连发几十次造成观测干扰. */
const RECORDER = `(function(){
  var KEY='ls.rotcheck.log';
  window.__rcSnap=function(ev){
    var de=document.documentElement;
    var root=getComputedStyle(de), body=getComputedStyle(document.body);
    var p=document.createElement('div');
    p.style.cssText='position:fixed;left:-99999px;top:0;width:100vw;height:1px;visibility:hidden;pointer-events:none';
    document.body.appendChild(p);
    var vw=p.getBoundingClientRect().width;
    p.remove();
    var vg=document.querySelector('#vgrid');
    return {t:Date.now(),ev:ev||'snap',
      iw:innerWidth,ih:innerHeight,cw:de.clientWidth,ch:de.clientHeight,
      vw:Math.round(vw*10)/10,
      vvw:window.visualViewport?Math.round(visualViewport.width*10)/10:null,
      dpr:devicePixelRatio,
      land:matchMedia('(orientation:landscape)').matches,
      narrow720:matchMedia('(max-width:720px)').matches,
      bodyClass:document.body.className,
      cardMin:body.getPropertyValue('--card-min').trim(),
      /* 2026-12-10 起 --grid-max 已随"网格铺满"撤掉, 这里恒为空串: 字段留着是为了
         与旧日志对拍时列宽一致, 不是断言. 真要看铺满与否去 widecheck 的那一段. */
      gridMax:root.getPropertyValue('--grid-max').trim(),
      cardSquareHost:vg?getComputedStyle(vg).getPropertyValue('--card-square').trim():null,
      cardSquareRoot:root.getPropertyValue('--card-square').trim(),
      overflowX:de.scrollWidth-de.clientWidth,
      timeOrigin:performance.timeOrigin,href:location.href};
  };
  /* 合流时**保留被合并的事件名**: 只留最后一个事件名会把同批的 resize 吞成
     "orientationchange", 进而误判成"页面没收到 resize"(第二版踩过). */
  var timer=0,pending=[];
  window.__rcPush=function(ev){
    pending.push(ev);
    clearTimeout(timer);
    timer=setTimeout(function(){
      var names=pending.slice();pending.length=0;
      try{
        var a=JSON.parse(sessionStorage.getItem(KEY)||'[]');
        a.push(window.__rcSnap(names.join('+')));
        sessionStorage.setItem(KEY,JSON.stringify(a.slice(-80)));
      }catch(_){}
    },60);
  };
  ['resize','orientationchange'].forEach(function(e){
    window.addEventListener(e,function(){window.__rcPush(e);},{passive:true});
  });
  if(window.visualViewport) visualViewport.addEventListener('resize',function(){window.__rcPush('vvresize');},{passive:true});
  window.__rcPush('install');
  return 'ok';
})()`;

/* 阶段主动采样: 记录器轻量版 + 网格几何 + 三档 clamp 的 computed 值.
   三档用临时 class 切换读 computed(不调 setViewMode, 不写 localStorage, 不触发 render), 读完还原. */
const SAMPLE = `JSON.stringify((function(){
  var s=window.__rcSnap?window.__rcSnap('phase'):{err:'recorder missing'};
  var m=null;
  try{var x=measureCardGrid(null);m={cols:x.cols,cardW:Math.round(x.cardW*10)/10,
    cardH:Math.round(x.cardH*10)/10,gap:x.gap,width:Math.round(x.width*10)/10};}
  catch(e){m={err:String(e)};}
  /* ⚠ 自定义属性是 untyped: getComputedStyle(--card-min) 只给回 "clamp(...)" 原式,
     三个视口读出来字符串一模一样, 拿它判"跨断点有没有换值"必然假阴性.
     真值得建 .grid 探针读 gridTemplateColumns 的第一条轨道(与 measureCardGrid 同口径). */
  var had=document.body.className,mins={};
  try{
    var w=(typeof mainContentWidth==='function')?mainContentWidth():document.documentElement.clientWidth;
    ['s','m','l'].forEach(function(k){
      document.body.classList.remove('grid-s','grid-m','grid-l');
      document.body.classList.add('grid-'+k);
      var pr=document.createElement('div');
      pr.className='grid';
      pr.style.cssText='position:absolute;left:-99999px;top:0;width:'+w+'px;visibility:hidden';
      for(var i=0;i<25;i++)pr.appendChild(document.createElement('div')).className='card';
      document.body.appendChild(pr);
      var tpl=getComputedStyle(pr).gridTemplateColumns;
      mins[k]={token:getComputedStyle(document.body).getPropertyValue('--card-min').trim(),
        colW:Math.round(parseFloat(tpl)*10)/10,cols:tpl.split(' ').filter(Boolean).length};
      pr.remove();
    });
  }catch(e){mins.err=String(e);}
  document.body.className=had;
  return {snap:s,grid:m,cardMinBySize:mins,
    realCards:document.querySelectorAll('#vgrid .card').length,
    stateView:(typeof state!=='undefined')?state.view:null,
    stateSize:(typeof state!=='undefined')?state.gridSize:null,
    vgMetricsW:(typeof vgMetrics!=='undefined'&&vgMetrics)?vgMetrics.width:null,
    mainW:(typeof mainContentWidth==='function')?mainContentWidth():null,
    recorder:typeof window.__rcPush};
})())`;

const readLog = (c) => c.ev("sessionStorage.getItem('ls.rotcheck.log')||'[]'").then((s) => {
  try { return JSON.parse(s); } catch (_) { return []; }
});

/* ---------------- 判定 ---------------- */
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= (tol === undefined ? 2 : tol);

const report = { startedAt: new Date().toISOString(), device: DEV, phases: {}, events: {}, errors: [], assertions: [] };
const c = new Conn();
let originalRotation = 0, originalAccel = '0', originalUrl = '', restored = false;

try {
  /* --- 0. 环境 --- */
  console.log('真实转屏专项: 361(竖) -> 747(横) -> 361(竖), 零注入 + 只读结构化数据\n');
  const origStep = Number(shell('settings get system user_rotation').trim()) || 0;
  originalRotation = origStep * 90;   // 统一成度数, 与 rotation()/setRotation() 同口径
  originalAccel = shell('settings get system accelerometer_rotation').trim() || '0';
  const pidLine = shell('ps -A | grep mark.via').split('\n').find((x) => /\bmark\.via\s*$/.test(x.trim()));
  const pid = pidLine ? pidLine.trim().split(/\s+/)[1] : null;
  if (!pid) throw new Error('mark.via 未运行');
  adb(['forward', `tcp:${CDP_PORT}`, `localabstract:webview_devtools_remote_${pid}`]);
  originalUrl = await c.connect();
  console.log(`[环境] Via pid=${pid}, 原页面=${originalUrl}, 原旋转=${originalRotation}, 自动旋转=${originalAccel}`);
  console.log(`[环境] mCurrentRotation=${rotation()}\n`);

  /* --- 1. 到主页(同 host, 不换 host), 保证在网格视图 --- */
  const base = new URL(originalUrl).origin + '/';
  await c.cmd('Page.navigate', { url: base });
  await sleep(2600);
  if (!c.alive()) await c.connect();
  const home = await c.ev("({title:document.title,href:location.href,hasGrid:typeof measureCardGrid==='function',view:(typeof state!=='undefined')?state.view:null,size:(typeof state!=='undefined')?state.gridSize:null})");
  console.log('[主页] ' + JSON.stringify(home));
  if (!home || !home.hasGrid) throw new Error('主页未就绪(measureCardGrid 不存在), 可能是登录页或导航被丢到新标签');
  if (home.view !== 'grid') {
    await c.ev("setViewMode('grid','" + (home.size || 'm') + "'); 1");
    await sleep(900);
    console.log('[主页] 原视图是 ' + home.view + ', 临时切到网格 ' + (home.size || 'm') + ' (结束时恢复)');
  }
  report.originalView = home.view;
  report.originalSize = home.size;

  /* --- 2. 事前: 装记录器 + 清日志 + 竖屏基线 --- */
  const r0 = await c.ev(RECORDER);
  if (r0 !== 'ok') throw new Error('记录器安装失败: ' + r0);
  await c.ev("sessionStorage.setItem('ls.rotcheck.log','[]'); 1");
  await setRotation(0);
  await sleep(1200);
  const A = JSON.parse(await c.ev(SAMPLE));
  let cursor = (await readLog(c)).length;   // 基线之后才起游标: 只统计 A->B 期间的事件
  report.phases.A = A;
  console.log('\n[A 竖屏基线] ' + JSON.stringify(A.snap));
  console.log('            grid=' + JSON.stringify(A.grid) + ' clamp三档=' + JSON.stringify(A.cardMinBySize)
    + ' vgMetricsW=' + A.vgMetricsW + ' mainW=' + A.mainW + ' realCards=' + A.realCards);

  /* --- 3. 事中: 真系统旋转, 期间零 CDP 注入 --- */
  await setRotation(90);
  await sleep(1400);
  if (!c.alive()) { await c.connect(); console.log('  (CDP 断过重连)'); }
  const hasRec1 = await c.ev('typeof window.__rcPush');
  if (hasRec1 !== 'function') { await c.ev(RECORDER); console.log('  (页面重建过, 记录器重装)'); }
  const logAB = (await readLog(c)).slice(cursor);
  cursor += logAB.length;
  const B = JSON.parse(await c.ev(SAMPLE));
  report.phases.B = B; report.events.AtoB = logAB;
  console.log('\n[B 横屏 747] ' + JSON.stringify(B.snap));
  console.log('            grid=' + JSON.stringify(B.grid) + ' clamp三档=' + JSON.stringify(B.cardMinBySize)
    + ' vgMetricsW=' + B.vgMetricsW + ' mainW=' + B.mainW + ' realCards=' + B.realCards);

  /* --- 4. 事中: 转回竖屏 --- */
  await setRotation(0);
  await sleep(1400);
  if (!c.alive()) { await c.connect(); console.log('  (CDP 断过重连)'); }
  const hasRec2 = await c.ev('typeof window.__rcPush');
  if (hasRec2 !== 'function') { await c.ev(RECORDER); console.log('  (页面重建过, 记录器重装)'); }
  const logBC = (await readLog(c)).slice(cursor);
  const C = JSON.parse(await c.ev(SAMPLE));
  report.phases.C = C; report.events.BtoC = logBC;
  console.log('\n[C 回竖屏] ' + JSON.stringify(C.snap));
  console.log('            grid=' + JSON.stringify(C.grid) + ' clamp三档=' + JSON.stringify(C.cardMinBySize)
    + ' vgMetricsW=' + C.vgMetricsW + ' mainW=' + C.mainW + ' realCards=' + C.realCards);

  const evNames = (arr) => arr.flatMap((x) => String(x.ev).split('+'));
  const evSummary = (arr) => {
    const seq = [], names = evNames(arr);
    arr.forEach((x) => { const k = x.iw + 'x' + x.ih; if (seq[seq.length - 1] !== k) seq.push(k); });
    return { count: arr.length, resize: names.filter((n) => n === 'resize').length,
      orientationchange: names.filter((n) => n === 'orientationchange').length,
      vvresize: names.filter((n) => n === 'vvresize').length, viewportSeq: seq,
      ev: arr.map((x) => x.ev) };
  };
  console.log('\n[事件] A->B ' + JSON.stringify(evSummary(logAB)));
  console.log('[事件] B->C ' + JSON.stringify(evSummary(logBC)));

  /* --- 5. 判定 --- */
  console.log('\n[判定]');
  const sa = A.snap, sb = B.snap, sc = C.snap;
  ok(near(sa.iw, 361, 6), 'A 竖屏视口 ≈361', sa.iw);
  ok(near(sb.iw, 747, 12), 'B 横屏视口 ≈747', sb.iw);
  ok(near(sc.iw, sa.iw, 2), 'C 回竖屏视口与基线一致', sc.iw + ' vs ' + sa.iw);
  for (const [k, s] of [['A', sa], ['B', sb], ['C', sc]]) {
    ok(near(s.cw, s.iw, 2), k + ' clientWidth === innerWidth', s.cw + ' / ' + s.iw);
    ok(near(s.vw, s.iw, 2), k + ' 100vw === innerWidth(无 vw 溢出)', s.vw + ' / ' + s.iw);
    ok(s.overflowX <= 1, k + ' 无横向溢出', s.overflowX);
    ok(near(s.vvw, s.iw, 3), k + ' visualViewport.width === innerWidth', s.vvw + ' / ' + s.iw);
  }
  ok(sa.narrow720 === true && sb.narrow720 === false && sc.narrow720 === true,
    '720 断点 真->假->真 跟着真旋转切换', [sa.narrow720, sb.narrow720, sc.narrow720].join('/'));
  ok(sa.land === false && sb.land === true && sc.land === false,
    'orientation 竖->横->竖', [sa.land, sb.land, sc.land].join('/'));
  const sizeVals = (o) => ['s', 'm', 'l'].map((k) => (o && o[k] ? o[k].colW : null)).join('/');
  ok(sizeVals(A.cardMinBySize) !== sizeVals(B.cardMinBySize),
    'B 横屏三档实际列宽跨断点换了值(clamp 生效)',
    sizeVals(A.cardMinBySize) + ' -> ' + sizeVals(B.cardMinBySize));
  ok(sizeVals(A.cardMinBySize) === sizeVals(C.cardMinBySize),
    'C 回竖屏三档实际列宽与 A 完全一致(无残留)',
    sizeVals(A.cardMinBySize) + ' / ' + sizeVals(C.cardMinBySize));
  for (const [k, p] of [['A', A], ['B', B], ['C', C]]) {
    const g = p.grid;
    ok(g && !g.err && g.cardW > 0, k + ' 网格探针量到卡片', JSON.stringify(g));
    if (g && g.cardW > 0) {
      ok(near(g.cardW, g.cardH, 1.5), k + ' 整卡仍 1:1(方卡不失真)', g.cardW + ' / ' + g.cardH);
      const sq = parseFloat(p.snap.cardSquareHost);
      ok(near(sq, g.cardW, 1.5), k + ' #vgrid --card-square === 探针列宽',
        p.snap.cardSquareHost + ' / ' + g.cardW);
    }
    ok(near(p.vgMetricsW, p.mainW, 2), k + ' 窗口化度量跟手(vgMetrics.width === mainContentWidth())',
      p.vgMetricsW + ' / ' + p.mainW);
  }
  ok(B.grid && A.grid && B.grid.cardW / A.grid.cardW < 2,
    '横屏卡片没有 4 倍暴涨(clamp 跨断点仍有效)', A.grid.cardW + ' -> ' + B.grid.cardW);
  ok(near(C.grid.cardW, A.grid.cardW, 1.5) && C.grid.cols === A.grid.cols,
    'C 回竖屏卡片宽/列数回到基线', C.grid.cardW + '/' + C.grid.cols + ' vs ' + A.grid.cardW + '/' + A.grid.cols);
  ok(sa.timeOrigin === sb.timeOrigin && sb.timeOrigin === sc.timeOrigin,
    '三阶段 timeOrigin 一致(页面未被重建/未重载)',
    [sa.timeOrigin, sb.timeOrigin, sc.timeOrigin].join(' / '));
  const nAB = new Set(evNames(logAB)), nBC = new Set(evNames(logBC));
  ok((nAB.has('resize') || nAB.has('orientationchange')) && (nBC.has('resize') || nBC.has('orientationchange')),
    '两次真旋转的视口事件都到达了页面(resize / orientationchange 至少其一)',
    [...nAB].join(',') + ' | ' + [...nBC].join(','));
  console.log('[观察] window.resize 实际到达: A->B=' + nAB.has('resize') + ', B->C=' + nBC.has('resize')
    + ' (Android WebView 可能只送 orientationchange + visualViewport.resize; 产品有 250ms 兜底重算, 见 handleViewportChange)');
  ok(c.errors.length === 0, '全程无 console/page error', JSON.stringify(c.errors.slice(0, 3)));

  /* --- 6. 环境还原 --- */
  await setRotation(originalRotation);
  shell(`settings put system accelerometer_rotation ${originalAccel}`);
  if (report.originalView && report.originalView !== 'grid') {
    await c.ev(`setViewMode('${report.originalView}','${report.originalSize || 'm'}'); 1`);
    await sleep(500);
  }
  await c.cmd('Page.navigate', { url: originalUrl });
  await sleep(900);
  const back = await c.ev("({title:document.title,href:location.href})");
  console.log('\n[还原] 旋转=' + rotation() + ', 自动旋转=' + originalAccel + ', Via 页面=' + JSON.stringify(back));
  restored = true;
  report.restored = { rotation: rotation(), accel: originalAccel, page: back };
} catch (e) {
  console.log('\nERR ' + (e && e.stack ? e.stack : e));
  report.error = String(e && e.message || e);
  if (!restored) {
    try { await setRotation(originalRotation); shell(`settings put system accelerometer_rotation ${originalAccel}`); } catch (_) {}
  }
} finally {
  report.errors = c.errors;
  report.pass = pass; report.fail = fail;
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  try { adb(['forward', '--remove', `tcp:${CDP_PORT}`]); } catch (_) {}
  try { c.ws && c.ws.close(); } catch (_) {}
  console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
  console.log('原始证据: ' + OUT);
  setTimeout(() => process.exit(fail || report.error ? 1 : 0), 300);
}
