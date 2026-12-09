/* Dedicated VISIBLE real Chrome for LanShelf OS-level mouse/keyboard testing.
   Uses its own profile + CDP port so it never collides with the sample Chrome. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
if (!CHROME) { console.log('Chrome not found'); process.exit(1); }

const PROFILE = process.env.PROFILE_DIR || path.join(os.tmpdir(), 'lanshelf-real-ui-profile');
const CDP_PORT = Number(process.env.CDP_PORT || 9451);
const START_URL = process.env.START_URL || 'http://127.0.0.1:8787/';

/* Second line of defence for the "Chrome didn't shut down correctly" bubble:
   the bubble is driven purely by a marker in the profile -- Default/Preferences
   -> profile.exit_type = "Crashed" (verified 2026-11-07). Rewriting it to "Normal"
   before launch makes the bubble impossible even on Chrome builds that ignore the
   --hide-crash-restore-bubble flag. Skipped when NO_HIDE_BUBBLE=1 (we WANT it then). */
function clearCrashMarker() {
  if (process.env.NO_HIDE_BUBBLE === '1') return 'skipped (NO_HIDE_BUBBLE=1)';
  const pref = path.join(PROFILE, 'Default', 'Preferences');
  if (!fs.existsSync(pref)) return 'no profile yet';
  try {
    const j = JSON.parse(fs.readFileSync(pref, 'utf8'));
    const cur = j.profile && j.profile.exit_type;
    if (!j.profile || cur === 'Normal') return 'already normal (' + cur + ')';
    j.profile.exit_type = 'Normal';
    fs.writeFileSync(pref, JSON.stringify(j));
    return 'patched ' + cur + ' -> Normal';
  } catch (e) {
    return 'failed: ' + e.message;
  }
}
const marker = clearCrashMarker();

const chrome = spawn(CHROME, [
  '--remote-debugging-port=' + CDP_PORT,
  '--user-data-dir=' + PROFILE,
  '--no-first-run', '--no-default-browser-check',
  '--disable-features=Translate',
  /* "Chrome 未正确关闭 / 要恢复页面吗?"气泡必须别让它出来(2026-11-07 用户要求):
     它盖住右上角的工具栏, OS 级点击返回/前进会先打在这块浮层上 -> 点击落空或误触"恢复",
     真机测试结果直接作废. 两个 flag 都带上, 新旧 Chrome 各自认其中一个.
     NO_HIDE_BUBBLE=1 时不带 -- 只在"验证 dismissrestore 真能关它"时用. */
  ...(process.env.NO_HIDE_BUBBLE === '1' ? [] : [
    '--hide-crash-restore-bubble',
    '--disable-session-crashed-bubble',
  ]),
  '--window-position=80,60',
  '--window-size=1280,960',
  START_URL,
], { stdio: 'ignore' });

console.log('lanshelf chrome pid=' + chrome.pid + ' cdp=' + CDP_PORT + ' url=' + START_URL);
console.log('crash marker: ' + marker);
chrome.on('exit', (code) => console.log('lanshelf chrome exited code=' + code));

await new Promise(() => {});
