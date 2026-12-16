/* T-20261216-07 task-registry 回归: 任务队列与转封装任务登记表从 server.js 提取后行为等价.
 * 纯单元用注入桩 (日志, playTarget, toRel, 并发数); 不启动真实服务, 不碰真实 config/ 或运行中进程.
 * 用法: node test/taskregistry.mjs
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/taskregistry.mjs)');
  process.exit(0);
}
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const mod = require(path.join(ROOT, 'src', 'task-registry.js'));
const { createTaskRegistry, GEN_QUEUE_MAX, PLAY_QUEUE_MAX, PLAY_JOB_TTL_MS, PLAY_ERR_TTL_MS, PLAY_DONE_MAX } = mod;
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/* 注入桩: playTarget 以 abs + force 派生键, toRel 去掉前缀; 并发数可调. */
function make(opt) {
  const o = opt || {};
  const logs = [];
  const reg = createTaskRegistry({
    log: (...a) => logs.push(a.join(' ')),
    playTarget: (abs, st, audioIdx, force) => ({ key: `${abs}|a${audioIdx || 0}|${force ? 'force' : 'plain'}`, out: abs + '.out', shard: abs + '.shard' }),
    toRel: (abs) => String(abs).replace(/^X:\\media\\/, ''),
    genConcurrency: o.genConcurrency === undefined ? 2 : o.genConcurrency,
    playConcurrency: o.playConcurrency === undefined ? 1 : o.playConcurrency,
  });
  return { reg, logs };
}

/* ---------- 1. 常量 ---------- */
console.log('\n== 常量 ==');
{
  const { reg } = make();
  ok(GEN_QUEUE_MAX === 200 && PLAY_QUEUE_MAX === 20, '队列上限 GEN 200 / PLAY 20');
  ok(PLAY_JOB_TTL_MS === 5 * 60 * 1000 && PLAY_ERR_TTL_MS === 20 * 1000 && PLAY_DONE_MAX === 20, 'TTL 5 分钟 / 负缓存 20 秒 / 完成事件上限 20');
  ok(reg.GEN_CONCURRENCY === 2 && reg.PLAY_CONCURRENCY === 1 && reg.GEN_QUEUE_MAX === 200 && reg.PLAY_QUEUE_MAX === 20, '并发与上限由实例暴露');
  ok(reg.inFlight instanceof Map && reg.playJobs instanceof Map && reg.playProg instanceof Map && reg.playLoss instanceof Map && reg.playAbort instanceof Map && Array.isArray(reg.playDone), '六份状态容器类型正确');
  let err = null;
  try { createTaskRegistry({}); } catch (e) { err = e; }
  ok(err instanceof TypeError && /缺少依赖/.test(err.message), '缺依赖抛 TypeError', err && err.message);
  let err2 = null;
  try { createTaskRegistry({ log() {}, playTarget() {}, toRel() {}, genConcurrency: NaN, playConcurrency: 1 }); } catch (e) { err2 = e; }
  ok(err2 instanceof TypeError && /缺少并发数/.test(err2.message), '缺并发数抛 TypeError', err2 && err2.message);
}

/* ---------- 2. withGenSlot 并发 / FIFO / 结果透传 ---------- */
console.log('\n== withGenSlot 队列 ==');
{
  const { reg } = make({ genConcurrency: 2 });
  const d = [deferred(), deferred(), deferred(), deferred()];
  const started = [];
  const ps = d.map((x, i) => reg.withGenSlot(() => { started.push(i); return x.promise; }));
  await sleep(0);
  ok(started.join(',') === '0,1', '并发 2: 前两个立即开始, 后两个排队', started.join(','));
  ok(reg.getGenActive() === 2 && reg.getGenWaiting() === 2, 'genActive=2 genWaiting=2', `${reg.getGenActive()}/${reg.getGenWaiting()}`);
  d[1].resolve('r1');
  await sleep(0); await sleep(0);
  ok(started.join(',') === '0,1,2', '完成一个后按 FIFO 启动第 3 个', started.join(','));
  ok(reg.getGenActive() === 2 && reg.getGenWaiting() === 1, '回减后继续泵送: genActive=2 genWaiting=1');
  d[0].resolve('r0'); d[2].resolve('r2'); d[3].reject(new Error('boom'));
  const settled = await Promise.allSettled(ps);
  ok(settled[0].status === 'fulfilled' && settled[0].value === 'r0' && settled[1].value === 'r1' && settled[2].value === 'r2', '结果按 Promise 透传给各自调用方', JSON.stringify(settled.map((s) => s.status)));
  ok(settled[3].status === 'rejected' && settled[3].value === undefined && /boom/.test(settled[3].reason.message), '拒绝原因透传');
  await sleep(0);
  ok(reg.getGenActive() === 0 && reg.getGenWaiting() === 0, '全部结束后 genActive=0 genWaiting=0', `${reg.getGenActive()}/${reg.getGenWaiting()}`);
}

