/* T-20261216-03 config-store 回归: 配置持久化基础设施从 server.js 提取后行为等价.
 * 只用临时目录与故障桩, 不碰真实 config/ 与运行中服务.
 * 用法: node test/configstore.mjs
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/configstore.mjs)');
  process.exit(0);
}
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createConfigStore } = require(path.join(ROOT, 'src', 'config-store.js'));
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-configstore-'));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 400)); }
};

/* 内存 fs 桩: 记录调用顺序, 可注入写/改名/删除失败. */
function fakeFs(behavior) {
  const b = behavior || {};
  const calls = [];
  const files = new Map();
  return {
    calls, files,
    writeFileSync(p, body, enc) {
      calls.push(['write', path.basename(p), enc]);
      if (b.failWrite) { const e = new Error('ENOSPC: injected write failure'); e.code = 'ENOSPC'; throw e; }
      files.set(p, String(body));
    },
    renameSync(from, to) {
      calls.push(['rename', path.basename(from), path.basename(to)]);
      if (b.failRename) { const e = new Error('EPERM: injected rename failure'); e.code = 'EPERM'; throw e; }
      if (!files.has(from)) { const e = new Error('ENOENT: missing tmp'); e.code = 'ENOENT'; throw e; }
      files.set(to, files.get(from)); files.delete(from);
    },
    unlinkSync(p) {
      calls.push(['unlink', path.basename(p)]);
      if (b.failUnlink) { const e = new Error('EPERM: injected unlink failure'); e.code = 'EPERM'; throw e; }
      files.delete(p);
    },
  };
}

/* ---------- 1. 原子写成功路径 ---------- */
console.log('\n== 原子写: 写临时文件 -> 改名 -> 广播 ==');
{
  const f = fakeFs();
  const events = [];
  const logs = [];
  const store = createConfigStore({ fsImpl: f, onWritten: (file) => events.push(['broadcast', file]), log: (m) => logs.push(m) });
  const target = path.join('X:', 'cfg', 'thumbs.json');
  store.writeFileAtomic(target, '{"a":1}');
  ok(f.calls.length === 2 && f.calls[0][0] === 'write' && f.calls[0][1] === 'thumbs.json.tmp' && f.calls[0][2] === 'utf8', '先写 <file>.tmp, utf8', JSON.stringify(f.calls));
  ok(f.calls[1][0] === 'rename' && f.calls[1][1] === 'thumbs.json.tmp' && f.calls[1][2] === 'thumbs.json', '再把 .tmp rename 成目标文件', JSON.stringify(f.calls[1]));
  ok(f.files.get(target) === '{"a":1}' && !f.files.has(target + '.tmp'), '目标内容正确且不残留 .tmp');
  ok(events.length === 1 && events[0][1] === target, '写盘成功后按原 file 路径回调广播一次', JSON.stringify(events));
  ok(logs.length === 0, '成功路径不写日志');
}

/* ---------- 2. 写失败: 清理 .tmp 并抛出原始错误 ---------- */
console.log('\n== 写失败: 清理 .tmp, 抛出原始错误, 不广播 ==');
{
  const f = fakeFs({ failWrite: true });
  const events = [];
  const logs = [];
  const store = createConfigStore({ fsImpl: f, onWritten: () => events.push('b'), log: (m) => logs.push(m) });
  const target = path.join('X:', 'cfg', 'search.json');
  f.files.set(target, '{"old":true}');
  let err = null;
  try { store.writeFileAtomic(target, '{"new":true}'); } catch (e) { err = e; }
  ok(err && err.code === 'ENOSPC' && /injected write failure/.test(err.message), '写失败原样抛出 fs 错误', err && err.message);
  ok(f.calls.some((c) => c[0] === 'unlink' && c[1] === 'search.json.tmp'), '失败后尝试清理 .tmp', JSON.stringify(f.calls));
  ok(f.files.get(target) === '{"old":true}' && !f.files.has(target + '.tmp'), '旧文件保持不变且无 .tmp 残留');
  ok(events.length === 0, '写失败不触发广播');
  ok(logs.length === 0, '原子写本身不写日志 (由上层 persistCfgOrThrow 负责)');
}

