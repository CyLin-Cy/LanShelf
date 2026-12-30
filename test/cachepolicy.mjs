/* T-20261216-05 cache-policy 回归: 缓存上限策略与清理计划从 server.js 提取后行为等价.
 * 纯单元用注入桩; 另加真实临时目录验证 planTrim/applyTrim/trimPlayCache 的磁盘行为.
 * 不碰真实 config/, 真实缓存与运行中服务.
 * 用法: node test/cachepolicy.mjs
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/cachepolicy.mjs)');
  process.exit(0);
}
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const mod = require(path.join(ROOT, 'src', 'cache-policy.js'));
const { createCachePolicy, CAP_MODES, DEFAULT_CAP_MODE, DEFAULT_CAP_CEIL_GB, DEFAULT_CAP_RATIO, DEFAULT_CAP_FIXED_GB, CAP_FLOOR_GB, GB } = mod;
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-cachepolicy-'));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const MB = 1024 * 1024;

/* 构造带注入桩的策略实例. */
function make(opt) {
  const o = opt || {};
  const logs = [];
  let invalidated = 0;
  const cfg = Object.assign({ capMode: 'auto', capFixed: 20, capCeil: 20, capRatio: 10 }, o.cfg || {});
  const state = { free: o.free === undefined ? 300 * GB : o.free };
  const files = o.files || [];   // [{p, size, mtime}] 供 eachCacheFile/stat 使用
  const removed = [];
  const p = createCachePolicy({
    getThumbCfg: () => cfg,
    cacheFreeBytes: () => state.free,
    eachCacheFile: async (root, match, fn) => {
      for (const f of files) if (match(path.basename(f.p))) await fn(f.p);
    },
    log: (...a) => logs.push(a.join(' ')),
    invalidateCacheStat: () => { invalidated++; },
    playCacheMax: o.playCacheMax === undefined ? 0 : o.playCacheMax,
    isActiveRead: o.isActiveRead,
    fsp: o.fsp || {
      stat: async (fp) => { const f = files.find((x) => x.p === fp); if (!f) throw new Error('ENOENT'); return { size: f.size, mtimeMs: f.mtime }; },
      rm: async (fp) => { if (o.failRm && o.failRm.includes(fp)) throw new Error('EBUSY'); removed.push(fp); const i = files.findIndex((x) => x.p === fp); if (i >= 0) files.splice(i, 1); },
    },
  });
  return { p, logs, cfg, state, files, removed, get invalidated() { return invalidated; } };
}
const playFile = (name, size, ageMin) => ({ p: 'X:\\cache\\play\\' + name + '.mp4', size, mtime: Date.now() - ageMin * 60000 });
const H = (c) => c.repeat(40);