/* ---------- 3. withGenSlot 队列上限拒绝文案 ---------- */
console.log('\n== withGenSlot 队列满拒绝 ==');
{
  const { reg } = make({ genConcurrency: 1 });
  const hold = deferred();
  const first = reg.withGenSlot(() => hold.promise);
  const rest = [];
  for (let i = 0; i < GEN_QUEUE_MAX; i++) rest.push(reg.withGenSlot(() => Promise.resolve(i)));
  ok(reg.getGenActive() === 1 && reg.getGenWaiting() === GEN_QUEUE_MAX, '1 个在跑 + 200 个排队');
  let err = null;
  try { await reg.withGenSlot(() => Promise.resolve('x')); } catch (e) { err = e; }
  ok(err && err.message === '缩略图任务排队过多,请稍后再试', '第 201 个排队被拒绝, 文案一致', err && err.message);
  hold.resolve('done');
  const rs = await Promise.all([first, ...rest]);
  ok(rs.length === GEN_QUEUE_MAX + 1 && rs[0] === 'done' && rs[GEN_QUEUE_MAX] === GEN_QUEUE_MAX - 1, '已入队的全部按序完成');
  await sleep(0);
  ok(reg.getGenActive() === 0 && reg.getGenWaiting() === 0, '清空后计数归零');
}

/* ---------- 4. withGenSlot 任务抛同步异常 / 同步返回值 ---------- */
console.log('\n== withGenSlot 同步异常与同步返回值 ==');
{
  const { reg } = make({ genConcurrency: 1 });
  const a = reg.withGenSlot(() => { throw new Error('sync-fail'); });
  const b = reg.withGenSlot(() => 'plain-value');
  const sa = await Promise.allSettled([a, b]);
  ok(sa[0].status === 'rejected' && /sync-fail/.test(sa[0].reason.message), '任务同步抛错转为拒绝');
  ok(sa[1].status === 'fulfilled' && sa[1].value === 'plain-value', '任务同步返回值透传');
  await sleep(0);
  ok(reg.getGenActive() === 0, '异常后槽位回减');
}