/* ---------- 3. rename 失败: 清理 .tmp 并抛出 ---------- */
console.log('\n== rename 失败: 清理 .tmp, 旧文件不变, 不广播 ==');
{
  const f = fakeFs({ failRename: true });
  const events = [];
  const store = createConfigStore({ fsImpl: f, onWritten: () => events.push('b') });
  const target = path.join('X:', 'cfg', 'theme.json');
  f.files.set(target, '{"default":"auto"}');
  let err = null;
  try { store.writeFileAtomic(target, '{"default":"dark"}'); } catch (e) { err = e; }
  ok(err && err.code === 'EPERM', 'rename 失败抛出原错误', err && err.message);
  ok(!f.files.has(target + '.tmp') && f.files.get(target) === '{"default":"auto"}', 'rename 失败后 .tmp 已清理, 目标保持旧内容', JSON.stringify([...f.files.keys()]));
  ok(events.length === 0, 'rename 失败不广播');
  ok(f.calls.map((c) => c[0]).join(',') === 'write,rename,unlink', '调用顺序 write -> rename -> unlink', JSON.stringify(f.calls));
}

/* ---------- 4. 清理 .tmp 自身失败不覆盖原始错误 ---------- */
console.log('\n== 清理失败: 原始写错误不被清理错误覆盖 ==');
{
  const f = fakeFs({ failWrite: true, failUnlink: true });
  const store = createConfigStore({ fsImpl: f });
  let err = null;
  try { store.writeFileAtomic(path.join('X:', 'a.json'), 'x'); } catch (e) { err = e; }
  ok(err && err.code === 'ENOSPC', '抛出的是写失败 ENOSPC 而非清理失败 EPERM', err && err.code + ' ' + err.message);
  ok(f.calls.some((c) => c[0] === 'unlink'), '清理动作确实被尝试');
}

/* ---------- 5. 广播失败不影响写盘成功, 只记日志 ---------- */
console.log('\n== 广播失败: 写盘仍成功, 日志记录 sync commit error ==');
{
  const f = fakeFs();
  const logs = [];
  const store = createConfigStore({ fsImpl: f, onWritten: () => { throw new Error('broadcast boom'); }, log: (m) => logs.push(m) });
  const target = path.join('X:', 'cfg', 'folders.json');
  let threw = null;
  try { store.writeFileAtomic(target, '{"folders":[]}'); } catch (e) { threw = e; }
  ok(threw === null, '广播抛错不向外传播');
  ok(f.files.get(target) === '{"folders":[]}', '目标文件已成功写入');
  ok(logs.length === 1 && /^sync commit error: broadcast boom$/.test(logs[0]), '日志为 sync commit error: <message>', logs.join(' | '));
}

/* ---------- 6. 无 onWritten 时不报错 ---------- */
console.log('\n== 未注入广播回调: 正常写盘 ==');
{
  const f = fakeFs();
  const store = createConfigStore({ fsImpl: f });
  store.writeFileAtomic(path.join('X:', 'a.json'), 'ok');
  ok(f.files.get(path.join('X:', 'a.json')) === 'ok', '无广播回调也可写盘');
  const store2 = createConfigStore();
  ok(typeof store2.writeFileAtomic === 'function' && typeof store2.persistCfgOrThrow === 'function' && typeof store2.sendCfgSaveError === 'function', '无参数创建返回三个函数');
}