try {
/* ---------- 1. 常量导出 ---------- */
console.log('\n== 常量导出 ==');
{
  ok(CAP_MODES instanceof Set && CAP_MODES.has('unlimited') && CAP_MODES.has('auto') && CAP_MODES.has('manual'), 'CAP_MODES 三档');
  ok(DEFAULT_CAP_MODE === 'unlimited' && DEFAULT_CAP_CEIL_GB === 0 && DEFAULT_CAP_RATIO === 10 && DEFAULT_CAP_FIXED_GB === 20, '默认模式不限, 最大值默认 0, 比例 10, 手动 20');
  ok(CAP_FLOOR_GB === 8 && GB === 1024 * 1024 * 1024, '地板 8GB 与 GB 换算未变');
  ok(mod.CAP_CEIL_MIN_GB === 0 && mod.CAP_CEIL_MAX_GB === 1048576 && mod.CAP_FIXED_MIN_GB === 1
    && mod.CAP_RATIO_MIN === 1 && mod.CAP_RATIO_MAX === 99, '最大值 0~1048576, 手动下限独立为 1, 比例 1~99');
  ok(mod.DEFAULT_PLAY_RE.test(H('a') + '.mp4') && !mod.DEFAULT_PLAY_RE.test('x.mp4') && !mod.DEFAULT_PLAY_RE.test(H('A') + '.mp4'), '播放缓存文件名正则: 40 位小写十六进制 + .mp4');
}

/* ---------- 2. effectiveCapMode ---------- */
console.log('\n== effectiveCapMode ==');
{
  ok(make({ cfg: { capMode: 'auto' } }).p.effectiveCapMode() === 'auto', '网页 auto');
  ok(make({ cfg: { capMode: 'manual' } }).p.effectiveCapMode() === 'manual', '网页 manual');
  ok(make({ cfg: { capMode: 'unlimited' } }).p.effectiveCapMode() === 'unlimited', '网页 unlimited');
  ok(make({ cfg: { capMode: 'unlimited' }, playCacheMax: 1 * GB }).p.effectiveCapMode() === 'manual', '环境变量优先: 网页 unlimited 仍报 manual');
  ok(make({ cfg: { capMode: '' } }).p.effectiveCapMode() === 'unlimited', '空 capMode 回落 unlimited');
  ok(make({ cfg: { capMode: undefined } }).p.effectiveCapMode() === 'unlimited', 'undefined capMode 回落 unlimited');
  ok(make({ cfg: { capMode: 'bogus' } }).p.effectiveCapMode() === 'bogus', '未知值原样返回 (归一化在配置层, 策略层不另判)');
}

/* ---------- 3. effectiveCapLimit ---------- */
console.log('\n== effectiveCapLimit ==');
{
  ok(make({ cfg: { capMode: 'unlimited' } }).p.effectiveCapLimit() === null, 'unlimited -> null');
  ok(make({ cfg: { capMode: 'unlimited' }, playCacheMax: 1 * GB }).p.effectiveCapLimit() === 1 * GB, '环境变量覆盖网页 unlimited');
  ok(make({ cfg: { capMode: 'manual', capFixed: 3 } }).p.effectiveCapLimit() === 3 * GB, '手动 3GB');
  ok(make({ cfg: { capMode: 'manual', capFixed: 0 } }).p.effectiveCapLimit() === 20 * GB, '手动 0 回落默认 20GB');
  ok(make({ cfg: { capMode: 'manual', capFixed: 3 }, playCacheMax: 2 * GB }).p.effectiveCapLimit() === 2 * GB, '环境变量优先于手动');
  // auto: min(ceil, max(floor, free*ratio%))
  ok(make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: 100 * GB }).p.effectiveCapLimit() === 10 * GB, 'auto: 100GB*10%=10GB');
  ok(make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: 500 * GB }).p.effectiveCapLimit() === 20 * GB, 'auto: 500GB*10%=50GB 被 ceil 20GB 截');
  ok(make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: 20 * GB }).p.effectiveCapLimit() === 8 * GB, 'auto: 20GB*10%=2GB 被 floor 8GB 抬');
  ok(make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: 80 * GB }).p.effectiveCapLimit() === 8 * GB, 'auto: 80GB*10%=8GB 恰好等于 floor');
  ok(make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: null }).p.effectiveCapLimit() === null, 'auto: statfs 取不到 (null) 返回 null 表示不限');
  ok(make({ cfg: { capMode: 'auto', capCeil: 5, capRatio: 50 }, free: 100 * GB }).p.effectiveCapLimit() === 5 * GB, 'auto: ceil 5GB 截 50GB');
  ok(make({ cfg: { capMode: 'auto', capCeil: 0, capRatio: 0 }, free: 300 * GB }).p.effectiveCapLimit() === 30 * GB, 'auto: capCeil 0 不设最大值上限; capRatio 0 非法回落 10%');
  ok(make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: 0 }).p.effectiveCapLimit() === 8 * GB, 'auto: free 0 时 floor 8GB 仍生效');
  ok(make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: null, playCacheMax: 2 * GB }).p.effectiveCapLimit() === 2 * GB, '环境变量优先于 auto (含 statfs null)');
  ok(make({ cfg: { capMode: 'auto', capCeil: 0, capRatio: 20 }, free: 100 * GB }).p.effectiveCapLimit() === 20 * GB, 'auto: 最大值 0 不截断, 100GB x 20% = 20GB');
  ok(make({ cfg: { capMode: 'auto', capCeil: 0, capRatio: 20 }, free: 20 * GB }).p.effectiveCapLimit() === 8 * GB, 'auto: 最大值 0 时 8GB 下限仍生效');
  ok(make({ cfg: { capMode: 'auto', capCeil: 0, capRatio: 99 }, free: 32768 * GB }).p.effectiveCapLimit() === 32440.32 * GB, 'auto: 32768GB x 99% = 32440.32GB');
  ok(make({ cfg: { capMode: 'auto', capCeil: 1048576, capRatio: 99 }, free: 2000000 * GB }).p.effectiveCapLimit() === 1048576 * GB, 'auto: 最大值上限 1048576GB 生效');
  ok(make({ cfg: { capMode: 'auto', capCeil: 0, capRatio: 1 }, free: 1000 * GB }).p.effectiveCapLimit() === 10 * GB, 'auto: 比例下限 1% 生效');
  ok(make({ cfg: { capMode: 'auto', capCeil: 0, capRatio: 99 }, free: 100 * GB }).p.effectiveCapLimit() === 99 * GB, 'auto: 比例上限 99% 生效');
  ok(make({ cfg: { capMode: 'auto', capCeil: undefined, capRatio: 10 }, free: 300 * GB }).p.effectiveCapLimit() === 30 * GB, 'auto: 缺失最大值回落 0, 不截断');
  ok(make({ cfg: { capMode: 'auto', capCeil: '20', capRatio: 10 }, free: 300 * GB }).p.effectiveCapLimit() === 30 * GB, 'auto: 非数字最大值回落 0');
  ok(make({ cfg: { capMode: 'auto', capCeil: NaN, capRatio: 10 }, free: 300 * GB }).p.effectiveCapLimit() === 30 * GB, 'auto: 非有限最大值回落 0');
  ok(make({ cfg: { capMode: 'auto', capCeil: 0, capRatio: 10 }, free: null }).p.effectiveCapLimit() === null, 'auto: 最大值 0 且读不到可用空间仍返回 null');
}

/* ---------- 3b. statfs 读失败日志节流 ---------- */
console.log('\n== 自动模式读数失败日志节流 ==');
{
  const st = make({ cfg: { capMode: 'auto', capCeil: 0, capRatio: 10 }, free: null });
  ok(st.p.effectiveCapLimit() === null && st.logs.length === 1
    && /读不到缓存所在磁盘的可用空间, 当前不设上限/.test(st.logs[0]), '首次失败返回 null 并记一行说明', st.logs.join(' | '));
  ok(st.p.effectiveCapLimit() === null && st.logs.length === 1, '连续失败不重复记日志');
  st.state.free = 300 * GB;
  ok(st.p.effectiveCapLimit() === 30 * GB && st.logs.length === 1, '读数恢复后可计算且不记失败日志');
  st.state.free = null;
  ok(st.p.effectiveCapLimit() === null && st.logs.length === 2, '恢复后再次失败重新记一行');
  const stU = make({ cfg: { capMode: 'unlimited' }, free: null });
  ok(stU.p.effectiveCapLimit() === null && stU.logs.length === 0, '不限模式不记读数失败日志');
  const stM = make({ cfg: { capMode: 'manual', capFixed: 3 }, free: null });
  ok(stM.p.effectiveCapLimit() === 3 * GB && stM.logs.length === 0, '手动模式不依赖读数也不记失败日志');
}

