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
const { createTaskRegistry, GEN_QUEUE_MAX, PLAY_QUEUE_MAX, PLAY_JOB_TTL_MS, PLAY_ERR_TTL_MS, PLAY_DONE_MAX, PLAY_DONE_TTL_MS } = mod;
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
  ok(!(reg.inFlight instanceof Map) && !(reg.playJobs instanceof Map) && !(reg.playProg instanceof Map) && !(reg.playLoss instanceof Map) && !(reg.playAbort instanceof Map) &&
    !Array.isArray(reg.playDone) && [reg.inFlight, reg.playJobs, reg.playProg, reg.playLoss, reg.playDone, reg.playAbort].every((x) => Object.isFrozen(x)) &&
    typeof reg.getInFlight === 'function' && typeof reg.setPlayJob === 'function' && typeof reg.getPlayLoss === 'function' && typeof reg.playDoneSnapshot === 'function' &&
    !Object.values(reg).some((v) => v instanceof Map || Array.isArray(v)), '状态容器改为冻结命令门面 (不导出可变 Map/数组), 命令函数齐全');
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

/* ---------- 2b. withGenSlot 排队取消 (token / key) ---------- */
console.log('\n== withGenSlot 排队取消 ==');
{
  const { reg, logs } = make({ genConcurrency: 1 });
  const hold = deferred();
  const started = [];
  const pA = reg.withGenSlot(() => { started.push('A'); return hold.promise; }, 'key-A', { cancelled: false, reason: '' });
  await sleep(0);
  const tokenB = { cancelled: false, reason: '客户端断开' };
  const pB = reg.withGenSlot(() => { started.push('B'); return 'B'; }, 'key-B', tokenB);
  const pC = reg.withGenSlot(() => { started.push('C'); return 'C'; }, 'key-C');
  ok(reg.getGenActive() === 1 && reg.getGenWaiting() === 2, '1 个在跑 + 2 个排队', `${reg.getGenActive()}/${reg.getGenWaiting()}`);
  ok(reg.cancelGenJob('key-A') === false, '正在跑的任务不在排队, 按 key 取消失败');
  ok(reg.cancelGenToken(tokenB, '客户端断开') === true, '按 token 取消排队项返回 true');
  let rejectedB = null;
  try { await pB; } catch (e) { rejectedB = e; }
  ok(rejectedB && rejectedB.cancelled === true && rejectedB.cancelReason === '客户端断开' && rejectedB.message === '客户端断开', '按 token 取消的排队 Promise 以 cancelled 错误拒绝', rejectedB && rejectedB.message);
  ok(reg.getGenWaiting() === 1 && reg.getGenActive() === 1 && reg.cancelGenToken(tokenB) === false, '排队项立即移除, 重复取消返回 false, 运行中计数不变');
  ok(reg.cancelGenJob('key-C', '管理员清理') === true, '按 key 取消排队项返回 true');
  let rejectedC = null;
  try { await pC; } catch (e) { rejectedC = e; }
  ok(rejectedC && rejectedC.cancelled === true && rejectedC.cancelReason === '管理员清理', '按 key 取消的排队 Promise 带取消原因');
  ok(reg.getGenWaiting() === 0, '取消后无排队项');
  const preset = { cancelled: true, reason: '已提前断开' };
  let ran = false;
  let rejectedD = null;
  try { await reg.withGenSlot(() => { ran = true; return 'D'; }, 'key-D', preset); } catch (e) { rejectedD = e; }
  ok(rejectedD && rejectedD.cancelled === true && rejectedD.message === '已提前断开' && ran === false && reg.getGenWaiting() === 0 && reg.getGenActive() === 1, 'token 在入队前已取消 -> 直接拒绝且不入队不执行');
  hold.resolve('A');
  const rs = await Promise.all([pA, reg.withGenSlot(() => { started.push('E'); return 'E'; }, 'key-E')]);
  ok(rs[0] === 'A' && rs[1] === 'E' && started.join(',') === 'A,E', '取消不影响运行中的 A, 后续 E 正常执行', started.join(','));
  ok(logs.some((x) => x.includes('取消缩略图任务:key-B(客户端断开)')) && logs.some((x) => x.includes('取消缩略图任务:key-C(管理员清理)')), '取消记录写入日志', logs.join(' | '));
  await sleep(0);
  ok(reg.getGenActive() === 0 && reg.getGenWaiting() === 0, '清空后计数归零');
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
  ok(PLAY_DONE_TTL_MS === 24 * 60 * 60 * 1000, '完成事件 TTL 24 小时');
  reg.notePlayDone('X:\\media\\sub\\Movie.MKV', 1, 'copy', 12345, 'ownerA');
  let snap = reg.playDoneSnapshot('ownerA');
  const e = snap[0];
  ok(e.rel === 'sub\\Movie.MKV' && e.name === 'Movie.MKV' && e.ext === '.mkv' && e.tier === 1 && e.stage === 'copy' && e.size === 12345 && typeof e.at === 'number', '事件字段 rel/name/ext/tier/stage/size/at 正确', JSON.stringify(e));
  reg.notePlayDone('X:\\media\\b.mp4', 0, '', '999', 'ownerA');
  snap = reg.playDoneSnapshot('ownerA');
  ok(snap[1].size === 999 && snap[1].stage === '', 'size 转 Number, stage 空串回落');
  ok(reg.notePlayDone('X:\\media\\ignored.mkv', 0, '', 1) === false && reg.playDoneSnapshot('').length === 0, '无 owner 的任务不产生完成事件');
  for (let i = 0; i < 30; i++) reg.notePlayDone('X:\\media\\f' + i + '.mkv', i, 's', i, 'ownerA');
  snap = reg.playDoneSnapshot('ownerA');
  ok(snap.length === PLAY_DONE_MAX, '超过 20 条按 FIFO 淘汰', String(snap.length));
  ok(snap[snap.length - 1].name === 'f29.mkv' && snap[0].name === 'f10.mkv', '保留最近 20 条', snap[0].name + ' .. ' + snap[snap.length - 1].name);
  reg.notePlayDone('X:\\media\\other.mkv', 2, 'video', 22, 'ownerB');
  ok(reg.playDoneSnapshot('ownerB').length === 1 && reg.playDoneSnapshot('ownerB')[0].name === 'other.mkv', '完成事件按 owner 隔离');
  ok(reg.playDone.forOwner('ownerA', 0).length === PLAY_DONE_MAX && reg.playDone.forOwner('ownerB', 0).length === 1, 'forOwner 只返回该归属事件');
  const lastA = reg.playDone.forOwner('ownerA', 0).slice(-1)[0];
  ok(reg.playDone.forOwner('ownerA', lastA.at).length === 0 && reg.playDone.forOwner('ownerA', 0).every((x) => x.at > 0), 'forOwner 按 since 严格过滤');
  ok(reg.playDone.forOwner('', 0).length === 0, '无 owner 的查询返回空');
  ok(reg.playDone.ack('ownerB', 'other.mkv') === 1 && reg.playDone.forOwner('ownerB', 0).length === 0, 'ack 按 owner + rel 清除待补播事件');
  ok(reg.playDone.ack('ownerB', 'other.mkv') === 0 && reg.playDone.ack('', 'x') === 0, 'ack 无匹配或无 owner 返回 0');
  ok(reg.playDone.forOwner('ownerA', 0).length === PLAY_DONE_MAX, 'ack 其它归属不影响 ownerA 的事件');
  ok(reg.playDone.ack('ownerA', '') === 0 && reg.playDone.forOwner('ownerA', 0).length === PLAY_DONE_MAX,
    'ack 空 rel 返回 0 且不清空本人任何事件');
  const ackOne = reg.playDone.ack('ownerA', 'f29.mkv');
  const afterAck = reg.playDone.forOwner('ownerA', 0);
  ok(ackOne === 1 && afterAck.length === PLAY_DONE_MAX - 1 && !afterAck.some((x) => x.name === 'f29.mkv')
    && afterAck.some((x) => x.name === 'f10.mkv'), 'ack 只清指定 rel, 其它事件保留');
  const realNow = Date.now;
  try {
    const base = realNow();
    Date.now = () => base + PLAY_DONE_TTL_MS + 1;
    ok(reg.playDone.forOwner('ownerA', 0).length === 0, '完成事件超过 24h TTL 后过期清空');
    ok(reg.playDone.filter(() => true).length === 0, 'TTL 过期对 filter 同样生效');
  } finally {
    Date.now = realNow;
  }
  ok(reg.playDone.forOwner('ownerA', 0).length === 0, '过期清理是永久删除, 恢复时间后不会复活');
}