/* ---------- 7. persistCfgOrThrow 成功路径 ---------- */
console.log('\n== persistCfgOrThrow: 成功直接返回, 不写日志 ==');
{
  const logs = [];
  const store = createConfigStore({ log: (m) => logs.push(m) });
  let got = null;
  const r = store.persistCfgOrThrow('thumbs.json', (cfg) => { got = cfg; }, { videoSecond: 5 });
  ok(r === undefined && got && got.videoSecond === 5, 'writer 收到原 cfg 对象', JSON.stringify(got));
  ok(logs.length === 0, '成功不写日志');
}

/* ---------- 8. persistCfgOrThrow 失败路径 ---------- */
console.log('\n== persistCfgOrThrow: 包装为 httpStatus=500, httpMessage 与日志一致 ==');
{
  const logs = [];
  const store = createConfigStore({ log: (m) => logs.push(m) });
  let err = null;
  try { store.persistCfgOrThrow('search.json', () => { throw new Error('EACCES: denied'); }, {}); } catch (e) { err = e; }
  ok(err instanceof Error, '抛出 Error 实例');
  ok(err && err.httpStatus === 500, 'err.httpStatus === 500', err && err.httpStatus);
  ok(err && err.httpMessage === '写入 search.json 失败: EACCES: denied', 'httpMessage 形如 写入 <label> 失败: <message>', err && err.httpMessage);
  ok(err && err.message === err.httpMessage, 'message 与 httpMessage 相同', err && err.message);
  ok(logs.length === 1 && logs[0] === err.httpMessage, '日志记录同一条消息一次', logs.join(' | '));
  ok(err && !('refused' in err) && !('status' in err), '不夹带播放准入专用字段');
}

/* ---------- 9. persistCfgOrThrow 非 Error 抛出值 ---------- */
console.log('\n== persistCfgOrThrow: 非 Error 抛出值仍包装 ==');
{
  const logs = [];
  const store = createConfigStore({ log: (m) => logs.push(m) });
  let err = null;
  try { store.persistCfgOrThrow('theme.json', () => { throw 'raw-string'; }, {}); } catch (e) { err = e; }
  ok(err && err.httpStatus === 500 && err.httpMessage === '写入 theme.json 失败: raw-string', '字符串抛出值包装为 500 消息', err && err.httpMessage);
  ok(logs.length === 1 && logs[0] === '写入 theme.json 失败: raw-string', '日志同消息');
}

/* ---------- 10. sendCfgSaveError 有 httpStatus ---------- */
console.log('\n== sendCfgSaveError: 有 httpStatus 转响应 ==');
{
  const store = createConfigStore();
  const sent = [];
  const res = { fake: 'res' };
  const r = store.sendCfgSaveError(res, { httpStatus: 500, httpMessage: '写入 thumbs.json 失败: x' }, (rr, status, msg) => { sent.push([rr, status, msg]); return 'sent'; });
  ok(r === 'sent' && sent.length === 1 && sent[0][0] === res && sent[0][1] === 500 && sent[0][2] === '写入 thumbs.json 失败: x', '调用 sendError(res, 500, httpMessage)', JSON.stringify(sent));
}

/* ---------- 11. sendCfgSaveError 无 httpMessage 时用默认文案 ---------- */
console.log('\n== sendCfgSaveError: 缺 httpMessage 用默认文案 ==');
{
  const store = createConfigStore();
  const sent = [];
  store.sendCfgSaveError({}, { httpStatus: 503 }, (rr, status, msg) => { sent.push([status, msg]); });
  ok(sent.length === 1 && sent[0][0] === 503 && sent[0][1] === '配置写入失败', '默认文案 配置写入失败', JSON.stringify(sent));
}

