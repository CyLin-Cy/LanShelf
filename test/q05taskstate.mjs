#!/usr/bin/env node
/* Q-05 任务状态机专项 (核心竞态):
   1) 两个并发 prevMove 预检期间只允许一个进入搬运, 另一个 409; 搬运完成且登记清理;
   2) 两个并发外挂 ASS 字幕转换单飞: 两个都 ready, 只抽一次;
   3) 两个并发内嵌字幕提取单飞: 两个都 ready, 只抽一次.
   全程临时目录, 需要本机 ffmpeg/ffprobe. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q05taskstate.mjs)');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q05-'));
const dir = path.join(tmp, 'inst');
const dataDir = path.join(dir, 'data');
const cacheDir = path.join(dir, 'cache');
const mediaDir = path.join(dir, 'media');
const oldDir = path.join(dir, 'oldcache');
for (const d of [dataDir, cacheDir, mediaDir, oldDir, path.join(dir, 'localappdata')]) fs.mkdirSync(d, { recursive: true });

// 旧位置夹具: 150 个白名单缓存文件, 让预检/搬运有真实工作窗口.
const hex40 = (n) => n.toString(16).padStart(40, '0');
for (let i = 0; i < 150; i++) {
  const p = path.join(oldDir, 'jpg', 'aa', hex40(i) + '.webp');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.alloc(8192, i & 255));
}
fs.writeFileSync(path.join(dataDir, 'thumbs.json'), JSON.stringify({ prevDir: oldDir }));

// 媒体夹具: 小 MP4 + 带内嵌字幕的 MKV + 外挂 ASS.
const clip = path.join(mediaDir, 'clip.mp4');
let r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip], { encoding: 'utf8' });
ok(r.status === 0 && fs.existsSync(clip), '生成视频夹具', r.stderr || r.error);
const srt = path.join(mediaDir, 'sub.srt');
fs.writeFileSync(srt, '1\n00:00:00,000 --> 00:00:00,800\nhello embedded subtitle\n\n', 'utf8');
const mkv = path.join(mediaDir, 'withsub.mkv');
r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', clip, '-i', srt, '-c:v', 'copy', '-c:s', 'srt', mkv], { encoding: 'utf8' });
ok(r.status === 0 && fs.existsSync(mkv), '生成带内嵌字幕的 MKV 夹具', r.stderr || r.error);
const extVid = path.join(mediaDir, 'ext.mp4');
fs.copyFileSync(clip, extVid);
const ass = [
  '[Script Info]', 'ScriptType: v4.00+', '',
  '[V4+ Styles]',
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  'Style: Default,Arial,20,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,1', '',
  '[Events]',
  'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  'Dialogue: 0,0:00:00.00,0:00:00.80,Default,,0,0,0,,hello ass subtitle', '',
].join('\n');
fs.writeFileSync(path.join(mediaDir, 'ext.ass'), ass, 'utf8');

const port = 8903;
const outFile = path.join(dir, 'server.out.log');
const outFd = fs.openSync(outFile, 'a');
const errFd = fs.openSync(path.join(dir, 'server.err.log'), 'a');
const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  cwd: ROOT,
  env: Object.assign({}, process.env, {
    PORT: String(port), HOST: '127.0.0.1', LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
    LANSHELF_LOG_DIR: dir, LOCALAPPDATA: path.join(dir, 'localappdata'), BROWSE_ROOT: mediaDir,
    SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
  }),
  stdio: ['ignore', outFd, errFd],
});
fs.closeSync(outFd); fs.closeSync(errFd);
let exited = false;
child.on('exit', () => { exited = true; });
function req(method, pathname, body) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
  const hs = { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' };
  if (payload) { hs['Content-Type'] = 'application/json'; hs['Content-Length'] = payload.length; }
  return new Promise((resolve) => {
    const rq = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: hs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, json, text });
      });
    });
    rq.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
    if (payload) rq.write(payload);
    rq.end();
  });
}
async function waitUp(ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !exited) {
    const rr = await req('GET', '/api/stats');
    if (rr.status === 200) return true;
    await sleep(150);
  }
  return false;
}
const outText = () => { try { return fs.readFileSync(outFile, 'utf8'); } catch { return ''; } };
const countIn = (re) => (outText().match(re) || []).length;
/* Log lines go through the async log queue; poll briefly instead of reading once right after the response. */
const waitCount = async (re, want, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms && countIn(re) < want) await sleep(50);
  return countIn(re);
};