/* ---------- 4. planTrim 纯计算 ---------- */
console.log('\n== planTrim 计划 ==');
{
  // 不限/非法上限 -> 空计划
  const empty = await make({ cfg: { capMode: 'unlimited' }, files: [playFile(H('a'), 10 * MB, 60)] }).p.planTrim('root', 5 * MB);
  ok(JSON.stringify(empty) === JSON.stringify({ need: 0, freeable: 0, victims: [], over: false, blocked: 0, total: 10 * MB, limit: null }), 'M-12: unlimited 仍给出 total (拒绝卡要显示当前占用), need/freeable/victims 为空', JSON.stringify(empty));
  ok((await make().p.planTrim('root', 0, null)).limit === null, '显式 null 上限 -> 空计划 (limit 保持 null)');
  ok((await make().p.planTrim('root', 0, 0)).need === 0 && (await make().p.planTrim('root', 0, 0)).total === 0, '显式 0 上限 -> 空计划 (不当作 0 上限去删)');
  ok((await make().p.planTrim('root', 0, NaN)).need === 0 && (await make().p.planTrim('root', 0, Infinity)).need === 0, 'NaN/Infinity 上限 -> 空计划');
  ok((await make().p.planTrim('root', 0, -5)).need === 0, '负上限 -> 空计划');
  // 显式上限优先于配置
  const files1 = [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 50), playFile(H('c'), 10 * MB, 40)];
  const r1 = await make({ cfg: { capMode: 'unlimited' }, files: files1 }).p.planTrim('root', 0, 15 * MB);
  ok(r1.limit === 15 * MB && r1.total === 30 * MB && r1.need === 15 * MB && r1.freeable === 30 * MB && r1.over === false && r1.blocked === 0, '显式 15MB 上限: total 30MB, need 15MB, freeable 30MB, over false', JSON.stringify({ ...r1, victims: r1.victims.length }));
  ok(r1.victims.length === 3 && r1.victims[0].p.endsWith('a'.repeat(40) + '.mp4') && r1.victims[2].p.endsWith('c'.repeat(40) + '.mp4'), 'victims 按 mtime 从旧到新 (a,b,c)', r1.victims.map((v) => path.basename(v.p).slice(0, 2)).join(','));
  // 刚好够
  const r2 = await make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 5 * MB, 50)] }).p.planTrim('root', 0, 15 * MB);
  ok(r2.need === 0 && r2.victims.length === 0 && r2.total === 15 * MB && r2.limit === 15 * MB, '刚好够: need 0, 无 victims, 仍返回 total/limit', JSON.stringify(r2));
  // 全部受保护
  const r3 = await make({ files: [playFile(H('a'), 10 * MB, 1), playFile(H('b'), 10 * MB, 4)] }).p.planTrim('root', 0, 5 * MB);
  ok(r3.need === 15 * MB && r3.freeable === 0 && r3.blocked === 2 && r3.victims.length === 0 && r3.over === true, '5 分钟内全部受保护: blocked 2, freeable 0, over true', JSON.stringify({ ...r3, victims: r3.victims.length }));
  // 部分受保护
  const r4 = await make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 2), playFile(H('c'), 10 * MB, 50)] }).p.planTrim('root', 0, 15 * MB);
  ok(r4.blocked === 1 && r4.victims.length === 2 && r4.freeable === 20 * MB && r4.need === 15 * MB && r4.over === false, '部分受保护: blocked 1, victims 2, freeable 20MB', JSON.stringify({ ...r4, victims: r4.victims.length }));
  ok(r4.victims[0].p.endsWith('a'.repeat(40) + '.mp4') && r4.victims[1].p.endsWith('c'.repeat(40) + '.mp4'), '受保护文件不进 victims, 其余保持旧到新');
  // 5 分钟边界: 恰好 5 分钟算可删 (< 300000 才 blocked)
  const exactly = await make({ files: [{ p: 'X:\\p\\' + H('a') + '.mp4', size: 10 * MB, mtime: Date.now() - 5 * 60000 - 50 }] }).p.planTrim('root', 0, 1 * MB);
  ok(exactly.blocked === 0 && exactly.victims.length === 1, '刚过 5 分钟边界可作候选 (now - mtime >= 5min)');
  // 单片超上限
  const r5 = await make({ files: [playFile(H('a'), 40 * MB, 60)] }).p.planTrim('root', 0, 10 * MB);
  ok(r5.need === 30 * MB && r5.freeable === 40 * MB && r5.over === false, '单片 40MB 超 10MB 上限: need 30, freeable 40, over false', JSON.stringify({ ...r5, victims: 1 }));
  // needBytes 推高
  const r6 = await make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 50), playFile(H('c'), 10 * MB, 40)] }).p.planTrim('root', 20 * MB, 15 * MB);
  ok(r6.need === 35 * MB && r6.freeable === 30 * MB && r6.over === true, 'needBytes 20MB 推高: need 35, freeable 30, over true', JSON.stringify({ ...r6, victims: r6.victims.length }));
  // 空桶
  const r7 = await make({ files: [] }).p.planTrim('root', 5 * MB, 1 * MB);
  ok(r7.total === 0 && r7.need === 4 * MB && r7.victims.length === 0 && r7.freeable === 0 && r7.over === true && r7.limit === 1 * MB, '空桶: total 0, need = needBytes - limit = 4MB, over true', JSON.stringify(r7));
  // 刚好不够一个
  const r8 = await make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 50), playFile(H('c'), 10 * MB, 40)] }).p.planTrim('root', 0, 25 * MB);
  ok(r8.need === 5 * MB && r8.freeable === 30 * MB && r8.over === false, '刚好不够一个: need 5MB, freeable 30MB');
  // 缺省上限: 走 effectiveCapLimit
  const d1 = await make({ cfg: { capMode: 'manual', capFixed: 1 }, files: [playFile(H('a'), 1 * MB, 60), playFile(H('b'), 1 * MB, 50)] }).p.planTrim('root', 0);
  ok(d1.limit === 1 * GB && d1.total === 2 * MB && d1.need === 0, '缺省 limit 走 effectiveCapLimit (手动 1GB)');
  const d2 = await make({ cfg: { capMode: 'unlimited' }, files: [playFile(H('a'), 1 * MB, 60)] }).p.planTrim('root', 0);
  ok(d2.limit === null && d2.total === 1 * MB, 'M-12: 缺省 limit 且不限模式 -> limit null 但 total 如实给出');
  const d3 = await make({ cfg: { capMode: 'auto', capRatio: 10, capCeil: 0 }, files: [playFile(H('a'), 1 * MB, 60)] });
  const lim3 = d3.p.effectiveCapLimit(undefined);
  ok(Number.isFinite(lim3) || lim3 === null, 'M-12: effectiveCapLimit(undefined) 不再产生 NaN (按未传参处理, 读实时可用空间)', String(lim3));
  // 非 .mp4 干扰文件不参与
  const r9 = await make({ files: [playFile(H('a'), 10 * MB, 60), { p: 'X:\\cache\\play\\junk.tmp', size: 99 * MB, mtime: Date.now() - 3600000 }] }).p.planTrim('root', 0, 1 * MB);
  ok(r9.total === 10 * MB && r9.victims.length === 1, '非播放缓存文件名不参与统计');
  // 计划只算不删
  const st = make({ files: [playFile(H('a'), 10 * MB, 60)] });
  await st.p.planTrim('root', 0, 1 * MB);
  ok(st.removed.length === 0 && st.files.length === 1, 'planTrim 不删任何文件');
}

