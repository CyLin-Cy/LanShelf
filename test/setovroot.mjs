/* 共享文件夹分区内的目录浏览 + 上边界检查 (2026-10-22 晚重写).

   背景: 这一分区自己就是一个目录浏览器(原来靠 #spGov 浮层, 那个浮层已经删了).
   点根卡片进这棵树, 面包屑回退, 右键(手机长按)出菜单, 底部操作条改"当前这一层".
   2026-10-22 深定案后"添加"走[添加文件夹...]浮层(spAddOvl), 磁盘树只存在于浮层里.

   这支专门验七件容易悄悄坏掉的事:
     - 上边界: 在 B 的树里必须走不出去. 卡片走不出去, 但 spBrowseLoad 必须自己也拦 --
       面包屑的 data-jump 和以后任何一处直接调用都要经过它.
     - 归属: 在 B 的树里加的规则必须落成 b/onlyb, 不能算到 A 头上.
     - 改名: 根改名后覆盖表第一段要跟着改, 否则规则变成"找不到对应文件夹".
     - 身份: 磁盘树里的普通目录有"设为共享文件夹", 配置树里没有(不会重复加根).
     - 角标: 已经设过权限的目录, 在树里要能一眼看出来.
     - 入口: [+ 添加文件夹] 只在配置清单层(2026-10-23). 树里没有, 回清单要回来 --
       它的输出只落进清单, 站在树里点它等于"提交成功但看不见".
     - 浮层出口: 返回键/Esc/点遮罩都不退出添加浮层(2026-10-24 定案), 唯一出口是[取消].

   ⚠ 全程在临时数据目录里跑(LANSHELF_DATA), 不碰真实的 folders.json.

   用法: node test/setovroot.mjs
   产物: %TEMP%\lanshelf-ov\ov-*.png
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'setovroot.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
/* 2026-11-13: 默认服务端口 8793 -> 8893. 8793 会被 Android 模拟器
   (qemu-system-x86_64.exe)以 Bound 状态占住, 自起服务直接 EADDRINUSE,
   表象是"测试服务没起来", 跟被测代码一点关系没有, 排查还特别费劲.
   8893 已核: 项目内无任何脚本引用, 当时也无监听. 仍可用 OPORT 覆盖. */
const PORT = Number(process.env.OPORT || 8893);
const CDP_PORT = Number(process.env.CDP_PORT || 9336);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'lanshelf-ov');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

// ---- 两个根, 各自一个子目录, 且彼此不包含: 这样"选到别的根"才看得出来 ----
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-ov-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const RA = path.join(tmpRoot, 'drive', 'A');
const RB = path.join(tmpRoot, 'drive', 'B');
fs.mkdirSync(path.join(RA, 'sub1'), { recursive: true });
fs.mkdirSync(path.join(RA, 'sub2'), { recursive: true });
fs.mkdirSync(path.join(RB, 'onlyB'), { recursive: true });
// drive 下面再放一个'谁都不是'的普通目录: 磁盘树里只有它该出"设为共享文件夹".
fs.mkdirSync(path.join(tmpRoot, 'drive', 'plain'), { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'A', path: RA }, { name: 'B', path: RB }],
  overrides: {},
}, null, 2), 'utf8');

let server = null, chrome = null;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-ovchrome-'));

