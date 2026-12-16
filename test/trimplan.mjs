/* trimPlayCache 拆分后的行为等价验证 (2026-12-13).
 *
 * 背景: 准入拒绝(作用 B)要在**提交任务之前**回答"这部片装得下吗", 那时绝不能
 * 删任何东西 -- 先删了才发现还是不够, 用户既没看成片又丢了缓存. 原来
 * trimPlayCache 把"算"与"删"写在一个函数里, 只有"先删后判"一种用法.
 * 现在拆成 planTrim(纯算) / applyTrim(只删) / trimPlayCache(组合, 留给旧调用点).
 *
 * 这个拆分最容易出的 bug 是**行为漂移**: 拆分本身不改任何数字, 但重写一遍
 * 很容易把边界条件改掉(够了就停 / 5 分钟保护 / 单片超上限). 所以本套件的做法是
 * 把**旧实现**原样抄一份当参考实现, 在同一批构造的桶上逐个比输出.
 *
 * 参考实现不 import 服务端任何东西: 它就是 git show HEAD~1:server.js 里那段代码.
 * 抄一份而不是 import, 是因为要验的正是"新代码与旧代码等价", 两边不能共用实现.
 *
 * 用法: node test/trimplan.mjs
 * 依赖: 无(纯文件系统)
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/trimplan.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const OUT = path.join(os.tmpdir(), 'lanshelf-trimplan');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

/* ---------------- 从 server.js 抽出被测实现 ----------------
   不 import(server.js 一执行就起服务). 用正则切出三个函数体, 在沙箱里 eval.
   切的时候断言"恰好切到一个", 切不到就报错 -- 否则测试会静默变成空跑. */
const SRC = fs.readFileSync(path.join(import.meta.dirname, '..', 'server.js'), 'utf8');
/* T-20261216-05: 三个策略函数已提取到 src/cache-policy.js (模块内缩进 2 格), 从这里切.
   沙箱注入的依赖名与模块内引用的自由变量名一致 (PLAY_CACHE_MAX / CACHE_PLAY_RE / fsp /
   fmtBytes / log / invalidateCacheStat / eachCacheFile / effectiveCapLimit). */
const POLICY_SRC = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'cache-policy.js'), 'utf8');

function sliceFn(name) {
  const re = new RegExp(`^\\s*async function ${name}\\(`, 'm');
  const m = re.exec(POLICY_SRC);
  if (!m) throw new Error(`在 src/cache-policy.js 里找不到 async function ${name}`);
  // 从函数头开始, 按大括号配平找到结尾
  let i = POLICY_SRC.indexOf('{', m.index);
  let depth = 0, j = i;
  for (; j < POLICY_SRC.length; j++) {
    if (POLICY_SRC[j] === '{') depth++;
    else if (POLICY_SRC[j] === '}') { depth--; if (!depth) break; }
  }
  return POLICY_SRC.slice(m.index, j + 1);
}

const FN_PLAN = sliceFn('planTrim');
const FN_APPLY = sliceFn('applyTrim');
const FN_TRIM = sliceFn('trimPlayCache');
ok(Boolean(FN_PLAN && FN_APPLY && FN_TRIM), '三个函数都从 src/cache-policy.js 里切出来了');

/* 沙箱: 注入被测实现需要的全部外部符号.
   PLAY_CACHE_MAX 用可变闭包, 每个用例自己设. */
function makeSandbox(playCacheMax) {
  const logs = [];
  const mod = { PLAY_CACHE_MAX: playCacheMax };
  const ctx = {
    PLAY_CACHE_MAX: playCacheMax,
    effectiveCapLimit: () => playCacheMax > 0 ? playCacheMax : null,
    CACHE_PLAY_RE: /\.mp4$/i,
    fsp: fs.promises,
    fmtBytes: (n) => `${(n / 1048576).toFixed(1)}MB`,
    log: (...a) => logs.push(a.join(' ')),
    invalidateCacheStat: () => {},
    /* eachCacheFile 的最小子集: 本套件的桶是扁平的, 不需要 shard 下钻. */
    eachCacheFile: async (root, match, fn) => {
      let items;
      try { items = fs.readdirSync(root, { withFileTypes: true }); } catch { return; }
      for (const it of items) {
        if (!it.isFile()) continue;
        if (!match(it.name)) continue;
        await fn(path.join(root, it.name));
      }
    },
    __mod: mod,
  };
  const names = Object.keys(ctx);
  const body = `const effectiveCapMode = () => PLAY_CACHE_MAX > 0 ? 'manual' : 'unlimited';\n${FN_PLAN}\n${FN_APPLY}\n${FN_TRIM}\nreturn { planTrim, applyTrim, trimPlayCache };`;
  // eslint-disable-next-line no-new-func
  const factory = new Function(...names, body);
  return { api: factory(...names.map((n) => ctx[n])), logs, ctx };
}