/* ---------- 5. withPlaySlot 并发 / FIFO / key / 上限 ---------- */
console.log('\n== withPlaySlot 队列 ==');
{
  const { reg } = make({ playConcurrency: 1 });
  const d = [deferred(), deferred(), deferred()];
  const started = [];
  const ps = d.map((x, i) => reg.withPlaySlot(() => { started.push(i); return x.promise; }, 'key-' + i));
  await sleep(0);
  ok(started.join(',') === '0', '并发 1: 只有第 1 个开始', started.join(','));
  const q1 = reg.playQueueInfo();
  ok(q1.queue === 2 && q1.active === 1 && q1.max === 20 && q1.waiting === undefined, 'playQueueInfo(): queue 2 active 1 max 20 无 waiting', JSON.stringify(q1));
  const q2 = reg.playQueueInfo('key-1');
  ok(q2.waiting === true && q2.ahead === 0, 'playQueueInfo(key-1): waiting true ahead 0 (pos 从 0 起)', JSON.stringify(q2));
  const q3 = reg.playQueueInfo('key-2');
  ok(q3.waiting === true && q3.ahead === 1, 'playQueueInfo(key-2): ahead 1 (pos 从 0 起)', JSON.stringify(q3));
  const q4 = reg.playQueueInfo('key-0');
  ok(q4.waiting === false && q4.ahead === 0, '正在跑的 key-0 不在排队: waiting false ahead 0', JSON.stringify(q4));
  d[0].resolve('p0');
  await sleep(0); await sleep(0);
  ok(started.join(',') === '0,1' && reg.getPlayActive() === 1 && reg.getPlayWaiting() === 1, '第 1 个完成后启动第 2 个', started.join(','));
  d[1].resolve('p1'); d[2].resolve('p2');
  const rs = await Promise.all(ps);
  ok(rs.join(',') === 'p0,p1,p2', '结果按序透传');
  await sleep(0);
  ok(reg.getPlayActive() === 0 && reg.getPlayWaiting() === 0, '清空后计数归零');
  // 上限 20: 1 在跑 + 20 排队 = 21 个已接受, 第 22 个拒绝
  const hold = deferred();
  const pFirst = reg.withPlaySlot(() => hold.promise, 'k0');
  const rest = [];
  for (let i = 0; i < PLAY_QUEUE_MAX; i++) rest.push(reg.withPlaySlot(() => Promise.resolve(i), 'k' + (i + 1)));
  ok(reg.getPlayActive() === 1 && reg.getPlayWaiting() === PLAY_QUEUE_MAX, '1 个在跑 + 20 个排队');
  let err = null;
  try { await reg.withPlaySlot(() => Promise.resolve('x'), 'overflow'); } catch (e) { err = e; }
  ok(err && err.message === '转封装任务排队过多,请稍后再试', '第 21 个排队被拒绝, 文案一致', err && err.message);
  hold.resolve('ok');
  const rr = await Promise.all([pFirst, ...rest]);
  ok(rr.length === PLAY_QUEUE_MAX + 1 && rr[0] === 'ok', '已入队全部完成');
}

/* ---------- 6. 两套队列互不占槽 ---------- */
console.log('\n== 两套队列相互独立 ==');
{
  const { reg } = make({ genConcurrency: 1, playConcurrency: 1 });
  const gh = deferred(), ph = deferred();
  const g = reg.withGenSlot(() => gh.promise);
  const p = reg.withPlaySlot(() => ph.promise, 'pk');
  await sleep(0);
  ok(reg.getGenActive() === 1 && reg.getPlayActive() === 1 && reg.getGenWaiting() === 0 && reg.getPlayWaiting() === 0, '缩略图占满时转封装仍可立即开始', JSON.stringify(reg.queueCounts()));
  gh.resolve(); ph.resolve();
  await Promise.all([g, p]);
  await sleep(0);
  ok(JSON.stringify(reg.queueCounts()) === JSON.stringify({ thumbActive: 0, thumbWaiting: 0, playActive: 0, playWaiting: 0 }), 'queueCounts() 形状与清零', JSON.stringify(reg.queueCounts()));
}

/* ---------- 7. inFlight 共享表 ---------- */
console.log('\n== inFlight 共享与删除 ==');
{
  const { reg } = make();
  const d = deferred();
  reg.inFlight.set('thumb-key', d.promise);
  ok(reg.inFlight.get('thumb-key') === d.promise && reg.inFlight.has('thumb-key'), 'inFlight 按 key 存取同一 Promise');
  reg.inFlight.set('play-key', Promise.resolve('p'));
  ok(reg.inFlight.size === 2 && reg.inFlight.get('thumb-key') !== reg.inFlight.get('play-key'), '不同 key 互不覆盖');
  reg.inFlight.delete('thumb-key');
  ok(!reg.inFlight.has('thumb-key') && reg.inFlight.has('play-key'), '删除只影响对应 key');
}