/* ---------- 5. applyTrim ---------- */
console.log('\n== applyTrim 执行计划 ==');
{
  ok(JSON.stringify(await make().p.applyTrim(null)) === JSON.stringify({ removed: 0, freed: 0, skipped: 0 }), 'applyTrim(null) -> 0/0/0');
  ok(JSON.stringify(await make().p.applyTrim({ victims: [], need: 0, blocked: 3 })) === JSON.stringify({ removed: 0, freed: 0, skipped: 3 }), '空 victims 但 blocked 3 -> skipped 3');
  const st = make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 50), playFile(H('c'), 10 * MB, 40)] });
  const plan = await st.p.planTrim('root', 0, 15 * MB);
  const r = await st.p.applyTrim(plan);
  ok(r.removed === 2 && r.freed === 20 * MB && r.skipped === 0, 'need 15MB 每个 10MB: 删 2 个即停, freed 20MB', JSON.stringify(r));
  ok(st.files.length === 1 && st.files[0].p.endsWith('c'.repeat(40) + '.mp4'), '最旧的两个被删, 最新的保留');
  // 删不掉跳过并计数
  const st2 = make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 50), playFile(H('c'), 10 * MB, 40)], failRm: [playFile(H('a'), 0, 0).p] });
  const plan2 = await st2.p.planTrim('root', 0, 15 * MB);
  const r2 = await st2.p.applyTrim(plan2);
  ok(r2.removed === 2 && r2.freed === 20 * MB && r2.skipped === 1, '第一个删不掉: skipped 1, 继续删后面的直到够', JSON.stringify(r2));
  // blocked 计入 skipped
  const st3 = make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 1)] });
  const plan3 = await st3.p.planTrim('root', 0, 5 * MB);
  const r3 = await st3.p.applyTrim(plan3);
  ok(r3.removed === 1 && r3.freed === 10 * MB && r3.skipped === 1, 'blocked 1 计入 skipped', JSON.stringify(r3));
  ok(plan3.need === 15 * MB && r3.freed === 10 * MB, '只删候选不够补满 need 时 freed < need');
}