/* ---------------- 参考实现: 旧 trimPlayCache 原样 ----------------
   抄自拆分前的 server.js. 唯一改动是把 eachCacheFile 换成同一个最小实现. */
async function refTrim(root, needBytes, PLAY_CACHE_MAX, eachCacheFile) {
  const fsp = fs.promises;
  if (!PLAY_CACHE_MAX || PLAY_CACHE_MAX <= 0) return 0;   // 不限制
  const files = [];
  await eachCacheFile(root, (n) => /\.mp4$/i.test(n), async (p) => {
    try { const st = await fsp.stat(p); files.push({ p, size: st.size, mtime: st.mtimeMs }); } catch { /* ignore */ }
  });
  let total = files.reduce((s, f) => s + f.size, 0) + (needBytes || 0);
  if (total <= PLAY_CACHE_MAX) return 0;
  files.sort((a, b) => a.mtime - b.mtime);
  let removed = 0, skipped = 0;
  const now = Date.now();
  for (const f of files) {
    if (total <= PLAY_CACHE_MAX) break;
    if (now - f.mtime < 5 * 60 * 1000) { skipped++; continue; }
    try { await fsp.rm(f.p, { force: true }); total -= f.size; removed++; }
    catch (_) { skipped++; }
  }
  return removed;
}

/* ---------------- 造桶 ----------------
   ages: 每个文件"多少分钟前被碰过". <5 的是保护内的. */
function makeBucket(name, sizes, ages) {
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const now = Date.now();
  for (let i = 0; i < sizes.length; i++) {
    const p = path.join(dir, `f${i}.mp4`);
    fs.writeFileSync(p, Buffer.alloc(sizes[i], 0x41));
    const t = new Date(now - ages[i] * 60 * 1000);
    fs.utimesSync(p, t, t);
  }
  // 非 .mp4 的干扰文件: 旧实现按 CACHE_PLAY_RE 过滤, 新实现必须一样
  fs.writeFileSync(path.join(dir, 'notplay.tmp'), Buffer.alloc(1024, 0x42));
  return dir;
}

const MB = 1024 * 1024;

/* ---------------- 用例表 ----------------
   每个用例: 桶(大小 MB, 年龄分钟) / needBytes / 上限.
   判据: 新实现删掉的个数 == 参考实现删掉的个数, 且剩下的大小集合一致. */
const CASES = [
  { name: '01-不够上限', sizes: [10, 10, 10], ages: [60, 50, 40], need: 0, cap: 15 * MB },
  { name: '02-刚好够', sizes: [10, 5], ages: [60, 50], need: 0, cap: 15 * MB },
  { name: '03-全部受保护', sizes: [10, 10], ages: [1, 2], need: 0, cap: 5 * MB },
  { name: '04-部分受保护', sizes: [10, 10, 10], ages: [60, 2, 50], need: 0, cap: 15 * MB },
  { name: '05-单片超上限', sizes: [40], ages: [60], need: 0, cap: 10 * MB },
  { name: '06-needBytes 推高', sizes: [10, 10, 10], ages: [60, 50, 40], need: 20 * MB, cap: 15 * MB },
  { name: '07-空桶', sizes: [], ages: [], need: 5 * MB, cap: 1 * MB },
  { name: '08-不限模式', sizes: [10, 10], ages: [60, 50], need: 0, cap: 0 },
  { name: '09-刚好不够一个', sizes: [10, 10, 10], ages: [60, 50, 40], need: 0, cap: 25 * MB },
];

console.log('== 1. 新 trimPlayCache 与旧实现删掉同样多的文件 ==');
for (const c of CASES) {
  const dirA = makeBucket(`${c.name}-ref`, c.sizes.map((x) => x * MB), c.ages);
  const dirB = makeBucket(`${c.name}-new`, c.sizes.map((x) => x * MB), c.ages);
  const ctxEach = async (root, match, fn) => {
    let items;
    try { items = fs.readdirSync(root, { withFileTypes: true }); } catch { return; }
    for (const it of items) {
      if (!it.isFile() || !match(it.name)) continue;
      await fn(path.join(root, it.name));
    }
  };
  const refRemoved = await refTrim(dirA, c.need, c.cap, ctxEach);
  const sb = makeSandbox(c.cap);
  const newRemoved = await sb.api.trimPlayCache(dirB, c.need);
  const leftA = fs.readdirSync(dirA).filter((n) => n.endsWith('.mp4')).sort();
  const leftB = fs.readdirSync(dirB).filter((n) => n.endsWith('.mp4')).sort();
  ok(refRemoved === newRemoved, `${c.name}: 删掉个数一致 (${refRemoved})`, `旧 ${refRemoved} / 新 ${newRemoved}`);
  ok(JSON.stringify(leftA) === JSON.stringify(leftB), `${c.name}: 剩下的文件集合一致`, `${leftA} vs ${leftB}`);
}