/* ---------- 8. playJobs / playProg / playLoss / playAbort 状态容器 ---------- */
console.log('\n== playJobs / playProg / playLoss / playAbort ==');
{
  const { reg } = make();
  const now = Date.now();
  reg.playJobs.set('k1', { startedAt: now - 5000, lastSeen: now - 1000, error: '', cancelled: '', rel: 'a.mkv', abs: 'X:\\media\\a.mkv', audioIdx: 0, force: false });
  reg.playProg.set('k1', { tier: 1, stage: 'copy', pct: 42, speed: '8x' });
  reg.playAbort.set('k1', { cancelled: '', abort: null });
  ok(reg.playJobs.get('k1').rel === 'a.mkv' && reg.playProg.get('k1').pct === 42 && reg.playAbort.get('k1').cancelled === '', '三表按同一 key 登记');
  reg.playLoss.set('X:\\cache\\out.mp4', { tier: 1, stage: 'copy', lossy: true, lossKind: 'audio' });
  ok(reg.playLoss.get('X:\\cache\\out.mp4').lossKind === 'audio', 'playLoss 记录产物档位');
  ok(reg.countActiveConversions() === 1, 'countActiveConversions 只数未取消/未失败');
  reg.playJobs.get('k1').cancelled = '用户取消';
  ok(reg.countActiveConversions() === 0, 'cancelled 记录不计入');
  reg.playJobs.set('k2', { startedAt: now, lastSeen: now, error: 'failed', cancelled: '' });
  ok(reg.countActiveConversions() === 0, 'error 记录不计入');
  reg.playJobs.set('k3', { startedAt: now, lastSeen: now, error: '', cancelled: '' });
  ok(reg.countActiveConversions() === 1, '再放一条活任务计 1');
}

/* ---------- 9. notePlayDone 与 playDone 上限 ---------- */
console.log('\n== notePlayDone ==');
{
  const { reg } = make();
  reg.notePlayDone('X:\\media\\sub\\Movie.MKV', 1, 'copy', 12345);
  const e = reg.playDone[0];
  ok(e.rel === 'sub\\Movie.MKV' && e.name === 'Movie.MKV' && e.ext === '.mkv' && e.tier === 1 && e.stage === 'copy' && e.size === 12345 && typeof e.at === 'number', '事件字段 rel/name/ext/tier/stage/size/at 正确', JSON.stringify(e));
  reg.notePlayDone('X:\\media\\b.mp4', 0, '', '999');
  ok(reg.playDone[1].size === 999 && reg.playDone[1].stage === '', 'size 转 Number, stage 空串回落');
  for (let i = 0; i < 30; i++) reg.notePlayDone('X:\\media\\f' + i + '.mkv', i, 's', i);
  ok(reg.playDone.length === PLAY_DONE_MAX, '超过 20 条按 FIFO 淘汰', String(reg.playDone.length));
  ok(reg.playDone[reg.playDone.length - 1].name === 'f29.mkv' && reg.playDone[0].name === 'f10.mkv', '保留最近 20 条', reg.playDone[0].name + ' .. ' + reg.playDone[reg.playDone.length - 1].name);
}