/* ---------- 10. playJobsSnapshot ---------- */
console.log('\n== playJobsSnapshot ==');
{
  const { reg } = make();
  const now = Date.now();
  reg.playJobs.set('k1', { startedAt: now - 10000, lastSeen: now - 2000, error: '', cancelled: '', rel: 'a.mkv', audioIdx: 1, force: true, kind: 'remux' });
  reg.playProg.set('k1', { tier: 2, stage: 'encode', pct: 33, speed: '1.5x' });
  reg.playJobs.set('k2', { startedAt: now, lastSeen: now, error: '', cancelled: 'x', rel: 'b.mkv' });
  reg.playJobs.set('k3', { startedAt: now, lastSeen: now, error: 'bad', cancelled: '', rel: 'c.mkv' });
  reg.playJobs.set('k4', { startedAt: now - 100, lastSeen: now - 9000, error: '', cancelled: '', rel: 'd.mkv', kind: 'transcode' });
  reg.playJobs.set('k5', { startedAt: now, lastSeen: now, error: '', cancelled: '', rel: 'e.mkv', owner: 'ownerA' });
  const snap = reg.playJobsSnapshot();
  ok(snap.jobs.length === 3, '只报未取消未失败的任务 (3 条)', JSON.stringify(snap.jobs.map((j) => j.rel)));
  ok(snap.jobs[0].rel === 'a.mkv' && snap.jobs[0].forced === true && !('background' in snap.jobs[0]) && snap.jobs[0].audioIdx === 1, '字段 rel/forced/audioIdx 正确, 不再含 background');
  ok(snap.jobs[0].kind === 'transcode' && snap.jobs[0].tier === 2 && snap.jobs[0].stage === 'encode' && snap.jobs[0].pct === 33 && snap.jobs[0].speed === '1.5x', '进度来自 playProg; 已有实际 tier>=2 时 kind 按实际档位修正为 transcode');
  ok(snap.jobs[0].watching === true && snap.jobs[0].idleSec === 2 && snap.jobs[0].seconds === 10, 'watching/idleSec/seconds 按时间换算', JSON.stringify({ w: snap.jobs[0].watching, i: snap.jobs[0].idleSec, s: snap.jobs[0].seconds }));
  ok(snap.jobs[1].rel === 'd.mkv' && snap.jobs[1].kind === 'transcode' && snap.jobs[1].tier === null && snap.jobs[1].stage === '' && snap.jobs[1].pct === null && snap.jobs[1].speed === '', '无进度记录: kind 取计划值 transcode, tier/pct null, stage/speed 空串');
  ok(snap.jobs[1].watching === false && snap.jobs[1].idleSec === 9, '久未访问 watching false');
  ok(Object.keys(snap).join(',') === 'jobs,queue,active,max' && snap.queue === 0 && snap.active === 0 && snap.max === 20, '快照顶层 jobs/queue/active/max', Object.keys(snap).join(','));
  ok(Object.keys(snap.jobs[0]).join(',') === 'rel,taskKey,forced,audioIdx,kind,tier,stage,pct,speed,queued,seconds,idleSec,watching', '任务条目字段顺序 (T-27 去掉 background; T-20261228-08 加 queued; T-20261229-01 加 kind; T-20261229-05 加 taskKey)', Object.keys(snap.jobs[0]).join(','));
  ok(snap.jobs[0].taskKey === 'k1' && snap.jobs[1].taskKey === 'k4', '快照每项输出稳定任务键 taskKey (等于任务表键)', JSON.stringify(snap.jobs.map((j) => j.taskKey)));
  /* T-20261228-08: queued = 仍在 playQueue 等槽位 (任务面板据此区分 排队中 / 准备中). */
  {
    const { reg: rq } = make();
    const nowQ = Date.now();
    rq.playJobs.set('q1', { startedAt: nowQ, lastSeen: nowQ, error: '', cancelled: '', rel: 'q1.mkv' });
    rq.playJobs.set('q2', { startedAt: nowQ, lastSeen: nowQ, error: '', cancelled: '', rel: 'q2.mkv' });
    let releaseQ = null;
    const holdQ = new Promise((res) => { releaseQ = res; });
    const pq1 = rq.withPlaySlot(() => holdQ, 'q1');
    const pq2 = rq.withPlaySlot(() => Promise.resolve(true), 'q2');
    const sq = rq.playJobsSnapshot();
    const mapQ = {};
    for (const j of sq.jobs) mapQ[j.rel] = j.queued;
    ok(mapQ['q1.mkv'] === false && mapQ['q2.mkv'] === true, 'queued 标记: 在跑 false / 排队等待 true (T-20261228-08)', JSON.stringify(mapQ));
    ok(sq.queue === 1 && sq.active === 1, 'queued 快照计数 queue 1 / active 1', JSON.stringify({ q: sq.queue, a: sq.active }));
    releaseQ(true);
    await pq1; await pq2;
  }
  /* T-20261229-01: 排队中的转码没有 playProg.tier, 类型取登记时的计划 kind; 缺 kind 不默认成转封装. */
  {
    const { reg: rk } = make();
    const nowK = Date.now();
    rk.playJobs.set('rk1', { startedAt: nowK, lastSeen: nowK, error: '', cancelled: '', rel: 'run-remux.mkv', kind: 'remux' });
    rk.playJobs.set('rk2', { startedAt: nowK, lastSeen: nowK, error: '', cancelled: '', rel: 'queued-transcode.mp4', kind: 'transcode' });
    rk.playJobs.set('rk3', { startedAt: nowK, lastSeen: nowK, error: '', cancelled: '', rel: 'unknown.mkv' });
    rk.playProg.set('rk1', { tier: 0, stage: '换容器(无损)', pct: 38, speed: '12x' });
    let releaseK = null;
    const holdK = new Promise((res) => { releaseK = res; });
    const pk1 = rk.withPlaySlot(() => holdK, 'rk1');
    const pk2 = rk.withPlaySlot(() => Promise.resolve(true), 'rk2');
    const sk = rk.playJobsSnapshot();
    const byRel = {};
    for (const j of sk.jobs) byRel[j.rel] = j;
    ok(byRel['run-remux.mkv'].kind === 'remux' && byRel['run-remux.mkv'].tier === 0 && byRel['run-remux.mkv'].queued === false, '在跑转封装: kind=remux / tier=0 / queued=false', byRel['run-remux.mkv']);
    ok(byRel['queued-transcode.mp4'].kind === 'transcode' && byRel['queued-transcode.mp4'].tier === null && byRel['queued-transcode.mp4'].queued === true, '排队转码: tier 尚无但 kind=transcode / queued=true', byRel['queued-transcode.mp4']);
    ok(byRel['unknown.mkv'].kind === '' && byRel['unknown.mkv'].tier === null, '既无 tier 又无计划 kind: 回空串, 不默认转封装', byRel['unknown.mkv']);
    releaseK(true);
    await pk1; await pk2;
  }
  const mine = reg.playJobsSnapshot((rec) => rec.owner === 'ownerA');
  ok(mine.jobs.length === 1 && mine.jobs[0].rel === 'e.mkv' && mine.queue === 0 && mine.active === 1 && mine.max === 20, '按 owner 过滤快照只返回自己的任务', JSON.stringify(mine));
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
  // Q-05: rename 提交窗口 (committing/committed) 拒绝取消
  const absC = 'X:\\media\\kc.mkv';
  const keyC = absC + '|a0|plain';
  const recC = { startedAt: Date.now(), lastSeen: 0, error: '', cancelled: '' };
  let abortedC = 0;
  const tokC = { cancelled: '', committing: true, committed: false, abort: () => { abortedC++; } };
  reg.playJobs.set(keyC, recC);
  reg.playAbort.set(keyC, tokC);
  ok(reg.cancelPlayJob(absC, st, 0, '取消C', false, 'page') === false && recC.cancelled === '' && tokC.cancelled === '' && abortedC === 0, 'token.committing 为真 (rename 提交中) -> cancelPlayJob 返回 false 且不改记录不 abort');
  tokC.committing = false; tokC.committed = true;
  ok(reg.cancelPlayJob(absC, st, 0, '取消C', false, 'page') === false && recC.cancelled === '' && abortedC === 0, 'token.committed 为真 (已提交) -> 取消返回 false 不写记录');
  tokC.committed = false;
  ok(reg.cancelPlayJob(absC, st, 0, '取消C', false, 'page') === true && recC.cancelled === '取消C' && abortedC === 1, '提交窗口标记清除后恢复可取消');
}