/* ---------- 5b. T-20261230-15 (M-07): isActiveRead 活跃读流保护 ---------- */
console.log('\n== 5b. isActiveRead 活跃读流保护 ==');
{
  const a = playFile(H('a'), 10 * MB, 60);      // 很旧 (超出 5 分钟保护), 但活跃
  const b = playFile(H('b'), 10 * MB, 50);
  const active = new Set([a.p]);
  const st = make({ files: [a, b], isActiveRead: (p) => active.has(p) });
  const plan = await st.p.planTrim('root', 0, 15 * MB);
  ok(plan.total === 20 * MB && plan.need === 5 * MB && plan.victims.length === 1 && plan.victims[0].p === b.p && plan.freeable === 10 * MB && plan.blocked === 1, 'M-07 planTrim: 活跃读流文件被排除 (blocked 1), 只剩不活跃旧文件入 victims', JSON.stringify({ need: plan.need, freeable: plan.freeable, blocked: plan.blocked, victims: plan.victims.length }));
  active.clear();
  const plan2 = await st.p.planTrim('root', 0, 15 * MB);
  ok(plan2.victims.length === 2 && plan2.blocked === 0 && plan2.freeable === 20 * MB, 'M-07 planTrim: 读流关闭后旧文件重新进入候选');

  /* applyTrim 前再查: 计划已生成后文件才变活跃 -> 跳过并计 skipped */
  let activeB2 = false;
  const st2 = make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 50), playFile(H('c'), 10 * MB, 40)], isActiveRead: (p) => activeB2 && p.endsWith(H('b') + '.mp4') });
  const plan3 = await st2.p.planTrim('root', 0, 15 * MB);
  ok(plan3.victims.length === 3 && plan3.victims[0].p.endsWith(H('a') + '.mp4') && plan3.victims[1].p.endsWith(H('b') + '.mp4') && plan3.victims[2].p.endsWith(H('c') + '.mp4') && plan3.blocked === 0, 'M-07 前提: 生成计划时尚未活跃 (a,b,c 均入 victims)');
  activeB2 = true;
  const r3 = await st2.p.applyTrim(plan3);
  ok(r3.removed === 2 && r3.skipped === 1 && st2.files.length === 1 && st2.files[0].p.endsWith(H('b') + '.mp4'), 'M-07 applyTrim: rm 前复查跳过活跃 b (skipped 1), 继续删非活跃 a,c 满足 need', JSON.stringify({ r: r3, left: st2.files.map((f) => path.basename(f.p)) }));

  /* 只活跃一个且容量不够: over=true, 活跃项不进 victims */
  const st3 = make({ files: [playFile(H('a'), 10 * MB, 60), playFile(H('b'), 10 * MB, 50)], isActiveRead: (p) => p.endsWith(H('a') + '.mp4') });
  const plan4 = await st3.p.planTrim('root', 0, 5 * MB);
  ok(plan4.need === 15 * MB && plan4.freeable === 10 * MB && plan4.over === true && plan4.blocked === 1 && plan4.victims.length === 1, 'M-07 planTrim: 活跃项 blocked, 可删不足时 over=true', JSON.stringify({ need: plan4.need, freeable: plan4.freeable, blocked: plan4.blocked, over: plan4.over }));
  const r4 = await st3.p.applyTrim(plan4);
  ok(r4.removed === 1 && r4.skipped === 1 && st3.files.length === 1 && st3.files[0].p.endsWith(H('a') + '.mp4'), 'M-07 applyTrim: 只删不活跃 b, 活跃 a 留下 (skipped 含 blocked 1)');

  /* 真实临时目录: trimPlayCache 对活跃读流同样保护, 关闭后下一轮清理 */
  const dActive = path.join(OUT, 'active-trim');
  fs.mkdirSync(dActive, { recursive: true });
  const realA = path.join(dActive, H('a') + '.mp4');
  const realB = path.join(dActive, H('b') + '.mp4');
  fs.writeFileSync(realA, Buffer.alloc(1024 * 1024, 1));
  fs.writeFileSync(realB, Buffer.alloc(1024 * 1024, 2));
  const old2 = new Date(Date.now() - 60 * 60 * 1000);
  fs.utimesSync(realA, old2, old2);
  fs.utimesSync(realB, old2, old2);
  let liveSet = new Set([realA]);
  const pol = createCachePolicy({
    getThumbCfg: () => ({ capMode: 'manual', capFixed: 1 }),
    cacheFreeBytes: () => 300 * GB,
    eachCacheFile: async (dir, match, fn) => {
      for (const n of fs.readdirSync(dir)) if (match(n)) await fn(path.join(dir, n));
    },
    log: () => {},
    invalidateCacheStat: () => {},
    playCacheMax: 0,
    isActiveRead: (p) => liveSet.has(p),
    fsp: { stat: async (p) => { const st = fs.statSync(p); return { size: st.size, mtimeMs: st.mtimeMs }; }, rm: async (p) => fs.rmSync(p, { force: true }) },
  });
  const realPlan = await pol.planTrim(dActive, 0, 1 * MB);
  ok(realPlan.victims.length === 1 && realPlan.victims[0].p === realB && realPlan.blocked === 1, 'M-07 真实目录 planTrim: 活跃 realA 排除, 仅非活跃 realB 入 victims', JSON.stringify({ victims: realPlan.victims.map((v) => path.basename(v.p)), blocked: realPlan.blocked }));
  const realR = await pol.applyTrim(realPlan);
  ok(realR.removed === 1 && realR.skipped === 1 && fs.existsSync(realA) && !fs.existsSync(realB), 'M-07 真实目录 applyTrim: realA 仍存在, realB 已删', JSON.stringify(realR));
  liveSet = new Set();
  const realPlan2 = await pol.planTrim(dActive, 0, 1);
  ok(realPlan2.victims.length === 1 && realPlan2.victims[0].p === realA && realPlan2.blocked === 0, 'M-07 真实目录 planTrim: 关闭读流后旧产物重新进入候选');
  const realR2 = await pol.applyTrim(realPlan2);
  ok(realR2.removed === 1 && !fs.existsSync(realA), 'M-07 真实目录 applyTrim: 关闭读流后旧产物被删', JSON.stringify(realR2));
}