console.log('\n== 2. planTrim 只算不删 ==');
for (const c of CASES) {
  const dir = makeBucket(`${c.name}-plan`, c.sizes.map((x) => x * MB), c.ages);
  const before = fs.readdirSync(dir).sort();
  const sb = makeSandbox(c.cap);
  const plan = await sb.api.planTrim(dir, c.need);
  const after = fs.readdirSync(dir).sort();
  ok(JSON.stringify(before) === JSON.stringify(after),
    `${c.name}: 调 planTrim 后文件一个没少 (${before.length} 个)`,
    `${before.length} -> ${after.length}`);
  /* plan 自洽: need 与 freeable 的关系要能推出 over */
  ok(plan.over === (plan.need > plan.freeable),
    `${c.name}: over == (need > freeable)  [need=${plan.need} freeable=${plan.freeable}]`);
}

console.log('\n== 3. planTrim 的字段自洽 ==');
{
  const sb = makeSandbox(15 * MB);
  const dir = makeBucket('selfcheck', [10 * MB, 10 * MB, 10 * MB], [60, 50, 40]);
  const plan = await sb.api.planTrim(dir, 0);
  ok(plan.total === 30 * MB, `total 是桶里 .mp4 的总字节 (${plan.total})`, String(plan.total));
  ok(plan.limit === 15 * MB, `limit 取自 PLAY_CACHE_MAX (${plan.limit})`, String(plan.limit));
  ok(plan.need === 15 * MB, `need = total - limit = 15MB (${plan.need})`, String(plan.need));
  ok(plan.victims.length === 3, `victims 含全部 3 个 (都过了 5 分钟)`, String(plan.victims.length));
  ok(plan.victims[0].mtime <= plan.victims[1].mtime, 'victims 按 mtime 从旧到新排');
  ok(plan.freeable === 30 * MB, `freeable 是候选总字节 (${plan.freeable})`, String(plan.freeable));
  ok(plan.over === false, 'over=false: 删光候选能腾出 30MB > need 15MB');
  /* 干扰文件不进统计: notplay.tmp 不在 CACHE_PLAY_RE 里 */
  ok(!plan.victims.some((v) => v.p.endsWith('.tmp')), '非 .mp4 的干扰文件不在 victims 里');
}

console.log('\n== 4. applyTrim 够了就停, 不多删 ==');
{
  const sb = makeSandbox(15 * MB);
  const dir = makeBucket('stop-early', [10 * MB, 10 * MB, 10 * MB], [60, 50, 40]);
  const plan = await sb.api.planTrim(dir, 0);
  const r = await sb.api.applyTrim(plan);
  /* need = 15MB, 每个 10MB: 删第 1 个后还差 5MB, 删第 2 个后够了 -> 应停, 第 3 个留着 */
  ok(r.removed === 2, `只删了 2 个就够 (need 15MB, 每个 10MB)`, `实际 ${r.removed}`);
  const left = fs.readdirSync(dir).filter((n) => n.endsWith('.mp4'));
  ok(left.length === 1, `剩 1 个没删 (${left.join(',')})`, String(left.length));
}

console.log('\n== 5. 空计划是安全的 ==');
{
  const sb = makeSandbox(0);
  const dir = makeBucket('noop', [10 * MB], [60]);
  const plan = await sb.api.planTrim(dir, 999 * MB);
  ok(plan.need === 0 && plan.victims.length === 0, 'PLAY_CACHE_MAX=0 时 plan 全空');
  const r = await sb.api.applyTrim(plan);
  ok(r.removed === 0 && r.freed === 0, 'applyTrim 对空计划返回 0/0');
  ok(fs.readdirSync(dir).filter((n) => n.endsWith('.mp4')).length === 1, '文件没被动');
  const r2 = await sb.api.applyTrim(null);
  ok(r2.removed === 0, 'applyTrim(null) 不抛错, 返回 0');
}

try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* 文件还被占着 */ }
console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