/* ---------- 14. Q-05: cancelPlayJob 取消排队中任务 ---------- */
console.log('\n== cancelPlayJob 移除排队项 ==');
{
  const { reg } = make({ playConcurrency: 1 });
  const hold = deferred();
  const absA = 'X:\\media\\a.mkv', absB = 'X:\\media\\b.mkv';
  const keyB = absB + '|a0|plain';
  const recA = { startedAt: 1, lastSeen: 1, error: '', cancelled: '' };
  const recB = { startedAt: 1, lastSeen: 1, error: '', cancelled: '' };
  reg.playJobs.set(absA + '|a0|plain', recA);
  reg.playJobs.set(keyB, recB);
  let startedB = 0;
  let rejected = null;
  const pA = reg.withPlaySlot(() => hold.promise, absA + '|a0|plain');
  const pB = reg.withPlaySlot(() => { startedB++; return Promise.resolve('B'); }, keyB);
  const pC = reg.withPlaySlot(() => Promise.resolve('C'), 'c-key');
  pB.catch((e) => { rejected = e; });
  await sleep(0);
  ok(reg.getPlayActive() === 1 && reg.getPlayWaiting() === 2, '1 运行 + 2 排队');
  const okCancel = reg.cancelPlayJob(absB, {}, 0, '用户取消', false, 'page');
  ok(okCancel === true && recB.cancelled === '用户取消' && recB.cancelFrom === 'page', '取消排队中的任务返回 true 并写记录');
  await sleep(0);
  ok(rejected && rejected.cancelled === true && rejected.cancelReason === '用户取消' && rejected.message === '用户取消', '排队 Promise 以取消错误拒绝', rejected && rejected.message);
  ok(reg.getPlayWaiting() === 1 && reg.getPlayActive() === 1, '排队项立即移除, 不占槽位');
  hold.resolve('A');
  const rs = await Promise.all([pA, pC]);
  ok(rs[0] === 'A' && rs[1] === 'C', '后续任务不受影响, 取消项未启动');
  ok(startedB === 0, '被取消排队任务从未执行');
  await sleep(0);
  ok(reg.getPlayActive() === 0 && reg.getPlayWaiting() === 0, '清空后计数归零');
}