/* ---------- 6. admitPlay 四结论 ---------- */
console.log('\n== admitPlay 准入判据 ==');
{
  const plan = (total, need, freeable) => ({ total, need, freeable, victims: [], blocked: 0, over: need > freeable, limit: 20 * GB });
  // 放行
  let r = await make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: 300 * GB }).p.admitPlay('root', 3 * GB, plan(5 * GB, 0, 0));
  ok(r.ok === true && r.reason === '' && r.total === 5 * GB && r.needBytes === 3 * GB && r.capLimit === 20 * GB && r.freeBytes === 300 * GB, '放行: 占用 5 + 需求 3 <= 上限 20', JSON.stringify(r));
  ok(r.margin === Math.max(512 * MB, Math.round(3 * GB * 0.1)), 'margin = max(512MB, round(need*10%))', String(r.margin));
  // cap
  r = await make({ free: 300 * GB }).p.admitPlay('root', 3 * GB, plan(19 * GB, 2 * GB, 0.5 * GB));
  ok(r.ok === false && r.reason === 'cap' && r.total === 19 * GB, '拒绝(cap): 清不出够', JSON.stringify(r));
  // trim
  r = await make({ free: 300 * GB }).p.admitPlay('root', 3 * GB, plan(19 * GB, 2 * GB, 5 * GB));
  ok(r.ok === false && r.reason === 'trim' && r.total === 19 * GB, '拒绝(trim): 清了就够', JSON.stringify(r));
  // disk 先判
  r = await make({ free: 1 * GB }).p.admitPlay('root', 3 * GB, plan(19 * GB, 2 * GB, 5 * GB));
  ok(r.ok === false && r.reason === 'disk', 'disk 先判: 物理不够时即使策略是 trim 也回 disk', JSON.stringify(r));
  // disk 分支读 total, 读失败当 0
  r = await make({ free: 1 * GB }).p.admitPlay('root', 3 * GB, plan(19 * GB, 2 * GB, 5 * GB));
  ok(r.total === 0, 'disk 分支给了 plan 时 total 仍为 0 (不采用 plan.total, 与提取前一致)', JSON.stringify(r));
  r = await make({ free: 1 * GB, files: [playFile(H('a'), 7 * MB, 60)] }).p.admitPlay('root', 3 * GB, plan(19 * GB, 2 * GB, 5 * GB));
  ok(r.ok === false && r.reason === 'disk' && r.total === 7 * MB, 'disk 分支带 plan 时仍现读桶统计 total (与提取前一致)', JSON.stringify(r));
  // 不限模式: 策略跳过, 只看物理
  r = await make({ cfg: { capMode: 'unlimited' }, free: 300 * GB }).p.admitPlay('root', 3 * GB, plan(100 * GB, 90 * GB, 0));
  ok(r.ok === true && r.capLimit === null && r.reason === '' && r.total === 0, '不限模式: 策略约束跳过, 放行', JSON.stringify(r));
  r = await make({ cfg: { capMode: 'unlimited' }, free: 1 * GB }).p.admitPlay('root', 3 * GB, plan(100 * GB, 90 * GB, 0));
  ok(r.ok === false && r.reason === 'disk' && r.capLimit === null, '不限模式但物理不够仍 disk', JSON.stringify(r));
  // freeBytes null: 物理跳过
  r = await make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: null }).p.admitPlay('root', 3 * GB, plan(5 * GB, 0, 0));
  ok(r.ok === true && r.freeBytes === null && r.capLimit === null && r.reason === '', '自动模式 freeBytes=null: 上限不限, 物理约束跳过', JSON.stringify(r));
  // 8GB 地板陷阱: 策略上限 8GB 够 (占用 1GB + 需求 6GB <= 8GB) 但盘只剩 5GB -> disk 先拒
  r = await make({ cfg: { capMode: 'auto', capCeil: 20, capRatio: 10 }, free: 5 * GB }).p.admitPlay('root', 6 * GB, plan(1 * GB, 0, 0));
  ok(r.ok === false && r.reason === 'disk' && r.capLimit === 8 * GB, '8GB 地板: 策略上限 8GB 够但盘只剩 5GB 装不下 6GB+边距 -> disk', JSON.stringify(r));
  // 边距: need + margin > free 即拒
  const need = 3 * GB, margin = Math.max(512 * MB, Math.round(need * 0.1));
  r = await make({ free: need + margin }).p.admitPlay('root', need, plan(1 * GB, 0, 0));
  ok(r.ok === true, 'need + margin 恰好等于 free 时放行 (不 >)', JSON.stringify(r));
  r = await make({ free: need + margin - 1 }).p.admitPlay('root', need, plan(1 * GB, 0, 0));
  ok(r.ok === false && r.reason === 'disk', 'need + margin 比 free 多 1 字节即 disk', JSON.stringify(r));
  r = await make({ free: 300 * GB }).p.admitPlay('root', 100, plan(1 * GB, 0, 0));
  ok(r.margin === 512 * MB, '小需求时 margin 为 512MB 地板', String(r.margin));
  // 缺省 plan: 现调 planTrim(root, need, capLimit)
  const st = make({ cfg: { capMode: 'manual', capFixed: 1 }, free: 300 * GB, files: [playFile(H('a'), 600 * MB, 60)] });
  r = await st.p.admitPlay('root', 600 * MB);
  ok(r.ok === false && r.reason === 'trim' && r.capLimit === 1 * GB && r.total === 600 * MB, '无 plan: 现调 planTrim, 600MB+600MB>1GB 且可清 -> trim', JSON.stringify(r));
  r = await make({ cfg: { capMode: 'manual', capFixed: 1 }, free: 300 * GB, files: [playFile(H('a'), 600 * MB, 1)] }).p.admitPlay('root', 600 * MB);
  ok(r.ok === false && r.reason === 'cap' && r.total === 600 * MB, '无 plan: 唯一候选受保护 -> cap', JSON.stringify(r));
  // needBytes 负数/NaN 归一为 0
  r = await make({ free: 300 * GB }).p.admitPlay('root', -100, plan(5 * GB, 0, 0));
  ok(r.needBytes === 0 && r.margin === 512 * MB && r.ok === true, '负 needBytes 归一为 0', JSON.stringify(r));
  r = await make({ free: 300 * GB }).p.admitPlay('root', NaN, plan(5 * GB, 0, 0));
  ok(r.needBytes === 0 && r.ok === true, 'NaN needBytes 归一为 0', JSON.stringify(r));
}