/* ---------- 12. sendCfgSaveError 非持久化错误原样抛出 ---------- */
console.log('\n== sendCfgSaveError: 无 httpStatus 原样抛出 ==');
{
  const store = createConfigStore();
  let called = false;
  const boom = new Error('not a persistence error');
  let err = null;
  try { store.sendCfgSaveError({}, boom, () => { called = true; }); } catch (e) { err = e; }
  ok(err === boom, '同一 Error 实例被抛出');
  ok(called === false, '不调用 sendError');
  let err2 = null;
  try { store.sendCfgSaveError({}, { httpStatus: '500' }, () => { called = true; }); } catch (e) { err2 = e; }
  ok(err2 && err2.httpStatus === '500' && called === false, '非整数 httpStatus 视为无 httpStatus 并原样抛出');
}

/* ---------- 13. 真实临时目录: 写读与失败清理 ---------- */
console.log('\n== 真实临时目录: 原子写成功, 失败清理, 旧值保留 ==');
{
  const dir = path.join(OUT, 'real');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, 'thumbs.json');
  const events = [];
  const logs = [];
  const store = createConfigStore({ onWritten: (file) => events.push(file), log: (m) => logs.push(m) });
  store.writeFileAtomic(target, JSON.stringify({ videoSecond: 4 }));
  ok(JSON.parse(fs.readFileSync(target, 'utf8')).videoSecond === 4 && !fs.existsSync(target + '.tmp'), '真实目录写入成功且无 .tmp 残留');
  ok(events.length === 1 && events[0] === target, '真实目录写入触发广播回调');
  // 把 .tmp 路径构造成目录, 使 writeFileSync 失败 (与 p0fix P0-2 同一手法)
  fs.mkdirSync(target + '.tmp');
  let err = null;
  try { store.writeFileAtomic(target, JSON.stringify({ videoSecond: 9 })); } catch (e) { err = e; }
  ok(err && err.code === 'EISDIR', '临时路径为目录时写失败抛出 EISDIR', err && err.code);
  ok(JSON.parse(fs.readFileSync(target, 'utf8')).videoSecond === 4, '失败后磁盘旧 JSON 保持 4');
  ok(events.length === 1, '失败不新增广播');
  fs.rmdirSync(target + '.tmp');
  store.writeFileAtomic(target, JSON.stringify({ videoSecond: 7 }));
  ok(JSON.parse(fs.readFileSync(target, 'utf8')).videoSecond === 7 && events.length === 2, '恢复可写后新值写入并再次广播');
}

/* ---------- 14. 模块独立性: 不读取 server.js 私有全局 ---------- */
console.log('\n== 模块独立性 ==');
{
  const src = fs.readFileSync(path.join(ROOT, 'src', 'config-store.js'), 'utf8');
  ok(!/\bsyncBroadcastForFile\b/.test(src) && !/\bFILE_SYNC_KEYS\b/.test(src) && !/\bbroadcastInvalidate\b/.test(src), '模块源码不引用 server.js 的广播实现');
  ok(!/require\(['"]\.\.\/server/.test(src), '模块不 require server.js');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(srv.includes("require('./src/config-store')") && srv.includes('createConfigStore({'), 'server.js 引用并创建 config-store');
  const m = srv.match(/function writeFileAtomic\(file, body\) \{[\s\S]*?\n\}/);
  ok(m && /configStore\.writeFileAtomic\(file, body\)/.test(m[0]) && m[0].split('\n').length <= 5, 'server.js writeFileAtomic 仅薄转发', m && m[0]);
  const p = srv.match(/function persistCfgOrThrow\(label, writer, cfg\) \{[\s\S]*?\n\}/);
  ok(p && /configStore\.persistCfgOrThrow\(label, writer, cfg\)/.test(p[0]) && p[0].split('\n').length <= 5, 'server.js persistCfgOrThrow 仅薄转发', p && p[0]);
  const s = srv.match(/function sendCfgSaveError\(res, e\) \{[\s\S]*?\n\}/);
  ok(s && /configStore\.sendCfgSaveError\(res, e, sendError\)/.test(s[0]) && s[0].split('\n').length <= 5, 'server.js sendCfgSaveError 仅薄转发', s && s[0]);
}

try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* */ }
console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