/* ---------- 15. Q-05 B3: prevMove 单飞所有权收进注册表 ---------- */
console.log('\n== prevMove 所有权 (Q-05 B3) ==');
{
  const { reg } = make({});
  ok(reg.prevMoveBusy() === false && reg.isPrevMoveReserved() === false && reg.getPrevMoveJob() === null, '初始: 不忙, 未占位, 无 job');
  ok(reg.tryReservePrevMove() === true && reg.isPrevMoveReserved() === true && reg.prevMoveBusy() === true, 'tryReservePrevMove 同步占位成功');
  ok(reg.tryReservePrevMove() === false && reg.isPrevMoveReserved() === true, '占位期间第二个 tryReservePrevMove 返回 false (并发第二请求被挡)');
  reg.releasePrevMoveReserve();
  ok(reg.prevMoveBusy() === false && reg.isPrevMoveReserved() === false, '预检失败 release 后恢复可占用');
  const job1 = { id: 'j1', state: 'running' };
  ok(reg.beginPrevMove(job1) === true && reg.getPrevMoveJob() === job1 && reg.prevMoveBusy() === true, 'beginPrevMove 登记 running job 后 busy');
  const job2 = { id: 'j2', state: 'running' };
  ok(reg.beginPrevMove(job2) === false && reg.getPrevMoveJob() === job1, '已有 running job 时 beginPrevMove 拒绝且不覆盖原 job');
  ok(reg.tryReservePrevMove() === false, 'running job 期间 tryReservePrevMove 返回 false');
  reg.setPrevMoveJobError('boom');
  ok(job1.state === 'error' && job1.error === 'boom' && reg.getPrevMoveJob() === job1, 'setPrevMoveJobError 只改当前 running job');
  reg.setPrevMoveJobError('later');
  ok(job1.error === 'boom', '终态 job 不再被后来的 setPrevMoveJobError 覆盖');
  ok(reg.prevMoveBusy() === false, 'job error 后不再 busy');
  const job3 = { id: 'j3', state: 'running' };
  ok(reg.beginPrevMove(job3) === true && reg.getPrevMoveJob() === job3, '上一趟终态后允许登记新一趟');
  const snap = reg.prevMoveSnapshot();
  ok(snap.busy === true && snap.job === job3 && snap.reserved === false, 'prevMoveSnapshot 暴露 reserved/busy/job');
  // completed job 不被错误写回
  job3.state = 'done';
  reg.setPrevMoveJobError('late');
  ok(job3.state === 'done' && job3.error === undefined, '已完成 job 不被迟到的失败回调改成 error');
  ok(reg.playAbort.size === 0, 'playAbort 门面暴露只读 size');
}