/* ---------- 7. trimPlayCache 日志与返回值 ---------- */
console.log('\n== trimPlayCache ==');
{
  // 不限模式: 不删不记
  const st0 = make({ cfg: { capMode: 'unlimited' }, files: [playFile(H('a'), 10 * MB, 60)] });
  ok(await st0.p.trimPlayCache('root', 0) === 0 && st0.files.length === 1 && st0.logs.length === 0 && st0.invalidated === 0, '不限模式: 返回 0, 不删不记日志');
  // 未超: 不删不记
  const st1 = make({ cfg: { capMode: 'manual', capFixed: 1 }, files: [playFile(H('a'), 10 * MB, 60)] });
  ok(await st1.p.trimPlayCache('root', 0) === 0 && st1.logs.length === 0 && st1.invalidated === 0, '未超上限: 返回 0, 不记日志');
  // 超限可清: 删 + 日志 + invalidate
  const st2 = make({ cfg: { capMode: 'manual', capFixed: 1 }, files: [playFile(H('a'), 600 * MB, 60), playFile(H('b'), 600 * MB, 50)] });
  const removed2 = await st2.p.trimPlayCache('root', 0);
  ok(removed2 === 1 && st2.files.length === 1, '超 1GB 上限: 删 1 个最旧即够', `removed=${removed2} left=${st2.files.length}`);
  ok(st2.logs.length === 1 && /^转封装缓存超上限\(1\.0 GB\):删了 1 个$/.test(st2.logs[0]), '日志: 转封装缓存超上限(1.0 GB):删了 1 个', st2.logs.join(' | '));
  ok(st2.invalidated === 1, '有删除时调用 invalidateCacheStat 一次');
  // 有跳过: 日志带删不掉说明
  const st3 = make({ cfg: { capMode: 'manual', capFixed: 1 }, files: [playFile(H('a'), 600 * MB, 60), playFile(H('b'), 600 * MB, 1)], failRm: [playFile(H('a'), 0, 0).p] });
  const removed3 = await st3.p.trimPlayCache('root', 0);
  ok(removed3 === 0 && st3.files.length === 2, '唯一可删候选删不掉: removed 0');
  ok(st3.logs.some((l) => /删了 0 个, 2 个删不掉\(正被占用或刚播过\)/.test(l)), '日志含删不掉计数 (skipped = 1 失败 + 1 blocked)', st3.logs.join(' | '));
  ok(st3.invalidated === 1, '只有 skipped 时也调用 invalidateCacheStat');
  // 单片超上限 over: needBytes 推高使 need > freeable, 删完后追加 "仍有" 日志
  const st4 = make({ cfg: { capMode: 'manual', capFixed: 1 }, files: [playFile(H('a'), 2 * GB, 60)] });
  const removed4 = await st4.p.trimPlayCache('root', 2 * GB);
  ok(removed4 === 1 && st4.files.length === 0, '单片 2GB 超 1GB 上限且 needBytes 2GB: 仍删掉旧片');
  ok(st4.logs.length === 2 && /^转封装缓存仍有 2\.0 GB\(上限 1\.0 GB\):多半是单片体积就超过上限/.test(st4.logs[1]), 'plan.over 追加 "仍有 X(上限 Y)" 日志', st4.logs.join(' | '));
  // needBytes 计入剩余量日志: 900MB 旧片, 上限 1GB, needBytes 1200MB -> need 1076MB > freeable 900MB
  const st5 = make({ cfg: { capMode: 'manual', capFixed: 1 }, files: [playFile(H('a'), 900 * MB, 60)] });
  await st5.p.trimPlayCache('root', 1200 * MB);
  ok(st5.files.length === 0 && st5.logs.some((l) => /转封装缓存仍有 1\.2 GB\(上限 1\.0 GB\)/.test(l)), 'needBytes 计入 "仍有" 的剩余量 (900+1200-900=1200MB -> 1.2 GB)', st5.logs.join(' | '));
  ok(st5.invalidated === 1, '有删除时调用 invalidateCacheStat 一次 (st5)');
  // 无删除且无跳过时不调用 invalidateCacheStat: 未超上限直接返回 0
  const st6 = make({ cfg: { capMode: 'manual', capFixed: 1 }, files: [playFile(H('a'), 10 * MB, 60)] });
  ok(await st6.p.trimPlayCache('root', 0) === 0 && st6.invalidated === 0 && st6.logs.length === 0, '未超上限: 无删除无跳过, 不调用 invalidateCacheStat 不记日志');
}

/* ---------- 8. playAdmissionError ---------- */
console.log('\n== playAdmissionError ==');
{
  const st = make();
  const gate = { reason: 'cap', needBytes: 123, capLimit: 456, total: 789 };
  const e = st.p.playAdmissionError(gate);
  ok(e instanceof Error && e.message === '超过缓存上限', 'cap 默认文案 超过缓存上限', e.message);
  ok(e.status === 507 && e.refused === 'cap' && e.needBytes === 123 && e.capLimit === 456 && e.playBytes === 789, 'cap: status 507 与结构化字段', JSON.stringify({ status: e.status, refused: e.refused, needBytes: e.needBytes, capLimit: e.capLimit, playBytes: e.playBytes }));
  const e2 = st.p.playAdmissionError({ reason: 'disk', needBytes: 1, capLimit: 2, total: 3 });
  ok(e2.status === 503 && e2.refused === 'disk' && e2.message === '磁盘不符合转封装准入条件', 'disk: status 503 与默认文案', e2.message);
  const e3 = st.p.playAdmissionError(gate, '自定义消息');
  ok(e3.message === '自定义消息' && e3.status === 507, '自定义 message 优先');
  const e4 = st.p.playAdmissionError({ reason: 'disk' }, '');
  ok(e4.message === '磁盘不符合转封装准入条件' && e4.status === 503 && e4.needBytes === undefined, '空 message 回落默认; 缺字段不报错');
}