try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      LANSHELF_DATA: dataDir,
      LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: dataDir,
      SEARCH_ENGINE: 'index',
      SHARP_DISABLE: '1',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await sleep(250);
  try { const r = await fetch(BASE, { headers: { 'Sec-Fetch-Site': 'same-origin' } }); up = r.ok; } catch (_) {}
  }
  if (!up) throw new Error('测试服务没起来');

  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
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
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 300));
    }
    return d.result ? d.result.value : undefined;
  };
  const text = (sel) => EV(`((document.querySelector(${JSON.stringify(sel)})||{}).innerText||'')`);
  const click = (sel) => EV(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true;})()`);
  /* 进目录要**双击**(2026-10-22 晚改的资源管理器语义: 单击 = 只选中, 双击 = 进入).
     卡片是 div[role=button], 浏览器不会替合成 dblclick, 所以这里显式派发
     click(负责选中) + dblclick(负责进入), 与真实手势等价. */
  const dbl = (sel) => EV(`(function(){
    var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false;
    e.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    e.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
    return true;})()`);
  const shot = async (name) => {
    const r = await cmd('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  const submitAsk = () => EV(`document.getElementById('spAskForm').requestSubmit()`);
  /* 按目录名找卡: 拿 data-path 的最后一段和名字比.
     ⚠ 不要用属性选择器 `data-path$="\名字"` -- CSS 里 `\A` 是码位转义(U+000A),
       名字叫 A 的目录永远匹配不到, 而只有 \onlyB 这种"反斜杠后面不是十六进制"的才碰巧能用. */
  const cellExpr = (nm) => `(function(){
    var all=[].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcard[data-a="into"]'));
    var b=all.filter(function(c){
      var p=String(c.dataset.path||'').replace(/[\\\\/]+$/,'');
      var i=Math.max(p.lastIndexOf('\\\\'),p.lastIndexOf('/'));
      return p.slice(i+1).toLowerCase()===${JSON.stringify(String(nm).toLowerCase())};
    })[0];`;
  const cellEnter = (nm) => EV(cellExpr(nm) + ` if(!b) return false;
    b.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    b.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
    return true; })()`);
  // 2026-10-22 晚起底部操作条撤了: "现在站在哪"看 SP.browse(根路径)与面包屑.
  const browseRoot = () => EV(`SP.browse ? String(SP.browse.rootPath).toLowerCase() : ''`);
  const crumbCount = () => EV('document.querySelectorAll("#spCrumbs button").length');
  const menuClick = (a) => EV(`(function(){var b=document.querySelector('.sp-menu[data-sp] button[data-a="${a}"]'); if(!b) return false; b.click(); return true;})()`);
  /* 某张卡上的角标: 左上名单 + 右下身份("已共享"/没有) + 右下规则数.
     2026-11-01 晚改款: "独立权限"小签撤了 -- 有独立名单的格子改由 [N 条规则] 角标承担
     (自己那条独立名单也算一条, 见 spOvScope 方案 B), sp-fthumb-bd 只剩"已共享". */
  const cardTag = async (nm) => {
    const r = await EV(cellExpr(nm) + ` if(!b) return null;
      var t=b.querySelector('.sp-fthumb .tag'); var d=b.querySelector('.sp-fthumb-bd');
      var g=b.querySelector('.sp-fthumb .badge');
      return JSON.stringify({tag:t?t.textContent.trim():'', bd:d?d.textContent.trim():'',
        bdg:g?g.textContent.trim():''}); })()`);
    return r ? JSON.parse(r) : {};
  };
  // 右键某一格. 返回 true = 菜单弹出来了.
  const rightCell = async (nm) => {
    const box = await EV(cellExpr(nm) + ` if(!b) return null; b.scrollIntoView({block:'center'});
      var r=b.getBoundingClientRect();
      return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});
    })()`);
    if (!box) return false;
    const m = JSON.parse(box);
    await sleep(150);
    await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: m.x, y: m.y, button: 'right', clickCount: 1, buttons: 2 });
    await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: m.x, y: m.y, button: 'right', clickCount: 1, buttons: 0 });
    await sleep(350);
    return EV('!!document.querySelector(".sp-menu[data-sp]")');
  };
  const menuText = () => EV(`(function(){var m=document.querySelector('.sp-menu[data-sp]'); return m?m.innerText.replace(/\\n/g,'|'):'';})()`);
  const menuClose = () => EV(`(function(){var m=document.querySelector('.sp-menu[data-sp]'); if(m) m.remove(); return true;})()`);

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];addEventListener("error",function(e){__errs.push(String(e.message||e.error));});'
      + 'addEventListener("unhandledrejection",function(e){__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cmd('Page.navigate', { url: BASE });
  await sleep(2200);

  await EV('openSetPage(document.body)');
  await sleep(900);
  await click('#spNav [data-sec="folders"]');
  await sleep(800);

  // ---- 1. 配置清单层: 两张卡, 点 B 进树 ----
  ok(await EV('document.querySelectorAll("#spFoldersBody .sp-fcell").length === 2'), '两个根各一张卡');
  ok(await dbl('#spFoldersBody .sp-fcell:nth-child(2) .sp-fcard'), '双击 B 的卡片进树');
  await sleep(1000);
  const crumb1 = await text('#spCrumbs');
  ok(crumb1.indexOf('共享文件夹') >= 0 && crumb1.indexOf('B') >= 0, '面包屑: 共享文件夹 > B', crumb1);
  ok(String(await browseRoot()).toLowerCase() === String(RB).toLowerCase(), '起点是 B(不是 folders[0])', await browseRoot());
  const names = await EV(`JSON.stringify([].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell .sp-fmeta .name')).map(function(e){return e.textContent.trim();}))`);
  ok(names === JSON.stringify(['onlyB']), '只列出 B 里的子目录(看不到 A 的 sub1/sub2)', names);
  ok(await crumbCount() === 2, '面包屑两段: 首段 + 根段');
  /* ---- 1b. [+ 添加文件夹] 只在配置清单层(2026-10-23 定案) ----
     判据是"动作的输出在哪一层". 新根只会出现在清单里, 而 spAddSubmit 提交后既不退树也不
     跳转 -- 站在子目录里给这颗按钮, 用户点完只看到一颗 toast, 眼前这一层毫无变化, 会读成
     "没加上". 所以进了树它就必须消失; 回到清单它必须回来(否则功能等于丢了一个入口). */
  ok(await EV('!document.querySelector("#spFoldersAdd [data-a=\\"add\\"]")'),
    '进了树: 标题行没有 [+ 添加文件夹]');
  ok(await EV('document.getElementById("spFoldersAdd").innerHTML.trim() === ""'),
    '空盒子不留占位(.sp-sechd-act:empty 收掉)');

  // ---- 2. 上边界: 直接调 spBrowseLoad 跳到别的根, 必须被拒而且列表不变 ----
  // 卡片只列根里面的目录, 所以越界的真实入口不是点击, 而是"面包屑 data-jump / 别的代码调用".
  // 闸就在 spBrowseLoad 里(发请求之前), 这里直接钉它.
  await EV(`(function(){ spBrowseLoad(${JSON.stringify(RA)}); return true; })()`);
  await sleep(900);
  ok(String(await browseRoot()).toLowerCase() === String(RB).toLowerCase(), '越界请求被拒, 仍停在 B', await browseRoot());
  const names2 = await EV(`JSON.stringify([].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell .sp-fmeta .name')).map(function(e){return e.textContent.trim();}))`);
  ok(names2 === JSON.stringify(['onlyB']), '越界被拒后列表没变', names2);

  // ---- 3. 面包屑回退 ----
  ok(await cellEnter('onlyB'), '进 onlyB');
  await sleep(900);
  ok(await crumbCount() === 3, '进子目录后面包屑变成三段');
  // 点根段(第二颗)回根
  await EV('document.querySelectorAll("#spCrumbs button")[1].click()');
  await sleep(900);
  ok(String(await browseRoot()).toLowerCase() === String(RB).toLowerCase(), '点面包屑根段回到 B');
  // 点首段回配置清单
  await EV('document.querySelector("#spCrumbs button[data-home]").click()');
  await sleep(700);
  ok(await EV('!document.querySelector("#spCrumbs")'), '点首段回到配置清单层');
  ok(await EV('!!document.querySelector("#spFoldersAdd [data-a=\\"add\\"]")'),
    '回到清单层: [+ 添加文件夹] 回来了(树里藏掉不等于删入口)');
  await shot('ov-roots-exit');

  // ---- 4. 在 onlyB 这一层单独设成"仅本机" ----
  // 2026-10-22 晚: 底部操作条撤了, 权限在**上一层**的卡片菜单里改(和根清单同一个姿势).
  ok(await dbl('#spFoldersBody .sp-fcell:nth-child(2) .sp-fcard'), '再双击进 B 的树');
  await sleep(900);
  ok(await cellEnter('onlyB'), '进 onlyB');
  await sleep(900);
  ok(await EV("(function(){var b=document.querySelectorAll('#spFoldersBody #spCrumbs button[data-jump]');return b.length>=2?(b[b.length-2].click(),true):false;})()"),
    '回上一层(权限在上一层改)');
  await sleep(900);
  ok(await rightCell('onlyB'), '右键 onlyB 弹菜单');
  ok((await menuText()).indexOf('可见用户') >= 0 && (await menuText()).indexOf('恢复默认设置') < 0,
    '没设过规则时菜单只有"可见用户", 没有"恢复默认设置"', await menuText());
  // 2026-10-23 定案: 隐藏是可逆的([显示隐藏] 开着右键就能恢复), 红字只给不可逆那一条
  ok(await EV('(function(){var b=document.querySelector(".sp-menu[data-sp] button[data-a=\\"hide\\"]");return !!b && !b.classList.contains("dgr");})()'),
    '"隐藏文件夹"出现在普通目录菜单里, 且不是红字');
  ok(await menuClick('hereperm'), '点"可见用户..."');
  await sleep(500);
  ok(await EV('!document.getElementById("spAsk").hidden'), '弹出权限对话框');
  // 对话框的起点是"现在实际生效的那份"(继承来的), 不是空白
  // 2026-10-24 对话框重做: 档位在 #spUSeg 的 data-cur 上(seg+chip 取代 radio+checkbox)
  ok(await EV(`document.querySelector('#spUSeg').dataset.cur === 'all'`),
    '没设过规则时对话框以继承来的名单为起点(所有人可见)');
  await EV(`document.querySelector('#spUSeg button[data-v=local]').click()`);
  await submitAsk();
  await sleep(1200);
  // 卡片上的角标立即反映: 左上名单 + 右下 [1 条规则](自己那条独立名单就算一条, 方案 B)
  const ot = await cardTag('onlyB');
  ok(ot.tag === '仅本机' && ot.bdg === '1 条规则' && ot.bd === '',
    '保存后卡片角标 = 仅本机 + [1 条规则](独立权限小签已撤, 计数接棒)', JSON.stringify(ot));

  // 落盘
  const disk = JSON.parse(fs.readFileSync(path.join(dataDir, 'folders.json'), 'utf8'));
  const keys = Object.keys(disk.overrides || {});
  ok(keys.length === 1 && keys[0].toLowerCase() === 'b/onlyb', '落盘 key 是 b/onlyb', JSON.stringify(keys));
  ok(Array.isArray(disk.overrides[keys[0]].users) && !disk.overrides[keys[0]].users.length,
    '落盘 users: [](仅本机)', JSON.stringify(disk.overrides));

  // ---- 5. 已设规则的目录在卡片上要有角标 ----
  // 角标画在"列出 onlyB 的那一层"(B 的网格里); 第 4 步改完权限人就站在 B, 不用再动.
  // 2026-11-01 晚: 角标是 [N 条规则](.badge), 不再是"独立权限"(.sp-fthumb-bd).
  ok(await EV('!!document.querySelector("#spFoldersBody .sp-fthumb .badge")'),
    '带独立名单的目录在卡片上有 [N 条规则] 角标');
  const bdCell = await EV(`(function(){
    var c=document.querySelector('#spFoldersBody .sp-fcell .sp-fthumb .badge');
    return c? (c.closest('.sp-fcell').dataset.path||'') : '';
  })()`);
  ok(String(bdCell).toLowerCase().endsWith('onlyb'), '角标画在 onlyB 上', bdCell);
  await shot('ov-badge');

  // ---- 6. 右键菜单按身份拼 ----
  ok(await rightCell('onlyB'), '右键 onlyB 弹出菜单');
  const mt1 = await menuText();
  ok(mt1.indexOf('可见用户') >= 0 && mt1.indexOf('恢复默认设置') >= 0, '已设规则的菜单: 可见用户 / 恢复默认设置', mt1);
  ok((await menuClose()) === true, '关菜单');
  // 现在站在 B 的根上, 点首段"共享文件夹"(🏠)应该回配置清单(而不是退到盘符)
  ok(await click('#spFoldersBody .sp-crumbs button[data-home="1"]'), '在根上点首段🏠回配置清单');
  await sleep(800);
  ok(await EV('!document.querySelector("#spCrumbs")'), '站在根上时"↑ 上级"回配置清单');

  // ---- 7. 根上的改名 ----
  // 配置清单层 -> 右键 B 的卡 -> 改显示名
  const bCardBox = await EV(`(function(){
    var c=[].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell'))[1];
    if(!c) return null; var b=c.querySelector('.sp-fcard');
    var r=b.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});
  })()`);
  if (bCardBox) {
    const m = JSON.parse(bCardBox);
    await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: m.x, y: m.y, button: 'right', clickCount: 1, buttons: 2 });
    await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: m.x, y: m.y, button: 'right', clickCount: 1, buttons: 0 });
    await sleep(350);
    ok(await EV('!!document.querySelector(".sp-menu[data-sp]")'), '配置清单层右键根卡弹出菜单');
    const mt = await menuText();
    ok(mt.indexOf('重命名') >= 0 && mt.indexOf('上移') >= 0, '根的菜单: 重命名 / 可见用户 / 上移下移 / 移除', mt);
    await EV(`(function(){var b=document.querySelector('.sp-menu[data-sp] button[data-a="ren"]'); if(b) b.click(); return true;})()`);
    await sleep(500);
    await EV(`document.getElementById('spf_name').value='B2'`);
    await submitAsk();
    await sleep(1000);
    // 覆盖表第一段必须跟着改名, 否则这条规则就成了"找不到对应文件夹的规则"
    const disk2 = JSON.parse(fs.readFileSync(path.join(dataDir, 'folders.json'), 'utf8'));
    const keys2 = Object.keys(disk2.overrides || {});
    ok(keys2.length === 1 && keys2[0].toLowerCase() === 'b2/onlyb', '改名后覆盖表的 key 跟着改成 b2/onlyb',
      JSON.stringify(keys2));
  }

  // ---- 8. 添加浮层(2026-10-22 深定案): 磁盘树进了浮层, 斜纹=已加入, 批量提交 ----
  ok(await click('#spFoldersAdd [data-a="add"]'), '点"添加文件夹..."');
  /* 等卡片出现, 而不是死等 1200ms(2026-11-16): 盘符层第一次列举要起一次
     powershell 读卷标, 冷启动常超过 1.2 秒 -- 死等会把"慢"误判成"没列出来".
     轮询最多 6 秒, 超时仍按失败报. */
  const drives = (async () => {
    for (let i = 0; i < 30; i++) {
      const n = await EV('document.querySelectorAll("#spAddBody .sp-fcell").length');
      if (n >= 1) return n;
      await sleep(200);
    }
    return 0;
  })();
  ok(await EV('!document.getElementById("spAddOvl").hidden'), '浮层打开');
  const crumbDisk = await text('#spAddBody .sp-crumbs');
  // 2026-10-28 用户点单: 添加浮层根段文案 "这台电脑" -> "🏠 此电脑"(与选目录换壳同批), 断言跟着反转
  ok(crumbDisk.indexOf('🏠 此电脑') >= 0, '浮层面包屑有"🏠 此电脑"', crumbDisk);
  ok((await drives) >= 1, '列出盘符', await drives);
  await shot('ov-add-dlg');

  // ---- 8b. 目录逐级回退仍由返回键负责(2026-11-07 清理旧连点退出方案后) ----
  // 旧方案里"返回键永不退出浮层 / 点遮罩与 Esc 都不关 / 唯一出口是[取消]"那一组
  // 断言随旧连点退出方案一起删除. 这里只钉住不能搞混的产品语义: 树内返回 = 回上一层,
  // 浮层不关; 终点层(盘符层)的一击退出由即将落地的全新双击返回守卫接管.
  // 用 spAddGo 压一条真实层条目(不是 spAddLoad 深跳), 才是用户真实点进目录的路径.
  await EV(`(function(){ spAddGo(${JSON.stringify(path.join(tmpRoot, 'drive'))}); return true; })()`);
  await sleep(1000);
  ok((await text('#spAddBody .sp-crumbs')).indexOf('drive') >= 0, '树内: 进到 drive 层');
  ok(await EV('(function(){history.back();return true;})()'), '树内按浏览器返回');
  await sleep(700);
  ok(await EV('!document.getElementById("spAddOvl").hidden'), '树内返回: 浮层不关');
  ok((await text('#spAddBody .sp-crumbs')).indexOf('🏠 此电脑') >= 0, '树内返回: 回到盘符层');
  ok(await click('#spAddOvl [data-aa="cancel"]'), '点底栏[取消]');
  await sleep(600);
  ok(await EV('document.getElementById("spAddOvl").hidden'), '[取消] 关掉浮层');
  ok(await click('#spFoldersAdd [data-a="add"]'), '重开浮层继续后面段落');
  await sleep(1200);
  ok(await EV('!document.getElementById("spAddOvl").hidden'), '浮层重开');

  // 逐层点进 %TEMP% 要六七次, 直接调 spAddLoad 跳到 drive 目录(浮层内的合法入口)
  await EV(`(function(){ spAddLoad(${JSON.stringify(path.join(tmpRoot, 'drive'))}); return true; })()`);
  await sleep(1000);
  ok((await text('#spAddBody .sp-crumbs')).indexOf('drive') >= 0, '浮层面包屑到 drive');
  // 斜纹口径 = 这一项本身是根(spRootAt), 不是"在某根内部": A/B 斜纹, plain 不斜
  const joinedN = await EV('document.querySelectorAll("#spAddBody .sp-fthumb.joined").length');
  ok(joinedN === 2, 'A/B 已加入(斜纹), plain 不是', joinedN);
  ok(await EV(`(function(){var cs=document.querySelectorAll('#spAddBody .sp-fcell');for(var i=0;i<cs.length;i++){if(cs[i].dataset.path.slice(-6)==='\\\\plain'){cs[i].querySelector('[data-acell]').click();return true;}}return false;})()`), '选中 plain');
  await sleep(400);
  ok((await text('#spAddN')).indexOf('1') >= 0, '已选 1 个', await text('#spAddN'));
  // 提交: 默认显示名取目录末段, 不逐个问
  await click('#spAddOvl [data-aa="submit"]');
  await sleep(1300);
  ok(await EV('document.getElementById("spAddOvl").hidden'), '提交后浮层关闭');
  ok(await EV(`(SP.cfg.folders||[]).some(function(f){return f.path.slice(-6)==='\\\\plain';})`) === true, 'plain 已加入配置');
  // 收尾: 把 plain 移回去, 别让清单变成 3 张卡影响后面段落的假设
  {
    const delOk = await EV(`(async function(){
      var fs2=(SP.cfg.folders||[]).slice();
      var i=fs2.findIndex(function(f){return f.path.slice(-6)==='\\\\plain';});
      if(i<0) return false;
      fs2.splice(i,1);
      return await spSaveFolders(fs2, null);
    })()`);
    ok(delOk === true, '收尾: 移除 plain 根');
  }

  // ---- 9. A 的树里给 sub1 设"所有人可见": 不再落规则(空覆盖整改, 2026-10-24) ----
  // 2026-10-22 晚: sub1 的名单在 A 这一层它的卡上改, 不用先进去.
  // 2026-10-24 定案反转: 选回"所有人可见"= 删覆盖/不落规则, 与"跟着上一层"同义 --
  // {} 空规则只会让角标 +1, 弹窗多一条要手动 ↺ 的死规则, 没有存在价值.
  ok(await dbl('#spFoldersBody .sp-fcell:nth-child(1) .sp-fcard'), '双击进 A 的树');
  await sleep(1000);
  ok(await rightCell('sub1'), '右键 sub1 弹菜单');
  ok(await menuClick('hereperm'), '点"可见用户..."');
  await sleep(500);
  await EV(`document.querySelector('#spUSeg button[data-v=all]').click()`);
  await submitAsk();
  await sleep(1200);
  const st = await cardTag('sub1');
  ok(st.tag === '所有人可见' && !st.bd, 'sub1 卡角标只有名单, 没有"独立权限"(没落空规则)', JSON.stringify(st));
  const disk9 = JSON.parse(fs.readFileSync(path.join(dataDir, 'folders.json'), 'utf8'));
  ok(!Object.keys(disk9.overrides || {}).some((k) => k.toLowerCase() === 'a/sub1'),
    '"所有人可见"保存后 overrides 里没有 a/sub1', JSON.stringify(disk9.overrides));
  await shot('ov-A');

  // ---- 10. 弹窗里的 ↺ 直接撤掉一条规则(原"标签上的 x"流程, 2026-10-24 标签移除后走这里) ----
  // 夹具: 第 9 步定案后对话框落不出空规则, 这条 a/sub1 用保存接口直接写(仅本机是真实档).
  await EV(`(async function(){
    var ov=Object.assign({},SP.cfg.overrides||{});
    ov['a/sub1']={users:[]};
    return await spSaveOverrides(ov, null);
  })()`);
  await sleep(800);
  // 回清单层(第 10 步起都在清单验): 规则 a/sub1 的角标挂在根 A 的卡上
  await EV('document.querySelector("#spCrumbs button[data-home]").click()');
  await sleep(700);
  await EV(`document.querySelector('#spFoldersBody .sp-fcard .badge').click()`);
  await sleep(400);
  await click('.sp-menu[data-ov] [data-a="ovmenuundo"]');
  await sleep(400);
  await click('#spAskOk');
  await sleep(1000);
  const t2 = await text('#spFoldersBody');
  ok(t2.toLowerCase().indexOf('sub1') < 0, '弹窗里的 ↺ 撤掉了 A/sub1', t2.slice(0, 300));
  ok(fs.existsSync(path.join(dataDir, 'folders.json')), 'folders.json 还在');

  // ---- 11. 复制路径: 清单层的根格子没有 data-path, 路径要从 folders[idx] 回落 ----
  const copyPath = await EV(`(function(){
    var b=document.querySelector('#spFoldersBody [data-a="more"][data-i="0"]');
    if(!b) return 'no-more';
    b.click();
    var c=document.querySelector('.sp-menu[data-sp] button[data-a="copy"]');
    return c ? String(c.dataset.path||'') : 'no-copy';
  })()`);
  const rootPath0 = await EV('String((SP.cfg.folders[0]||{}).path||"")');
  ok(copyPath === rootPath0 && copyPath.length > 0 && copyPath !== 'undefined',
    '清单层的复制路径带的是 folders[0].path(不是 undefined)', copyPath + ' vs ' + rootPath0);
  await EV('document.body.click()');
  await sleep(200);

  // ---- 11b. 根上的 [恢复默认设置]: 只有"有自定义"时可点, 点了名单+隐藏+子文件夹规则全撤 ----
  // 2026-10-23 用户定案: 根上恢复默认 = 整棵树回到默认, 名下子文件夹的单独规则一起撤.
  const setDirty = await EV(`(async function(){
    var fs2=(SP.cfg.folders||[]).map(function(f,k){ return k===0 ? Object.assign({},f,{users:[]}) : f; });
    var ov=Object.assign({},SP.cfg.overrides||{});
    ov['a/sub1']={users:[]};
    return await spSaveOverrides(ov, null, fs2);
  })()`);
  ok(setDirty === true, '夹具: A 设名单 + 一条 a/sub1 子文件夹规则');
  await sleep(700);

  /* ---- 11c. 角标弹窗的"已配置"那一段: ↺ 要确认, 撤掉之后角标数字跟着降 ----
     这一段只测"规则"侧; 隐藏侧的 ↺ 在 12c 测过. 测完把夹具补回去 --
     11b 依赖"有自定义"才能证明 [恢复默认设置] 把子文件夹规则一起撤了, 抽空夹具会让那条断言变成空转. */
  await click('#spFolders .sp-viewb');
  await click('#spViewMenu [data-mode="grid"]');
  await sleep(500);
  await click('#spFoldersBody .sp-fcell:nth-child(1) .sp-fthumb .badge');
  await sleep(400);
  const pm1 = await EV(`(function(){
    var m=document.querySelector('.sp-menu[data-ov]'); if(!m) return 'no-menu';
    var h=m.querySelector('.sp-mhead');
    var b=document.querySelector('#spFoldersBody .sp-fcell:nth-child(1) .sp-fthumb .badge');
    return JSON.stringify({head:h?h.textContent.trim():'',
      lb:(m.querySelector('.sp-ovrow .lb')||{}).textContent||'',
      badge:b?b.textContent.trim():''});
  })()`);
  const PM1 = JSON.parse(pm1);
  ok(PM1.head === '已配置 · 1', '有规则时弹窗第一段是"已配置"', pm1);
  ok(String(PM1.lb).toLowerCase().indexOf('sub1') >= 0, '行名带相对段与生效名单', pm1);
  ok(PM1.badge === '1 条规则', '角标 1 条规则(与弹窗同数)', pm1);
  ok(await EV('!document.querySelector(".sp-menu[data-ov] .sp-ovfoot")'),
    '弹窗底部没有"去列表"出口(2026-10-23 晚按用户要求删除)');
  await click('.sp-menu[data-ov] .sp-ovrow .undo');
  await sleep(400);
  ok(await EV('!document.getElementById("spAsk").hidden'), '恢复默认之前先弹确认(↺ 是图标, 没有文字说明后果)');
  await click('#spAskOk');
  await sleep(1400);
  const ovAfter = await EV('JSON.stringify(SP.cfg.overrides||{})');
  ok(!('a/sub1' in JSON.parse(ovAfter)), '确认后这条规则被撤掉(别的根的规则不跟着动)', ovAfter);
  ok(await EV(`!document.querySelector('#spFoldersBody .sp-fcell:nth-child(1) .sp-fthumb .badge')`),
    '撤完这一格的角标消失(它只剩名单, 没有规则也没有隐藏)');
  // 夹具补回去, 回列表视图继续 11b
  await EV(`(async function(){
    var ov2=Object.assign({},SP.cfg.overrides||{});
    ov2['a/sub1']={users:[]};
    return await spSaveOverrides(ov2, null);
  })()`);
  await sleep(800);
  await click('#spFolders .sp-viewb');
  await click('#spViewMenu [data-mode="list"]');
  await sleep(500);
  const resetState = await EV(`(function(){
    var b=document.querySelector('#spFoldersBody [data-a="more"][data-i="0"]'); if(!b) return 'no-more';
    b.click();
    var r=document.querySelector('.sp-menu[data-sp] button[data-a="rootreset"]');
    return r ? String(!r.disabled) : 'no-item';
  })()`);
  ok(resetState === 'true', '名单设过之后 [恢复默认设置] 可点', resetState);
  await EV(`document.querySelector('.sp-menu[data-sp] button[data-a="rootreset"]').click()`);
  await sleep(400);
  ok(await EV('!document.getElementById("spAsk").hidden'), '点 [恢复默认设置] 弹出确认框');
  await click('#spAskOk');
  await sleep(1300);
  /* ⚠ 客户端写的是 users: null(显式"要清空"), 服务端 normalizeUsers(null) -> undefined,
     落盘时整个字段消失 -- JSON 里"没有 users 键"就是"所有人可见"这一档的存储形态.
     所以断言看的是**字段消失**, 不是 "=== null". */
  const afterReset = await EV('String(((SP.cfg.folders[0]||{}).users))');
  ok(afterReset === 'undefined', '恢复后名单回到"所有人可见"(users 字段被清掉)', afterReset);
  const diskR = JSON.parse(fs.readFileSync(path.join(dataDir, 'folders.json'), 'utf8'));
  ok(diskR.folders[0].users === undefined, '落盘没有 users 键(= 所有人可见)');
  ok(Object.prototype.hasOwnProperty.call(diskR.folders[0], 'hidden') === false,
    '落盘没有 hidden 键(= 没有被隐藏的子目录)');
  ok(!Object.keys(diskR.overrides || {}).some((k) => String(k).split('/')[0].toLowerCase() === 'a'),
    'A 名下的子文件夹规则撤掉了(别的根的规则不动)', JSON.stringify(diskR.overrides));
  const again = await EV(`(function(){
    var b=document.querySelector('#spFoldersBody [data-a="more"][data-i="0"]'); if(!b) return 'no-more';
    b.click();
    var r=document.querySelector('.sp-menu[data-sp] button[data-a="rootreset"]');
    return r ? String(r.disabled) : 'no-item';
  })()`);
  ok(again === 'true', '没有自定义时 [恢复默认设置] 是灰的', again);
  await EV('document.body.click()');
  await sleep(200);

  // ---- 11c. 清单层批量 [恢复默认设置(N 项)]: 只算真有自定义的根 ----
  // A 设名单, B 设隐藏: 两项都算"有自定义", 于是 2 项; 不选中的 C 不存在(D 也没有).
  const setBoth = await EV(`(async function(){
    var fs2=(SP.cfg.folders||[]).map(function(f,k){
      if(k===0) return Object.assign({},f,{users:[]});
      if(k===1) return Object.assign({},f,{hidden:['onlyB']});
      return f;
    });
    return await spSaveFolders(fs2, null);
  })()`);
  ok(setBoth === true, '夹具: A 设名单 / B 设隐藏');
  await sleep(700);
  await EV(`(function(){
    var rows=document.querySelectorAll('#spFoldersBody .sp-frow');
    if(rows.length<2) return false;
    rows[0].dispatchEvent(new MouseEvent('click',{bubbles:true}));
    rows[1].dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:true}));
    return true;})()`);
  await sleep(250);
  /* 失败时把视图档一起打出来: 2026-11-10 三项搬到标题行后, 旧选择器
     #spFoldersBody .sp-viewb 点不到 [查看], 列表视图没切成功, 后面整串
     .sp-frow 断言会一起红, 光看 sel=0 完全看不出是视图没切. */
  ok(await EV('SP.sel.length') === 2, '两行都选中', JSON.stringify({
    sel: await EV('SP.sel.length'),
    rows: await EV('document.querySelectorAll("#spFoldersBody .sp-frow").length'),
    view: await EV('spFolderView()')
  }));
  const batchReset = await EV(`(function(){
    var b=document.querySelector('#spFoldersBody [data-a="more"][data-i="0"]'); if(!b) return 'no-more';
    b.click();
    var m=document.querySelector('.sp-menu[data-sp]');
    if(!m) return 'no-menu';
    var r=m.querySelector('button[data-a="selreset"]');
    return JSON.stringify({acts:[].slice.call(m.querySelectorAll('button')).map(function(x){return x.dataset.a}).join(','),
      label: r?r.textContent.trim():'', dgr: r?r.classList.contains('dgr'):null});
  })()`);
  const br = JSON.parse(batchReset);
  ok(br.acts === 'selperm,selreset,selremove', '批量菜单: 设可见用户 / 恢复默认设置 / 移除', br.acts);
  ok(br.label === '恢复默认设置(2 项)', '计数按"有自定义的根"算, 不是选中总数', br.label);
  ok(br.dgr === true, '批量恢复默认设置是红字');
  await EV(`document.querySelector('.sp-menu[data-sp] button[data-a="selreset"]').click()`);
  await sleep(400);
  ok(await EV('!document.getElementById("spAsk").hidden'), '批量恢复弹出确认框');
  await click('#spAskOk');
  await sleep(1300);
  const diskB = JSON.parse(fs.readFileSync(path.join(dataDir, 'folders.json'), 'utf8'));
  ok(diskB.folders[0].users === undefined, 'A 的 users 被清掉');
  ok(Object.prototype.hasOwnProperty.call(diskB.folders[1], 'hidden') === false, 'B 的 hidden 被清掉');
  ok(diskB.folders.length === 2, '两个根都还在(恢复默认设置不是移除)');
  ok(Object.keys(diskB.overrides || {}).length === 0,
    '两个根名下的子文件夹规则一起撤掉了', JSON.stringify(diskB.overrides));
  ok(await EV('SP.sel.length') === 0, '恢复后清空选中');

  // ---- 12. 多选批量组: 只剩批量动作, 末尾不留悬空线; 隐藏是批量的 ----
  // 2026-10-23 定案: 多选态不再给 [进入] / [复制路径], 所以这一组就是菜单的全部内容.
  await click('#spFolders .sp-viewb');
  await click('#spViewMenu [data-mode="grid"]');
  await sleep(400);
  ok(await dbl('#spFoldersBody .sp-fcell:nth-child(1) .sp-fcard'), '再进 A 的树');
  await sleep(900);
  await click('#spFoldersBody .sp-fcell:nth-child(1) .sp-fcard');
  await sleep(200);
  await EV(`(function(){
    var c=document.querySelectorAll('#spFoldersBody .sp-fcell')[1];
    if(!c) return false;
    c.querySelector('.sp-fcard').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));
    return true;})()`);
  await sleep(250);
  ok(await rightCell('sub1'), '右键已选中的 sub1 弹菜单');
  const batchActs = await EV(`Array.prototype.map.call(document.querySelectorAll('.sp-menu[data-sp] button'),function(x){return x.dataset.a}).join(',')`);
  ok(batchActs === 'selperm,selhide', '多选菜单只剩批量动作(设可见用户 / 隐藏文件夹)', batchActs);
  const tailTag = await EV(`(function(){var m=document.querySelector('.sp-menu[data-sp]');return m&&m.lastElementChild?m.lastElementChild.tagName:'';})()`);
  ok(tailTag === 'BUTTON', '批量菜单末尾没有悬空分隔线', tailTag);
  ok(await menuClick('selhide'), '点"隐藏文件夹"');
  await sleep(1500);
  const hidCnt = await EV('JSON.stringify(((SP.cfg.folders[0]||{}).hidden)||[])');
  ok(JSON.parse(hidCnt).length === 2, '批量隐藏写进 folders[0].hidden 两条', hidCnt);
  ok(await EV('!!document.querySelector("#spFoldersTools [data-a=\\"showhid\\"]")'), '标题行常驻"显示隐藏"开关');
  /* 清单层: 隐藏并入角标计数(2026-10-23 下午定案). 这个根没有任何子目录规则,
     所以角标上的 2 只可能来自两条隐藏 -- 它同时证明"只有隐藏也有角标"与"计数含隐藏". */
  await EV('document.querySelector("#spCrumbs button[data-home]").click()');
  await sleep(900);
  const bj = await EV(`(function(){
    var c=document.querySelectorAll('#spFoldersBody .sp-fcell')[0];
    if(!c) return 'no-cell';
    var b=c.querySelector('.sp-fthumb .badge');
    return JSON.stringify({txt:b?b.textContent.trim():'', tag:b?b.tagName:'',
      hb:!!c.querySelector('.sp-fthumb .hbadge'),
      cover:c.querySelector('.sp-fthumb').classList.contains('cover')});
  })()`);
  const bjv = JSON.parse(bj);
  ok(bjv.txt === '2 条隐藏', '只有隐藏的根也有角标, 双段只出隐藏段', bj);
  ok(bjv.tag === 'BUTTON', '角标是按钮(点它弹设置清单)', bj);
  ok(bjv.hb === false, '"已隐藏 N" 小记号已删除(两枚记号并排会让两个数打架)', bj);
  ok(bjv.cover === true, '藏过东西也点亮封面底纹(与角标同口径)', bj);
  await shot('ov-root-badge');

  // ---- 12b. 角标弹窗: 两段标题之和 == 角标, 每行一个 ↺ ----
  await click('#spFoldersBody .sp-fcell:nth-child(1) .sp-fthumb .badge');
  await sleep(400);
  const pm = await EV(`(function(){
    var m=document.querySelector('.sp-menu[data-ov]');
    if(!m) return 'no-menu';
    return JSON.stringify({
      heads:Array.prototype.map.call(m.querySelectorAll('.sp-mhead'),function(x){return x.textContent.trim()}),
      lb:Array.prototype.map.call(m.querySelectorAll('.sp-ovrow .lb'),function(x){return x.textContent.trim()}),
      icons:m.querySelectorAll('.sp-ovrow .undo').length,
      acts:Array.prototype.map.call(m.querySelectorAll('.sp-ovrow .undo'),function(x){return x.dataset.a}).join(','),
      btnN:m.querySelectorAll('button').length});
  })()`);
  const PM = JSON.parse(pm);
  ok(PM.heads.length === 1 && PM.heads[0] === '已隐藏 · 2', '弹窗只有"已隐藏"一段, 标题数字是 2', pm);
  ok(PM.icons === 2 && PM.acts === 'ovmenushow,ovmenushow', '两行各一个 ↺, 动作都是取消隐藏', pm);
  ok(PM.lb.join(',').toLowerCase().indexOf('sub1') >= 0, '行名是隐藏的相对路径', pm);
  // 弹窗里按钮总数 == 行数: 多出来的那颗就是被删掉的 [在列表视图里编辑]
  ok(PM.btnN === PM.icons, '弹窗里的按钮全在行内, 底部没有出口按钮', pm);
  await shot('ov-root-pop');
  // 再点一次同一颗角标 = 关(切换语义), 不是重开
  await click('#spFoldersBody .sp-fcell:nth-child(1) .sp-fthumb .badge');
  await sleep(300);
  ok(await EV('!document.querySelector(".sp-menu[data-ov]")'), '再点角标把它关掉');

  // ---- 12c. ↺ 直接取消一条隐藏: 不弹确认, 角标当场降 1 ----
  await click('#spFoldersBody .sp-fcell:nth-child(1) .sp-fthumb .badge');
  await sleep(400);
  ok(await EV(`(function(){var m=document.querySelector('.sp-menu[data-ov] .sp-ovrow .undo');
    if(!m) return false; m.click(); return true;})()`), '点第一条 ↺');
  await sleep(1600);
  const hidLeft = await EV('JSON.stringify(((SP.cfg.folders[0]||{}).hidden)||[])');
  ok(JSON.parse(hidLeft).length === 1, '隐藏名单少了一条', hidLeft);
  const badgeTxt = await EV(`(function(){var b=document.querySelector('#spFoldersBody .sp-fcell:nth-child(1) .sp-fthumb .badge');
    return b?b.textContent.trim():''})()`);
  ok(badgeTxt === '1 条隐藏', '角标跟着降到 1 条隐藏', badgeTxt);
  ok(await EV('!document.querySelector(".sp-menu[data-ov]")'), '动作之后弹窗自己关掉');

  // 回树里继续恢复(此时这一层还剩 1 项). 2026-10-23: 隐藏浮层删了,
  // 恢复 = 开 [显示隐藏] 看到弱化格, 右键 [取消隐藏].
  ok(await dbl('#spFoldersBody .sp-fcell:nth-child(1) .sp-fcard'), '重新进 A 的树');
  await sleep(900);
  ok(await EV('document.querySelectorAll("#spFoldersBody .sp-fcard").length') === 1, '取消一条后这一层剩 1 项');
  ok(await click('#spFoldersTools [data-a="showhid"]'), '开 [显示隐藏]');
  await sleep(1500);
  ok(await EV('document.querySelectorAll("#spFoldersBody .sp-fcard").length') === 2, '开关打开后藏着的格子回来');
  ok(await EV('!!document.querySelector("#spFoldersBody .sp-fcell.ushid")'), '回来的格子带弱化样式');
  ok(await EV(`(function(){var c=document.querySelector('#spFoldersBody .sp-fcell.ushid'); if(!c) return false;
    var r=c.getBoundingClientRect();
    c.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,
      clientX:r.left+r.width/2, clientY:r.top+r.height/2}));
    return true;})()`), '右键弱化格弹菜单');
  await sleep(400);
  ok(await menuClick('unhideone'), '菜单点 [取消隐藏]');
  await sleep(1500);
  ok(await EV('document.querySelectorAll("#spFoldersBody .sp-fcard").length') === 2, '取消隐藏后两层都在');
  ok(await EV('!document.querySelector("#spFoldersBody .sp-fcell.ushid")'), '弱化格退场');
  ok(await click('#spFoldersTools [data-a="showhid"]'), '关 [显示隐藏]');
  await sleep(1500);
  ok(await EV('document.querySelectorAll("#spFoldersBody .sp-fcard").length') === 2, '开关关掉后两层照常在');
  await EV('document.querySelector("#spCrumbs button[data-home]").click()');
  await sleep(900);
  ok(await EV('!document.querySelector("#spFoldersBody .sp-fthumb .badge")'),
    '0 条设置的根不渲染角标(恢复后角标整个消失)');

  const errs = await EV('JSON.stringify(window.__errs||[])');
  ok(errs === '[]', '没有 JS 异常 / 未处理的 Promise 拒绝', errs);
} catch (e) {
  fail++;
  console.log('  XX  ' + (e && e.message ? e.message : e));
} finally {
  try { if (chrome) chrome.kill(); } catch (_) {}
  try { if (server) server.kill(); } catch (_) {}
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (_) {}
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