/* ---------- 16. Q-05 B4: 提交窗口显式命令 beginPlayCommit/endPlayCommit ---------- */
console.log('\n== 提交窗口命令 (Q-05 B4) ==');
{
  const { reg } = make({});
  const tok = { cancelled: '', committing: false, committed: false, abort: () => {} };
  ok(reg.isPlayCommitLocked(tok) === false, '初始未锁');
  ok(reg.beginPlayCommit(tok) === true && tok.committing === true && reg.isPlayCommitLocked(tok) === true, 'beginPlayCommit 置 committing 并锁定');
  ok(reg.endPlayCommit(tok, false) === true && tok.committing === false && tok.committed === false && reg.isPlayCommitLocked(tok) === false, 'endPlayCommit(false) 复位 committing (rename 失败可重试/可取消)');
  ok(reg.beginPlayCommit(tok) === true && reg.endPlayCommit(tok, true) === true && tok.committing === false && tok.committed === true && reg.isPlayCommitLocked(tok) === true, 'endPlayCommit(true) 置 committed 并继续锁定');
  ok(reg.beginPlayCommit(null) === false && reg.endPlayCommit(null, true) === false && reg.isPlayCommitLocked(null) === false, 'null token 安全返回 false');
  /* Q-06 C1: convertPlayable 已提取到 src/play-service.js; 提交窗口断言改为覆盖装配层与领域模块. */
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'src', 'play-service.js'), 'utf8');
  ok(srv.includes('taskRegistry.beginPlayCommit(token);') && srv.includes('taskRegistry.endPlayCommit(token, false);') && srv.includes('taskRegistry.endPlayCommit(token, true);'), 'server convertPlayable 提交窗口使用注册表命令');
  ok(!/if \(token\) token\.committing = true;/.test(srv) && !/if \(token\) \{ token\.committing = false; token\.committed = true; \}/.test(srv), 'server 不再直接写 committing/committed 标记');
}

