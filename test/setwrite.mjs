/* 设置页(管理分区)的**写操作**检查 (2026-10-21).
   为什么单独一支: 读接口挂了看得见(空白/报错), 写接口挂了往往是"保存了但没生效",
   而这类问题只有在真点一遍之后回读才暴露 -- 尤其是下面这四条:
     - "所有人可见"必须发 users:null. 删字段会被服务端当成"保留磁盘原值"(防托盘旧路径清空权限),
       表现是"选了所有人可见, 保存后还是那几个账号".
     - 子文件夹权限的 key 是 "根名/相对路径", 页面上要把选中的绝对路径换算成它.
     - 覆盖表跟着改名/删文件夹走(服务端负责, 但页面不许擅自把 overrides 也发上去).
     - 第一个账号加完之后, 文件夹权限才有意义 -- 顺序错了整条流程都跑不通.

   ⚠ 全程在**临时数据目录**里跑(LANSHELF_DATA), 不碰用户的 folders.json / users.json:
     它会真的加账号 / 改权限 / 删规则. 所以这支**绝对不能**对着 8787 那个真实实例跑.

   用法: node test/setwrite.mjs
   产物: %TEMP%\lanshelf-set\write-*.png
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/setwrite.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.WPORT || 8798);
const CDP_PORT = Number(process.env.CDP_PORT || 9335);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'lanshelf-set');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

// ---- 临时数据目录: 两个真实存在的根(项目根和它的 docs 子目录) ----
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-w-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
const R1 = path.join(ROOT);
const R2 = path.join(ROOT, 'docs');
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MAIN', path: R1 }, { name: 'DOCS', path: R2 }],
  overrides: {},
}, null, 2), 'utf8');

let server = null, chrome = null;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-wchrome-'));

try {
  // ---- 起服务(临时数据目录) ----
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
    try { const r = await fetch(BASE, { headers: { Origin: BASE.replace(/\/$/, ''), Referer: BASE } }); up = r.ok; } catch (_) {}
  }
  if (!up) throw new Error('测试服务没起来');

  // ---- 起 Chrome ----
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
  /* 进目录 = 双击(2026-10-22 晚的资源管理器语义). 卡片是 div[role=button], 浏览器不会替
     合成 dblclick, 这里显式派发 click(选中) + dblclick(进入). */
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
  /* 右键某一格(按卡片上的名字找, 配置清单与目录层通用). 返回 true = 菜单弹出来了. */
  const cellBy = (nm) => EV(`(function(){
    var all=[].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell'));
    var c=all.filter(function(x){var n=x.querySelector('.sp-fmeta .name');
      return n && n.textContent.trim().toLowerCase()===${JSON.stringify(String(nm).toLowerCase())};})[0];
    if(!c) return null;
    var f=c.querySelector('.sp-fcard')||c;
    f.scrollIntoView({block:'center'});
    var r=f.getBoundingClientRect();
    return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});
  })()`);
  const rightCell = async (nm) => {
    const box = await cellBy(nm);
    if (!box) return false;
    const m = JSON.parse(box);
    await sleep(120);
    await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: m.x, y: m.y, button: 'right', clickCount: 1, buttons: 2 });
    await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: m.x, y: m.y, button: 'right', clickCount: 1, buttons: 0 });
    await sleep(350);
    return EV('!!document.querySelector(".sp-menu[data-sp]")');
  };
  const menuClick = (a) => EV(`(function(){var b=document.querySelector('.sp-menu[data-sp] button[data-a="${a}"]'); if(!b) return false; b.click(); return true;})()`);
  const menuShut = () => EV(`(function(){var m=document.querySelector('.sp-menu[data-sp]'); if(m) m.remove(); return true;})()`);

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
  await sleep(1000);
  await click('#spNav [data-sec="folders"]');
  await sleep(800);

  let t = await text('#spFoldersBody');
  ok(t.indexOf('MAIN') >= 0 && t.indexOf('DOCS') >= 0, '读到两个共享文件夹', t.slice(0, 120));
  ok(t.indexOf('所有人可见') >= 0, '初始状态是所有人可见');

  // ---- 1. 加账号 ----
  await click('#spNav [data-sec="users"]');
  await sleep(500);
  await click('#spUserAdd');
  await sleep(300);
  ok(await EV('!document.getElementById("spAsk").hidden'), '添加账号对话框已打开');
  // 2026-10-24 对话框重做: 校验动态报缺 + 保存置灰到合法为止. 脚本赋值不触发 input 事件,
  // 要手动派发一次(真实用户敲键盘自然触发); 空表单断言置灰, 填齐断言亮起.
  ok(await EV(`document.getElementById('spAskOk').disabled`),
    '空表单时保存置灰(保存置灰到合法为止)');
  await EV(`document.getElementById('spf_name').value='alice';`
    + `document.getElementById('spf_p1').value='pw123456';`
    + `document.getElementById('spf_p2').value='pw123456';`
    + `['spf_name','spf_p1','spf_p2'].forEach(function(id){document.getElementById(id).dispatchEvent(new Event('input'))});`);
  ok(await EV(`!document.getElementById('spAskOk').disabled && document.querySelector('#spAskForm .sp-vhint').textContent === ''`),
    '填齐后保存亮起, 提示清空');
  await submitAsk();
  await sleep(900);
  t = await text('#spUsersBody');
  ok(t.indexOf('alice') >= 0, '账号 alice 已添加', t.slice(0, 160));

  // 两次密码不一致必须被挡下(不落库): 现在是前置拦截 -- 提示照实说, 保存钮根本点不动.
  // 2026-10-24 补"密码至少 8 位"后, 长度检查排在不一致之前, 这组输入得够长才能测到不一致那条.
  await click('#spUserAdd');
  await sleep(300);
  await EV(`document.getElementById('spf_name').value='bob';`
    + `document.getElementById('spf_p1').value='aaaaaaaa';`
    + `document.getElementById('spf_p2').value='bbbbbbbb';`
    + `['spf_name','spf_p1','spf_p2'].forEach(function(id){document.getElementById(id).dispatchEvent(new Event('input'))});`);
  await submitAsk();
  await sleep(700);
  ok(await EV(`document.querySelector('#spAskForm .sp-vhint').textContent === '两次输入的密码不一致' && document.getElementById('spAskOk').disabled`),
    '两次不一致: 提示照实说, 保存仍置灰');
  t = await text('#spUsersBody');
  ok(t.indexOf('bob') < 0, '两次密码不一致时没有加进去');
  // 密码至少 8 位是 server 硬规则(400), 2026-10-24 起前端校验链前置: 短密码直接置灰, 不再等提交被打回
  await EV(`document.getElementById('spf_p1').value='abc12';`
    + `document.getElementById('spf_p2').value='abc12';`
    + `['spf_p1','spf_p2'].forEach(function(id){document.getElementById(id).dispatchEvent(new Event('input'))});`);
  ok(await EV(`document.querySelector('#spAskForm .sp-vhint').textContent === '密码至少 8 位' && document.getElementById('spAskOk').disabled`),
    '短密码: 提示"密码至少 8 位", 保存置灰');
  await EV(`document.getElementById('spAskCancel').click()`);
  await sleep(300);

  // ---- 2. 给 MAIN 设"只有 alice" ----
  // 2026-10-22 晚起权限统一住在卡片菜单里: 配置清单的根卡上点"可见用户...",
  // 改的是 folders[i].users(根的名单); 子目录在它父层的卡上改 overrides.
  await click('#spNav [data-sec="folders"]');
  await sleep(600);
  ok(await rightCell('MAIN'), '右键 MAIN 的卡片弹出菜单');
  ok(await menuClick('perm'), '点"可见用户..."');
  await sleep(400);
  ok(await EV('!document.getElementById("spAsk").hidden'), '可见用户对话框已打开');
  // 2026-10-24 对话框重做(seg+chip): 档位在 #spUSeg 的 data-cur 上, 账号是 .sp-uchip
  ok(await EV(`document.querySelector('#spUSeg').dataset.cur === 'all'`), '默认选中所有人可见');
  await EV(`document.querySelector('#spUSeg button[data-v=some]').click()`);
  await sleep(200);
  ok(await EV(`!document.querySelector('#spUWho .sp-uchip[data-v="alice"]').disabled`), '选"指定账号"后名单可用');
  await EV(`document.querySelector('#spUWho .sp-uchip[data-v="alice"]').click()`);
  await submitAsk();
  await sleep(900);
  // 卡片左上角的角标就是"实际谁能看", 保存后立即更新; 盘上的 folders[0].users 一起验
  const tagMain = await text('#spFoldersBody .sp-fcell .sp-fthumb .tag');
  ok(String(tagMain).indexOf('alice') >= 0, '根卡角标已显示 alice', String(tagMain));
  const disk0 = JSON.parse(fs.readFileSync(path.join(dataDir, 'folders.json'), 'utf8'));
  ok(JSON.stringify(disk0.folders[0].users) === JSON.stringify(['alice']),
    'folders[0].users 落盘为 alice', JSON.stringify(disk0.folders[0]));

  // ---- 3. 改回"所有人可见"(这条专测 users:null 那条语义) ----
  ok(await rightCell('MAIN'), '再弹 MAIN 的菜单');
  ok(await menuClick('perm'), '点"可见用户..."');
  await sleep(400);
  await EV(`document.querySelector('#spUSeg button[data-v=all]').click()`);
  await submitAsk();
  await sleep(900);
  ok((await text('#spFoldersBody .sp-fcell .sp-fthumb .tag')).indexOf('所有人可见') >= 0,
    '"所有人可见"能改回来(users:null 生效)');

  // ---- 4. 子文件夹权限: 进 MAIN 的树, 在 tools 的卡上设"仅本机" ----
  // 2026-10-22 晚起不再有底部操作条: 权限在**上一层**的卡片上改, 和根清单同一个姿势.
  ok(await dbl('#spFoldersBody .sp-fcell:nth-child(1) .sp-fcard'), '双击 MAIN 的卡片进这棵树');
  await sleep(900);
  const clicked = await dbl('#spFoldersBody .sp-fcard[data-a="into"][data-path$="tools"]');
  ok(clicked, '双击 tools 卡片进下一层');
  await sleep(800);
  ok((await text('#spCrumbs')).indexOf('tools') >= 0, '面包屑显示当前在 tools 这一层');
  ok(await EV("(function(){var b=document.querySelectorAll('#spFoldersBody #spCrumbs button[data-jump]');return b.length>=2?(b[b.length-2].click(),true):false;})()"),
    '回上一层(权限在上一层改)');
  await sleep(900);
  ok(await rightCell('tools'), '右键 tools 的卡片弹出菜单');
  ok(await menuClick('hereperm'), '点"可见用户..."');
  await sleep(400);
  ok(await EV('!document.getElementById("spAsk").hidden'), '点"可见用户..."弹出权限对话框');
  await EV(`document.querySelector('#spUSeg button[data-v=local]').click()`);
  await submitAsk();
  await sleep(1200);
  // tools 卡上的角标立即变成"仅本机", 并由 [1 条规则] 接棒(2026-11-01 晚:
  // "独立权限"角标已撤 -- 有独立名单的格子必然带计数, 两样说的是同一件事,
  // 口径与 setovroot.mjs 第 9 节一致; tools 非共享根, sp-fthumb-bd 应不存在)
  const toolsTag = await EV(`(function(){
    var all=[].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell'));
    var c=all.filter(function(x){var n=x.querySelector('.sp-fmeta .name');
      return n && n.textContent.trim().toLowerCase()==='tools';})[0];
    if(!c) return '';
    var tg=c.querySelector('.sp-fthumb .tag'); var bg=c.querySelector('.sp-fthumb .badge');
    var bd=c.querySelector('.sp-fthumb-bd');
    return (tg?tg.textContent.trim():'') + '|' + (bg?bg.textContent.trim():'') + '|' + (bd?bd.textContent.trim():'');
  })()`);
  ok(toolsTag === '仅本机|1 条规则|',
    'tools 卡角标 = 仅本机 + [1 条规则](独立权限小签已撤, 计数接棒)', toolsTag);
  // 回清单: 面包屑首段. 标签只在配置清单层的列表里摊开.
  ok(await EV(`(function(){var b=document.querySelector('#spCrumbs button[data-home]'); if(!b) return false; b.click(); return true;})()`),
    '点面包屑首段回配置清单');
  await sleep(700);
  // 视图切换 2026-10-23 起收进 [🔳 查看] 菜单: 先开菜单再点 "列表 大号"
  await click('#spFoldersBody .sp-viewb');
  await click('#spViewMenu [data-mode="list"]');
  await sleep(500);
  t = await text('#spFoldersBody');
  // 2026-10-24 列表视图的规则标签(.sp-ovchips/.lb)移除了: 规则在列表里不再有第二份渲染,
  // 归属由落盘 key 断言钉住, 界面上的"挂出来"改由 4b 的角标弹窗验.
  ok(await EV('!document.querySelector("#spFoldersBody .sp-ovchip")'),
    '列表里已无规则标签(2026-10-24 移除)');
  ok(await EV('(function(){var k=Object.keys(SP.cfg.overrides||{}).filter(function(x){return x.toLowerCase().indexOf("tools")>=0;})[0];if(!k)return false;var u=(SP.cfg.overrides[k]||{}).users;return Array.isArray(u)&&u.length===0;})()'),
    '覆盖规则写成了仅本机(overrides 里 users=[])');
  // ---- 4b. 两视图语义一致: 切回网格看角标, 点角标弹设置清单 ----
  await click('#spFoldersBody .sp-viewb');
  await click('#spViewMenu [data-mode="grid"]');
  await sleep(400);
  /* 2026-12-10 修正两处:
     ① 选择器位置: [🔳 查看] 挂在分区工具条的 #spFoldersToolsItems 里 (index.html:4941),
        不在 #spFoldersBody 内 -- 它跟面包屑走, 不属于列表容器.
     ② 读数载体: 那颗按钮的读数是 **aria-label** ("查看, 当前 网格 中号"), 没有 title 属性.
        旧断言查 title 永远拿到空串, 与"读数对不对"无关.
     判据: aria-label 里要出现当前视图名 (网格 / 列表). */
  ok(((await EV('(document.querySelector("#spFoldersToolsItems .sp-viewb")||{}).getAttribute && document.querySelector("#spFoldersToolsItems .sp-viewb").getAttribute("aria-label")') || '')).indexOf('网格') >= 0,
    '切到网格后查看按钮的读数跟着走',
    await EV('(document.querySelector("#spFoldersToolsItems .sp-viewb")||{}).outerHTML ? document.querySelector("#spFoldersToolsItems .sp-viewb").getAttribute("aria-label") : "(找不到按钮)"'));
  ok(await EV('!!document.querySelector("#spFoldersBody .sp-fcard .badge")'), '网格里有规则条数角标');
  await click('#spFoldersBody .sp-fcard .badge');
  await sleep(400);
  ok(await EV('!!document.querySelector(".sp-menu[data-ov]")'), '点角标弹出设置清单(不再直接切视图)');
  const popHeads = await EV(`Array.prototype.map.call(document.querySelectorAll('.sp-menu[data-ov] .sp-mhead'),function(x){return x.textContent.trim()}).join(',')`);
  ok(popHeads === '已配置 · 1', '清单第一段是"已配置 · 1", 与角标同数', popHeads);
  // 2026-10-23 晚删掉底部的 [在列表视图里编辑]: 弹窗只回答"这里设了什么", 不兼做导航.
  // 所以这里反过来钉住"没有出口", 切视图改走 [查看] -- 下面 4c/5 都要在列表里跑.
  ok(await EV('!document.querySelector(".sp-menu[data-ov] .sp-ovfoot")'), '弹窗底部没有"去列表"出口');
  // 2026-10-24 定案: 规则行整行可点直接开对话框 -- lb 从 span 变成 button[data-a=ovedit],
  // 所以弹窗里的按钮 = 行内 ↺ + 可点的规则行, 断言从"只有 ↺"跟着反转:
  // ↺ 仍是 undo 类, 规则行是 ovedit; 隐藏项的行(如果有)lb 仍是 span 不可点.
  ok(await EV(`Array.prototype.every.call(document.querySelectorAll('.sp-menu[data-ov] button'),
    function(b){return b.classList.contains('undo') || b.dataset.a === 'ovedit'})`)
    && await EV(`(function(){var b=document.querySelector('.sp-menu[data-ov] .sp-ovrow .lb');return !!b && b.tagName === 'BUTTON' && b.dataset.a === 'ovedit';})()`),
    '弹窗里只有行内 ↺ 与可点的规则行, 没有导航按钮');
  // 整行可点(2026-10-24 定案): 点规则行(↺ 除外)直接开对话框, 标题报完整规则名
  await EV(`document.querySelector('.sp-menu[data-ov] .sp-ovrow .lb').click()`);
  await sleep(500);
  ok(await EV(`!document.getElementById("spAsk").hidden && document.getElementById('spAskTitle').textContent.indexOf('设置可见用户') === 0`),
    '点规则行直接开"设置可见用户"对话框(整行就是热区)');
  await EV('document.getElementById("spAskCancel").click()');
  await sleep(300);
  await EV('document.body.click()');
  await sleep(200);
  ok(await EV('!document.querySelector(".sp-menu[data-ov]")'), '点外面把弹窗关掉');
  await click('#spFoldersBody .sp-viewb');
  await click('#spViewMenu [data-mode="list"]');
  await sleep(500);
  ok(await EV('!document.querySelector("#spFoldersBody .sp-ovchip")'),
    '列表里没有规则标签; 规则编辑走 ⋮ 菜单(2026-10-24 标签移除)');

  // ---- 4c. ⋮ 菜单: 两视图共用的一份 ----
  await click('#spFoldersBody [data-a="more"][data-i="0"]');
  await sleep(300);
  ok(await EV('!!document.querySelector(".sp-menu[data-sp]")'), '点 ⋮ 打开菜单');
  ok(await EV('document.querySelector(".sp-menu[data-sp] button[data-a=\\"up\\"]").disabled'),
    '第一行的上移在菜单里是灰的');
  // 菜单按"身份"拼, 所以断言按条目名与顺序列, 不数个数(加一条不用改数字)
  const rootMenu = await EV('Array.prototype.map.call(document.querySelectorAll(".sp-menu[data-sp] button"),function(x){return x.dataset.a}).join(",")');
  ok(rootMenu === 'enter,copy,up,down,ren,perm,rootreset,del',
    '根菜单条目与顺序: 进入/复制路径/上移/下移/重命名/可见用户/恢复默认设置/移除', rootMenu);
  await EV('document.body.click()');
  await sleep(200);
  ok(await EV('!document.querySelector(".sp-menu[data-sp]")'), '点菜单外面关闭');

  // ---- 5. 删覆盖 + 删账号 ----
  // 2026-10-24 列表标签(带 x 的 ovdel)移除: 撤规则改走网格角标弹窗的 ↺(ovmenuundo).
  await click('#spFoldersBody .sp-viewb');
  await click('#spViewMenu [data-mode="grid"]');
  await sleep(400);
  await click('#spFoldersBody .sp-fcard .badge');
  await sleep(400);
  await click('.sp-menu[data-ov] [data-a="ovmenuundo"]');
  await sleep(300);
  await click('#spAskOk');
  await sleep(900);
  t = await text('#spFoldersBody');
  ok(t.indexOf('MAIN/tools') < 0, '覆盖规则已移除', t.slice(0, 200));

  await click('#spNav [data-sec="users"]');
  await sleep(500);
  // 回归(2026-10-24 用户报的操作序列): 开改密码(空表单会把保存键置灰) -> 取消 ->
  // 点删除, 确定键不能残留置灰. 壳层 spDialog 现在每次打开先复位 OK 按钮禁用态.
  await click('#spUsersBody [data-a="pass"]');
  await sleep(400);
  ok(await EV('!document.getElementById("spAsk").hidden && document.getElementById("spAskOk").disabled'),
    '改密码打开时空表单置灰保存键(校验在位)');
  await click('#spAskCancel');
  await sleep(300);
  await click('#spUsersBody [data-a="del"]');
  await sleep(300);
  ok(await EV('!document.getElementById("spAsk").hidden && !document.getElementById("spAskOk").disabled'),
    '取消改密码后点删除, 确定键没有残留置灰');
  // 同类残留一起钉: 危险确认给确定键挂 dgr, 下一个普通对话框必须回到 pri --
  // class 复位靠 open 时的 toggle, 与 disabled 同性质, 这里钉住防止将来有人挪走那两行.
  /* 2026-12-10 修正: 危险样式**不再挂在按钮自己身上**, 改由弹窗容器的 lv 档位驱动.
     2026-11-02 的"按钮风险档定案"(index.html 的 .sp-btn.lv* 注释块)把红/橙实底收进
     .sp-dlg.lv1/.lv2/.lv3 的父选择器 -- 按钮恒为 class="sp-btn pri", 危险色靠
     `.sp-dlg.lv3 .ft #spAskOk{...}` 这类规则染上.
     所以判据改成: 弹窗容器带 lv3 (删除是致命档). 旧断言查按钮的 .dgr 永远为假. */
  ok(await EV('document.getElementById("spAsk").classList.contains("lv3")'),
    '删除确认的弹窗是危险档(lv3, 由容器驱动不是按钮挂 dgr)',
    await EV('document.getElementById("spAsk").className'));
  await click('#spAskCancel');
  await sleep(200);
  await click('#spUsersBody [data-a="pass"]');
  await sleep(300);
  ok(await EV('document.getElementById("spAskOk").classList.contains("pri") && !document.getElementById("spAskOk").classList.contains("dgr")'),
    '再开改密码, 确定键回到主键样式(危险样式不残留)');
  await click('#spAskCancel');
  await sleep(200);
  await click('#spUsersBody [data-a="del"]');
  await sleep(300);
  await click('#spAskOk');
  await sleep(900);
  t = await text('#spUsersBody');
  ok(t.indexOf('alice') < 0, '账号已删除', t.slice(0, 160));

  await click('#spNav [data-sec="folders"]');
  await sleep(600);
  await shot('write-folders');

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