/* ---------- 10. playJobsSnapshot ---------- */
console.log('\n== playJobsSnapshot ==');
{
  const { reg } = make();
  const now = Date.now();
  reg.playJobs.set('k1', { startedAt: now - 10000, lastSeen: now - 2000, error: '', cancelled: '', rel: 'a.mkv', audioIdx: 1, force: true });
  reg.playProg.set('k1', { tier: 2, stage: 'encode', pct: 33, speed: '1.5x' });
  reg.playJobs.set('k2', { startedAt: now, lastSeen: now, error: '', cancelled: 'x', rel: 'b.mkv' });
  reg.playJobs.set('k3', { startedAt: now, lastSeen: now, error: 'bad', cancelled: '', rel: 'c.mkv' });
  reg.playJobs.set('k4', { startedAt: now - 100, lastSeen: now - 9000, error: '', cancelled: '', rel: 'd.mkv' });
  const snap = reg.playJobsSnapshot();
  ok(snap.jobs.length === 2, '只报未取消未失败的任务 (2 条)', JSON.stringify(snap.jobs.map((j) => j.rel)));
  ok(snap.jobs[0].rel === 'a.mkv' && snap.jobs[0].forced === true && !('background' in snap.jobs[0]) && snap.jobs[0].audioIdx === 1, '字段 rel/forced/audioIdx 正确, 不再含 background');
  ok(snap.jobs[0].tier === 2 && snap.jobs[0].stage === 'encode' && snap.jobs[0].pct === 33 && snap.jobs[0].speed === '1.5x', '进度来自 playProg');
  ok(snap.jobs[0].watching === true && snap.jobs[0].idleSec === 2 && snap.jobs[0].seconds === 10, 'watching/idleSec/seconds 按时间换算', JSON.stringify({ w: snap.jobs[0].watching, i: snap.jobs[0].idleSec, s: snap.jobs[0].seconds }));
  ok(snap.jobs[1].rel === 'd.mkv' && snap.jobs[1].tier === null && snap.jobs[1].stage === '' && snap.jobs[1].pct === null && snap.jobs[1].speed === '', '无进度记录: tier/pct null, stage/speed 空串');
  ok(snap.jobs[1].watching === false && snap.jobs[1].idleSec === 9, '久未访问 watching false');
  ok(Object.keys(snap).join(',') === 'jobs,queue,active,max' && snap.queue === 0 && snap.active === 0 && snap.max === 20, '快照顶层 jobs/queue/active/max', Object.keys(snap).join(','));
  ok(Object.keys(snap.jobs[0]).join(',') === 'rel,forced,audioIdx,tier,stage,pct,speed,seconds,idleSec,watching', '任务条目字段顺序 (T-27 去掉 background)', Object.keys(snap.jobs[0]).join(','));
}

/* ---------- 11. playQueueInfo / runningBlocking ---------- */
console.log('\n== playQueueInfo / runningBlocking ==');
{
  const { reg } = make({ playConcurrency: 1 });
  ok(reg.runningBlocking() === null, '没有进度时 runningBlocking 返回 null');
  const hold = deferred();
  reg.withPlaySlot(() => hold.promise, 'run-key');
  reg.withPlaySlot(() => Promise.resolve(), 'wait-key');
  await sleep(0);
  reg.playProg.set('run-key', { tier: 1, stage: 'copy', pct: 50, speed: '4x' });
  reg.playJobs.set('run-key', { startedAt: Date.now() - 3000, lastSeen: Date.now(), rel: 'running.mkv' });
  const rb = reg.runningBlocking();
  ok(rb && rb.rel === 'running.mkv' && rb.tier === 1 && rb.stage === 'copy' && rb.pct === 50 && rb.speed === '4x' && rb.seconds === 3, 'runningBlocking 返回正在跑那条的进度与秒数', JSON.stringify(rb));
  ok(Object.keys(rb).join(',') === 'rel,tier,stage,pct,speed,seconds', 'runningBlocking 字段顺序未变', Object.keys(rb).join(','));
  const q = reg.playQueueInfo('wait-key');
  ok(q.queue === 1 && q.active === 1 && q.waiting === true && q.ahead === 0 && q.blocking && q.blocking.rel === 'running.mkv', '排队中的 key 带 blocking 指向正在跑的片', JSON.stringify(q));
  ok(reg.playQueueInfo().blocking === undefined, '无 key 时不带 blocking/waiting');
  reg.playProg.set('wait-key', { tier: 0 });   // 在排队却有进度: runningBlocking 跳过排队中的 key
  ok(reg.runningBlocking().rel === 'running.mkv', 'runningBlocking 跳过仍在排队的 key');
  hold.resolve();
  await sleep(0); await sleep(0);
  // 实际由 ensurePlayable 的 finally 删除进度: 这里把两条进度都清掉, 模拟全部任务收尾.
  reg.playProg.delete('run-key'); reg.playProg.delete('wait-key');
  ok(reg.runningBlocking() === null, '清空进度后 runningBlocking 返回 null');
}