/* ---------- 17. T-20261229-05: 同文件多任务的完整任务身份 ---------- */
console.log('\n== 同文件多任务身份 (T-20261229-05) ==');
{
  const abs = 'X:\\media\\same.mkv';
  const st = { size: 100, mtimeMs: 7 };
  const { reg } = make();
  const pt = (a, s, ai, force) => ({ key: `${a}|a${ai || 0}|${force ? 'force' : 'plain'}` });
  const now = Date.now();
  const kPlain = pt(abs, st, 0, false).key;
  const kForce = pt(abs, st, 0, true).key;
  const kAudio1 = pt(abs, st, 1, false).key;
  ok(kPlain !== kForce && kPlain !== kAudio1 && kForce !== kAudio1, '同文件的普通/强制/不同音轨任务键互不相同',
    JSON.stringify([kPlain, kForce, kAudio1]));
  reg.playJobs.set(kPlain, { startedAt: now, lastSeen: now, error: '', cancelled: '', rel: 'm/same.mkv', abs, audioIdx: 0, force: false, kind: 'remux', owner: 'ownerA' });
  reg.playJobs.set(kForce, { startedAt: now, lastSeen: now, error: '', cancelled: '', rel: 'm/same.mkv', abs, audioIdx: 0, force: true, kind: 'transcode', owner: 'ownerA' });
  reg.playJobs.set(kAudio1, { startedAt: now, lastSeen: now, error: '', cancelled: '', rel: 'm/same.mkv', abs, audioIdx: 1, force: false, kind: 'remux', owner: 'ownerA' });
  const snap = reg.playJobsSnapshot((rec) => rec.owner === 'ownerA');
  ok(snap.jobs.length === 3, '同 rel 三条任务都出现在快照中', JSON.stringify(snap.jobs.map((j) => j.taskKey)));
  ok(new Set(snap.jobs.map((j) => j.taskKey)).size === 3, '三条任务的 taskKey 互不相同', JSON.stringify(snap.jobs.map((j) => j.taskKey)));
  const forceKey = snap.jobs.find((j) => j.forced).taskKey;
  ok(reg.playJobs.get(forceKey).force === true && reg.playJobs.get(forceKey).rel === 'm/same.mkv', '强制任务快照 taskKey 指回自身记录');
  ok(reg.cancelPlayJob(abs, st, 0, 'you cancelled', false, 'chip', forceKey) === true, '按任务键取消强制任务成功');
  ok(reg.playJobs.get(forceKey).cancelled === 'you cancelled', '只有被点的强制任务被标记取消');
  ok(!reg.playJobs.get(kPlain).cancelled && !reg.playJobs.get(kAudio1).cancelled, '同文件普通任务与另一音轨任务不受影响');
  ok(reg.cancelPlayJob(abs, st, 1, 'cancel track2', false, 'chip', kAudio1) === true, '按任务键取消第二音轨任务成功');
  ok(!reg.playJobs.get(kPlain).cancelled, '普通任务仍未被误取消');
}
{
  const abs = 'X:\\media\\same.mkv';
  const reg = make().reg;
  reg.notePlayDone(abs, 0, 'remux', 100, 'ownerA', 'key-plain');
  reg.notePlayDone(abs, 2, 'encode', 300, 'ownerA', 'key-force');
  const evs = reg.playDone.forOwner('ownerA', 0);
  ok(evs.length === 2 && evs[0].taskKey === 'key-plain' && evs[1].taskKey === 'key-force', '同 rel 不同任务各记一条完成事件并带 taskKey', JSON.stringify(evs.map((e) => e.taskKey)));
  ok(reg.playDone.ack('ownerA', 'm/same.mkv', 'key-force') === 1, '按任务键确认只清对应任务');
  const left = reg.playDone.forOwner('ownerA', 0);
  ok(left.length === 1 && left[0].taskKey === 'key-plain', '另一任务的完成事件保留');
  ok(reg.playDone.ack('ownerA', 'same.mkv', 'nope') === 0 && reg.playDone.forOwner('ownerA', 0).length === 1, '不存在的任务键不误删');
  ok(reg.playDone.ack('ownerA', 'same.mkv') === 1 && reg.playDone.forOwner('ownerA', 0).length === 0, '旧客户端无 taskKey 时退回按 rel 清除');
}

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