try {
  ok(await waitUp(), '实例启动');
  const q = encodeURIComponent;

  console.log('\n== 1. 并发 prevMove: 预检占位, 只允许一个 ==');
  const g0 = await req('GET', '/api/thumbcache');
  ok(g0.status === 200 && g0.json && g0.json.prevFiles === 150, '前提: 旧位置有 150 个缓存文件', g0.text.slice(0, 200));
  const two = await Promise.all([
    req('POST', '/api/thumbcache', { action: 'prevMove' }),
    req('POST', '/api/thumbcache', { action: 'prevMove' }),
  ]);
  const codes = two.map((x) => x.status).sort((a, b) => a - b);
  ok(codes[0] === 200 && codes[1] === 409, '两个并发 prevMove 返回 200 与 409', JSON.stringify(two.map((x) => [x.status, x.json])));
  let finalJob = null;
  for (let i = 0; i < 120; i++) {
    await sleep(150);
    const g = await req('GET', '/api/thumbcache');
    finalJob = g.json && g.json.prevMove;
    if (finalJob && finalJob.state && finalJob.state !== 'running') break;
  }
  ok(finalJob && finalJob.state === 'done', '搬运最终 done (未被第二个请求改成 error)', JSON.stringify(finalJob));
  ok(finalJob && finalJob.moved === 150 && finalJob.done === 150, '150 个文件全部搬走', JSON.stringify(finalJob && { moved: finalJob.moved, done: finalJob.done, error: finalJob.error }));
  const g1 = await req('GET', '/api/thumbcache');
  ok(g1.json && g1.json.prevDir === '' && g1.json.prevFiles === 0, '完成后旧位置登记清空', g1.text.slice(0, 160));
  const movedFile = path.join(cacheDir, '.thumbcache', 'jpg', 'aa', hex40(0) + '.webp');
  const altMoved = path.join(cacheDir, 'jpg', 'aa', hex40(0) + '.webp');
  ok(fs.existsSync(movedFile) || fs.existsSync(altMoved), '产物确实落入新缓存位置', movedFile);
  ok(!fs.existsSync(path.join(oldDir, 'jpg', 'aa', hex40(0) + '.webp')), '源文件已删');

  console.log('\n== 2. 并发外挂 ASS 字幕: 单飞只抽一次 ==');
  const extUrl = '/api/subtitle/ext?rel=' + q('media/ext.mp4') + '&name=' + q('ext.ass');
  const beforeExt = countIn(/外挂字幕已抽出:ext\.mp4/g);
  const extTwo = await Promise.all([req('GET', extUrl), req('GET', extUrl)]);
  ok(extTwo.every((x) => x.status === 200 && x.json && x.json.ready === true), '两个并发请求都 ready', JSON.stringify(extTwo.map((x) => [x.status, x.json])));
  const afterExt = await waitCount(/外挂字幕已抽出:ext\.mp4/g, beforeExt + 1, 3000);
  ok(afterExt - beforeExt === 1, '外挂 ASS 只转换/记录一次', `${beforeExt} -> ${afterExt}`);
  const extFile = await req('GET', '/api/subtitle/ext/file?rel=' + q('media/ext.mp4') + '&name=' + q('ext.ass'));
  ok(extFile.status === 200 && /hello ass subtitle/.test(extFile.text), '外挂字幕文件可读且内容正确', extFile.text.slice(0, 120));

  console.log('\n== 3. 并发内嵌字幕提取: 单飞只抽一次 ==');
  const embUrl = '/api/subtitle?rel=' + q('media/withsub.mkv') + '&track=0';
  const beforeEmb = countIn(/字幕已抽出:withsub\.mkv/g);
  const embTwo = await Promise.all([req('GET', embUrl), req('GET', embUrl)]);
  ok(embTwo.every((x) => x.status === 200 && x.json && x.json.ready === true), '两个并发请求都 ready', JSON.stringify(embTwo.map((x) => [x.status, x.json])));
  const afterEmb = await waitCount(/字幕已抽出:withsub\.mkv/g, beforeEmb + 1, 3000);
  ok(afterEmb - beforeEmb === 1, '内嵌字幕只提取/记录一次', `${beforeEmb} -> ${afterEmb}`);
  const embFile = await req('GET', '/api/subtitle/file?rel=' + q('media/withsub.mkv') + '&track=0');
  ok(embFile.status === 200 && /hello embedded subtitle/.test(embFile.text), '内嵌字幕文件可读且内容正确', embFile.text.slice(0, 120));
} finally {
  if (!exited) { try { await req('POST', '/api/shutdown', {}); } catch {} await sleep(1200); }
  if (!exited) { try { child.kill(); } catch {} }
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
console.log(`\nq05taskstate: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