/* ---------- 9. 真实临时目录: 计划/执行/组合清理的磁盘行为 ---------- */
console.log('\n== 真实临时目录 ==');
{
  const dir = path.join(OUT, 'play');
  fs.mkdirSync(dir, { recursive: true });
  const realEach = async (root, match, fn) => {
    let items;
    try { items = await fs.promises.readdir(root, { withFileTypes: true }); } catch { return; }
    for (const it of items) if (it.isFile() && match(it.name)) await fn(path.join(root, it.name));
  };
  const logs = [];
  let invalidated = 0;
  let cfg = { capMode: 'manual', capFixed: 1, capCeil: 20, capRatio: 10 };
  const p = createCachePolicy({ getThumbCfg: () => cfg, cacheFreeBytes: () => 300 * GB, eachCacheFile: realEach, log: (...a) => logs.push(a.join(' ')), invalidateCacheStat: () => { invalidated++; }, playCacheMax: 0 });
  const mk = (name, size, ageMin) => { const fp = path.join(dir, name + '.mp4'); fs.writeFileSync(fp, Buffer.alloc(size, 0x41)); const t = new Date(Date.now() - ageMin * 60000); fs.utimesSync(fp, t, t); return fp; };
  const f1 = mk(H('a'), 600 * MB, 60), f2 = mk(H('b'), 600 * MB, 50), f3 = mk(H('c'), 600 * MB, 40);
  fs.writeFileSync(path.join(dir, 'junk.tmp'), Buffer.alloc(4096, 0x42));
  const plan = await p.planTrim(dir, 0);
  ok(plan.total === 1800 * MB && plan.limit === 1 * GB && plan.need === 776 * MB && plan.freeable === 1800 * MB && plan.victims.length === 3, '真实桶: total 1800MB, need 776MB, 3 候选', JSON.stringify({ ...plan, victims: plan.victims.length }));
  ok(fs.existsSync(f1) && fs.existsSync(f2) && fs.existsSync(f3), 'planTrim 后文件一个没少');
  const removed = await p.trimPlayCache(dir, 0);
  ok(removed === 2 && !fs.existsSync(f1) && !fs.existsSync(f2) && fs.existsSync(f3), 'trimPlayCache 删最旧 2 个, 最新的保留', `removed=${removed}`);
  ok(fs.existsSync(path.join(dir, 'junk.tmp')), '非 .mp4 干扰文件未被删');
  ok(invalidated === 1 && logs.length === 1, '真实清理记 1 条日志并失效统计');
  // 受保护的新文件不删
  const fresh = mk(H('d'), 10 * MB, 1);
  cfg = { capMode: 'manual', capFixed: 1, capCeil: 20, capRatio: 10 };
  const before = fs.readdirSync(dir).length;
  const r0 = await p.trimPlayCache(dir, 0);
  ok(r0 === 0 && fs.existsSync(fresh) && fs.readdirSync(dir).length === before, '未超上限时新文件不受影响');
  // 把上限降到 1MB 逻辑值以触发真实删除? capFixed 最小 1GB, 用显式 planTrim/applyTrim 验证 5 分钟保护
  const planFresh = await p.planTrim(dir, 0, 1 * MB);
  ok(planFresh.blocked === 1 && planFresh.victims.length === 1 && planFresh.victims[0].p.endsWith('c'.repeat(40) + '.mp4'), '真实桶显式 1MB 上限: 5 分钟内新文件 blocked, 旧文件入 victims', JSON.stringify({ blocked: planFresh.blocked, victims: planFresh.victims.length }));
  const rr = await p.applyTrim(planFresh);
  ok(rr.removed === 1 && rr.skipped === 1 && fs.existsSync(fresh), 'applyTrim 删旧留新, skipped 含 blocked 1', JSON.stringify(rr));
}

/* ---------- 10. 模块独立性 ---------- */
console.log('\n== 模块独立性 ==');
{
  const src = fs.readFileSync(path.join(ROOT, 'src', 'cache-policy.js'), 'utf8');
  const reqs = [...src.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  ok(reqs.length === 1 && reqs[0] === 'fs/promises', '唯一依赖是内置 fs/promises', reqs.join(','));
  ok(!/require\(['"]\.\.\/server/.test(src), '模块不 require server.js');
  ok(!/^function (getThumbCfg|cacheFreeBytes|eachCacheFile|log|invalidateCacheStat)\b/m.test(src), '配置读取/可用空间/遍历/日志/失效回调均非模块内定义, 由注入提供');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(srv.includes("require('./src/cache-policy')") && srv.includes('createCachePolicy({'), 'server.js 引用并创建 cache-policy');
  ok(!/^async function planTrim\(/m.test(srv) && !/^async function admitPlay\(/m.test(srv) && !/^async function trimPlayCache\(/m.test(srv) && !/^async function applyTrim\(/m.test(srv), 'server.js 不再定义策略函数实现 (只保留非 async 薄转发)');
  ok(!/^function effectiveCapLimit\(/m.test(srv.replace(/function effectiveCapLimit\(\) \{\n  return cachePolicy\.effectiveCapLimit\(\);\n\}/, '')), 'effectiveCapLimit 实现已移除');
}

} finally {
  /* T-20261216-05: 断言抛错也清理临时目录 (Windows 句柄释放可能延迟, 重试几次). */
  for (let i = 0; i < 5; i++) {
    try { fs.rmSync(OUT, { recursive: true, force: true }); break; } catch { await new Promise((r) => setTimeout(r, 300)); }
  }
}
console.log(`\n${pass} 通过 / ${fail} 失败`);
/* 用退出码而不是 process.exit(): 后者在 Windows 管道上会等待 stdout 刷新,
   本套件已把大体积临时文件同步清理完毕, 事件循环空后自然退出即可. */
process.exitCode = fail ? 1 : 0;