/* ---------- 12. findPlayJob 双键 ---------- */
console.log('\n== findPlayJob ==');
{
  const { reg } = make();
  const abs = 'X:\\media\\a.mkv', st = { size: 1 };
  let r = reg.findPlayJob(abs, st, 0, false);
  ok(r.rec === null && r.t.key === abs + '|a0|plain', '无记录时返回 { t: 普通键, rec: null }');
  r = reg.findPlayJob(abs, st, 0, true);
  ok(r.rec === null && r.t.key === abs + '|a0|force', '无记录 force=true 返回强制键');
  const plainRec = { rel: 'plain' }, forceRec = { rel: 'force' };
  reg.playJobs.set(abs + '|a0|force', forceRec);
  r = reg.findPlayJob(abs, st, 0, false);
  ok(r.rec === forceRec && r.t.key === abs + '|a0|force', '只有强制键有记录时, 普通查询也能找到');
  reg.playJobs.set(abs + '|a0|plain', plainRec);
  r = reg.findPlayJob(abs, st, 0, false);
  ok(r.rec === plainRec, '两键都有记录时优先本次请求自己的键');
  r = reg.findPlayJob(abs, st, 0, true);
  ok(r.rec === forceRec, 'force=true 优先强制键');
  r = reg.findPlayJob(abs, st, 1, false);
  ok(r.rec === null && r.t.key === abs + '|a1|plain', '音轨不同是不同键');
}

/* ---------- 13. cancelPlayJob ---------- */
console.log('\n== cancelPlayJob ==');
{
  const { reg, logs } = make();
  const abs = 'X:\\media\\slow.mkv', st = {};
  ok(reg.cancelPlayJob(abs, st, 0, '用户取消', false, 'page') === false, '没有记录返回 false, 不写日志');
  ok(logs.length === 0, '无记录不记日志');
  // 正常取消 + abort
  let aborted = null;
  const rec = { startedAt: Date.now(), lastSeen: 0, error: '', cancelled: '' };
  reg.playJobs.set(abs + '|a0|force', rec);
  reg.playAbort.set(abs + '|a0|force', { cancelled: '', abort: (why) => { aborted = why; } });
  const r = reg.cancelPlayJob(abs, st, 0, '你在网页取消了这次的转码', false, 'page');
  ok(r === true, '找到强制键记录并取消, 返回 true');
  ok(rec.cancelled === '你在网页取消了这次的转码' && rec.cancelFrom === 'page' && typeof rec.cancelledAt === 'number' && rec.lastSeen > 0, '记录写入 cancelled/cancelFrom/cancelledAt/lastSeen', JSON.stringify(rec));
  ok(aborted === rec.cancelled && reg.playAbort.get(abs + '|a0|force').cancelled === rec.cancelled, 'token.cancelled 置同文案并调用 abort');
  ok(logs.length === 1 && logs[0] === '取消转封装:slow.mkv(你在网页取消了这次的转码)', '日志 取消转封装:<name>(<cancelled>)', logs.join(' | '));
  // 已失败记录不许改写
  const failed = { startedAt: Date.now(), lastSeen: 0, error: 'ffmpeg 失败', cancelled: '' };
  reg.playJobs.set('k-fail|a0|plain', failed);
  ok(reg.cancelPlayJob('k-fail', st, 0, 'x', false, 'page') === false && failed.cancelled === '' && failed.error === 'ffmpeg 失败', 'error 记录不被取消改写, 返回 false');
  // 没有 abort 句柄也能取消
  const rec2 = { startedAt: Date.now(), lastSeen: 0, error: '', cancelled: '' };
  reg.playJobs.set('k2|a0|plain', rec2);
  ok(reg.cancelPlayJob('k2', st, 0, '', false, 'auto') === true && rec2.cancelled === '已取消转封装' && rec2.cancelFrom === 'auto', 'at 为空用默认文案 已取消转封装; 无 abort 句柄不抛错');
  // abort 抛错被吞
  const rec3 = { startedAt: Date.now(), lastSeen: 0, error: '', cancelled: '' };
  reg.playJobs.set('k3|a0|plain', rec3);
  reg.playAbort.set('k3|a0|plain', { cancelled: '', abort: () => { throw new Error('abort boom'); } });
  let threw = null;
  try { reg.cancelPlayJob('k3', st, 0, '取消3'); } catch (e) { threw = e; }
  ok(threw === null && rec3.cancelled === '取消3', 'abort 抛错被吞, 取消记录仍写入');
}

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
