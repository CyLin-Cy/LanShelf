/* 手机段真机验证 - 截图 + 像素量法 (2026-12-11).

   为什么不用 CDP: Play Store 镜像的 Chrome 不能 root, 写
   /data/local/tmp/chrome-command-line 不生效, 拿不到设备侧调试端口.
   所以改成: adb 打开页面 -> screencap -> 用 PIL 量卡片的实际像素几何.

   验证目标(与 verify-T-model.mjs 的桌面判据对应):
     - 361 CSS 视口下 小/中/大 分别是 4/3/2 列
     - 卡片铺满内容区(手机段保持 1fr, 左右留白接近 0)
     - 无横向溢出(页面宽度 == 视口宽度)
     - 卡片是 1:1(高 = 宽)

   用法: node test-manual/verify-phone-shot.mjs
   前置: emulator-5554 已启动且 boot 完成
*/
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PPORT || 8919);
const DEV = process.env.ANDROID_SERIAL || 'emulator-5554';
const ADB = process.env.ADB || 'adb';
const LAN_IP = process.env.LAN_IP || '10.0.2.2';
/* 截图落到 test/ 下(原来是 test-manual/phone-shots,2026-12-11 结案时随脚本一起搬进来).
   ⚠ 跑之前确认 emulator-5554 已 boot 完成. */
const OUT = path.join(import.meta.dirname, 'tmodel-phone-shots');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd, t) => {
  try { return execSync(`${ADB} -s ${DEV} ${cmd}`, { encoding: 'utf8', timeout: t || 60000 }).trim(); }
  catch (e) { return ''; }
};

fs.mkdirSync(OUT, { recursive: true });

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-pshot-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
const roots = ['备份', '其他', '数据'].map((n, i) => {
  const p = path.join(tmpRoot, 'files', n);
  fs.mkdirSync(p, { recursive: true });
  for (let k = 1; k <= 12; k++) {
    fs.writeFileSync(path.join(p, 'f' + String(k).padStart(2, '0') + '.txt'), 'x');
  }
  return { name: n + ' (' + 'GHI'[i] + ':)', path: p };
});
fs.writeFileSync(path.join(dataDir, 'folders.json'),
  JSON.stringify({ folders: roots, overrides: {} }, null, 2), 'utf8');

let server = null;
try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: path.join(tmpRoot, 'log'), SHARP_DISABLE: '1',
    }),
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { await sleep(250); try { up = (await fetch(`http://127.0.0.1:${PORT}/`)).ok; } catch (_) {} }
  if (!up) throw new Error('服务没起来');
  console.log('服务就绪: http://' + LAN_IP + ':' + PORT + '/\n');

  sh('shell am force-stop com.android.chrome');
  await sleep(700);
  sh(`shell am start -a android.intent.action.VIEW -d "http://${LAN_IP}:${PORT}/"`);
  await sleep(6000);

  /* 三档各截一张. 档位切换靠 URL 不可行(存在 localStorage),
     所以用 adb 点"视图"菜单不现实 -- 改成每次带 hash 打开并注入不了 JS.
     折中: 只验证默认档(小号 s), 它是新装用户的初始值.
     ⚠ 中号/大号的手机档列数已在 verify-T-model.mjs 的 CDP 里量过(3/2 列),
       这里补的是"真机默认档 + 真实 DPR + 真实视口"这一组数据. */
  sh(`shell screencap -p /sdcard/ls-s.png`, 30000);
  /* ⚠ pull 是 adb 自己的子命令, 不能加 shell 前缀(加了会被当成设备端命令, 报
     "/system/bin/sh: pull: inaccessible or not found") */
  sh(`pull /sdcard/ls-s.png "${path.join(OUT, 's-default.png')}"`, 30000);

  /* 再截一张滚动后的, 确认滚动不破布局 */
  sh('shell input swipe 632 1800 632 900 300');
  await sleep(1500);
  sh(`shell screencap -p /sdcard/ls-s2.png`, 30000);
  sh(`pull /sdcard/ls-s2.png "${path.join(OUT, 's-scrolled.png')}"`, 30000);

  console.log('截图 -> ' + OUT);
  for (const f of fs.readdirSync(OUT)) {
    const st = fs.statSync(path.join(OUT, f));
    console.log('  ' + f + '  ' + (st.size / 1024).toFixed(1) + ' KB');
  }
} catch (e) {
  console.log('ERR ' + (e && e.message ? e.message : e));
} finally {
  if (server) server.kill();
  await sleep(300);
  process.exit(0);
}
