/* 托盘 -> 网页设置页的入口检查 (2026-10-21)
   tray.ps1 的菜单"打开设置..."只有一个能力: 拼出 http://127.0.0.1:PORT/#set 让浏览器打开.
   页面必须认这个 hash 直接弹设置页 -- 而 hash 这一个位置本来是给**目录名**用的
   (#/子文件夹名), 所以这条链最容易坏在一个很笨的地方: #set 被当成一个叫 set 的文件夹,
   页面弹一句"找不到目录 set", 设置页根本不开, 而托盘那边看不出任何异常.

   这一支就钉住三件事:
     ① 带 #set 进来 -> 设置页自动开 + hash 被清掉 + 底层列表照常加载(不是错误页)
     ② 页面已经开着时 hash 变成 #set(hashchange 那条路) -> 也能开
     ③ 空列表那颗"添加文件夹..."按钮(data-open-set="folders")真的能把设置页开到共享文件夹分区
        -- 一个文件夹都没有时页面上没有文件可点, 电脑端的设置入口在灯箱里,
           没有这颗按钮就是条死路

   ⚠ 只读: 不点任何保存 / 删除 / 重建.
   用法: node test/sethash.mjs      (BASE 默认 http://127.0.0.1:8799/)
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sethash.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:8799/';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const PORT = Number(process.env.CDP_PORT || 9336);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'lanshelf-sethash');

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-sethash-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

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
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 300));
    }
    return d.result ? d.result.value : undefined;
  };

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];'
      + 'addEventListener("error",function(e){__errs.push(String(e.message||e.error));});'
      + 'addEventListener("unhandledrejection",function(e){__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });

  /* 2026-12-10 修正: 加两个字段, 让断言能区分"主页内嵌浮层"与"独立设置页文档".
     2026-11-03 的"设置页抽离"把 #set 的行为从**页内浮层**改成**导航到 /settings**,
     那是只带 #setPage 子树的独立文档 (body[data-page=settings], 只有 4 个元素),
     里面本来就没有 #main. 本文件写于 2026-10-21, 早于那次抽离, 所以旧断言
     "底层列表照常加载(mainKids > 0)" 在独立文档里永远为假 -- 那不是产品缺陷,
     是断言在量一个已经不存在的结构. */
  const snap = `JSON.stringify({
    show: document.getElementById('setPage').classList.contains('show'),
    hash: location.hash,
    sec: (typeof SP === 'object' && SP) ? SP.sec : '',
    foldersHidden: document.getElementById('spFolders') ? document.getElementById('spFolders').hidden : null,
    mainTxt: (document.getElementById('main') || {}).innerText || '',
    mainKids: (document.getElementById('main') || {}).childElementCount || 0,
    path: location.pathname,
    isSetDoc: document.body.dataset.page === 'settings'
  })`;

  /* ① 带 #set 冷启动进来 */
  await cmd('Page.navigate', { url: BASE + '?t=' + Date.now() + '#set' });
  await sleep(2600);
  let s = JSON.parse(await EV(snap) || '{}');
  ok(s.show === true, '① 带 #set 进来: 设置页自动打开了', 'show=' + s.show);
  /* ①-a hash: 要钉的是"#set 没留在地址栏"(否则刷新又弹一次), 而不是"hash 恰好是空串".
     2026-11-07 的"前进/刷新恢复激活闭环"引入了 #~N 这个历史条目续号标记 (见 index.html
     里 spUrlSeq 那段), 所以地址栏现在带一个 #~1 是**设计**, 不是残留. 判据改成"不含 set". */
  ok(!/set/i.test(s.hash), '① hash 里没有残留 set(不是 #set 留在地址栏)',
    'hash=' + JSON.stringify(s.hash));
  /* ①-b 底层列表: 2026-11-03 抽离之后 #set 导航到 /settings 独立文档, 那里没有 #main.
     所以分两条判:
       - 独立设置页文档 (isSetDoc): 断言它**不该**有 #main, 且页面不是错误页;
       - 万一将来又改回页内浮层: 断言底层列表照常加载 (保留原来的判据). */
  if (s.isSetDoc) {
    ok(s.path === '/settings' && s.mainKids === 0 && !/找不到目录/.test(s.mainTxt),
      '① 独立设置页文档: 路径是 /settings 且没有 #main(抽离后的正确形态)',
      'path=' + s.path + ' mainKids=' + s.mainKids);
  } else {
    ok(s.mainKids > 0 && !/找不到目录/.test(s.mainTxt),
      '① 页内浮层形态: 底层列表照常加载(没把 set 当目录)', (s.mainTxt || '').slice(0, 60));
  }

  /* ② 关掉 -> 再让 hash 变成 #set(hashchange 那条路) */
  await EV('document.getElementById("spBack").click()');
  await sleep(700);
  s = JSON.parse(await EV(snap) || '{}');
  ok(s.show === false, '② 返回键关掉了设置页');
  ok(s.hash === '', '② 关掉后地址栏没有残留 #set', 'hash=' + JSON.stringify(s.hash));
  await EV('location.hash = "#set"');
  await sleep(900);
  s = JSON.parse(await EV(snap) || '{}');
  ok(s.show === true, '② 页面已开着时 hash 变 #set 也能开(hashchange 那条路)', 'show=' + s.show);

  /* ③ 空列表那颗按钮的委托链路: 真按钮是渲染空状态时 innerHTML 造出来的, 这里造一颗同构的 */
  await EV('(function(){ var s=document.getElementById("spBack"); if(s) s.click(); })()');
  await sleep(700);
  await EV(`(function(){
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'tmpAddBtn'; b.className = 'btn'; b.setAttribute('data-open-set', 'folders');
    b.textContent = '添加文件夹...';
    document.getElementById('main').appendChild(b);
    return true;
  })()`);
  await EV('document.getElementById("tmpAddBtn").click()');
  await sleep(1400);
  s = JSON.parse(await EV(snap) || '{}');
  ok(s.show === true, '③ 点"添加文件夹..."打开了设置页(委托监听生效)', 'show=' + s.show);
  ok(s.sec === 'folders' && s.foldersHidden === false, '③ 直接落在共享文件夹分区', 'sec=' + s.sec + ' hidden=' + s.foldersHidden);
  await EV('(function(){ var b=document.getElementById("tmpAddBtn"); if(b) b.remove(); })()');

  /* 全流程不许有 JS 异常 */
  const errs = await EV('JSON.stringify(window.__errs || [])');
  ok(errs === '[]', '没有 JS 异常 / 未处理的 Promise 拒绝', errs);

  const r = await cmd('Page.captureScreenshot', { format: 'png' });
  const shotPath = path.join(OUT, 'sethash.png');
  fs.writeFileSync(shotPath, Buffer.from(r.result.data, 'base64'));
  console.log('  截图: ' + shotPath);

  ws.close();
} catch (e) {
  fail++;
  console.log('  XX  异常: ' + (e && e.message ? e.message : e));
} finally {
  try { chrome.kill(); } catch (_) {}
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
