/* 作用 B 准入拒绝的三层验证 (2026-12-13).
 *
 * 三层分工:
 *   层 1  单元   admitPlay 在构造的桶/上限下给出的 reason 正确
 *   层 2  集成   "装不下"时提交被拒, 且**盘上文件数不变**
 *   层 3  真机   已实测(见下)
 *
 * 层 2 那条"文件数不变"为什么是核心: 拒绝路径最容易出的 bug 是**先删了才判断
 * 装不下** -- 删完发现还是不够, 任务没起,缓存没了. planTrim / applyTrim 拆开
 * 就是为了让这个 bug 结构上不可能发生, 本套件要把它钉住.
 *
 * 层 1 的做法与 trimplan 同: 从 server.js 切出 admitPlay 在沙箱里跑, 注入
 * effectiveCapLimit / cacheFreeBytes / planTrim 的替身, 逐个验 reason 的四种取值.
 *
 * 用法: node test/admit.mjs
 * 依赖: 无
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/admit.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.ADM_PORT || 8941);
const OUT = path.join(os.tmpdir(), 'lanshelf-admit');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
/* T-20261216-05: admitPlay 已提取到 src/cache-policy.js (模块内缩进 2 格), 从这里切;
   沙箱注入的 effectiveCapLimit / cacheFreeBytes / planTrim 与模块内引用的自由变量同名. */
const POLICY_SRC = fs.readFileSync(path.join(ROOT, 'src', 'cache-policy.js'), 'utf8');
function sliceFn(name) {
  const re = new RegExp(`^\\s*async function ${name}\\(`, 'm');
  const m = re.exec(POLICY_SRC);
  if (!m) throw new Error(`在 src/cache-policy.js 里找不到 async function ${name}`);
  let i = POLICY_SRC.indexOf('{', m.index);
  let depth = 0, j = i;
  for (; j < POLICY_SRC.length; j++) {
    if (POLICY_SRC[j] === '{') depth++;
    else if (POLICY_SRC[j] === '}') { depth--; if (!depth) break; }
  }
  return POLICY_SRC.slice(m.index, j + 1);
}
const FN_ADMIT = sliceFn('admitPlay');

/** 沙箱: admitPlay 只依赖四个外部符号, 全部注入成可控的替身. */
function makeAdmit({ capLimit, freeBytes, plan }) {
  const ctx = {
    effectiveCapLimit: () => capLimit,
    cacheFreeBytes: () => freeBytes,
    planTrim: async () => plan,
    fmtBytes: (n) => `${Math.round(n / 1048576)}MB`,
  };
  const names = Object.keys(ctx);
  // eslint-disable-next-line no-new-func
  const f = new Function(...names, `${FN_ADMIT}\nreturn admitPlay;`);
  return f(...names.map((n) => ctx[n]));
}

const MB = 1024 * 1024;
const GB = 1024 * MB;

console.log('== 层 1: admitPlay 的四种结论 ==');
{
  /* 放行: 占用 + 需求 <= 上限, 物理也够 */
  const a = makeAdmit({ capLimit: 20 * GB, freeBytes: 300 * GB, plan: { total: 5 * GB, need: 0, freeable: 0 } });
  const r = await a('/x', 3 * GB);
  ok(r.ok === true && r.reason === '', '放行: 占用 5GB + 需求 3GB <= 上限 20GB', JSON.stringify(r));

  /* 策略不够且清不出来 -> 'cap' */
  const b = makeAdmit({
    capLimit: 20 * GB, freeBytes: 300 * GB,
    plan: { total: 19 * GB, need: 2 * GB, freeable: 0.5 * GB },
  });
  const rb = await b('/x', 3 * GB);
  ok(rb.ok === false && rb.reason === 'cap',
    '拒绝(cap): 需 3GB, 只差 2GB 但候选只能腾 0.5GB', JSON.stringify(rb));

  /* 策略不够但清得出来 -> 'trim', 放行 */
  const c = makeAdmit({
    capLimit: 20 * GB, freeBytes: 300 * GB,
    plan: { total: 19 * GB, need: 2 * GB, freeable: 5 * GB },
  });
  const rc = await c('/x', 3 * GB);
  ok(rc.ok === false && rc.reason === 'trim',
    '放行(trim): 清了缓存就够 -- 这一档由 convertPlayable 的 trimPlayCache 负责', JSON.stringify(rc));

  /* 物理不够 -> 'disk' */
  const d = makeAdmit({ capLimit: 20 * GB, freeBytes: 1 * GB, plan: { total: 0, need: 0, freeable: 0 } });
  const rd = await d('/x', 3 * GB);
  ok(rd.ok === false && rd.reason === 'disk',
    '拒绝(disk): 物理只剩 1GB, 需 3GB + 边距', JSON.stringify(rd));

  /* 不限模式: capLimit 为 null, 只剩物理约束 */
  const e = makeAdmit({ capLimit: null, freeBytes: 300 * GB, plan: { total: 900 * GB, need: 0, freeable: 0 } });
  const re2 = await e('/x', 3 * GB);
  ok(re2.ok === true, '不限模式: 占用再大也放行(策略约束整条跳过)', JSON.stringify(re2));
  const e2 = makeAdmit({ capLimit: null, freeBytes: 1 * GB, plan: { total: 0, need: 0, freeable: 0 } });
  const re3 = await e2('/x', 3 * GB);
  ok(re3.ok === false && re3.reason === 'disk', '不限模式但物理不够: 仍拒绝', JSON.stringify(re3));

  /* statfs 取不到(freeBytes 为 null): 物理约束跳过, 不能当 0 算 */
  const f2 = makeAdmit({ capLimit: 20 * GB, freeBytes: null, plan: { total: 1 * GB, need: 0, freeable: 0 } });
  const rf = await f2('/x', 3 * GB);
  ok(rf.ok === true, 'freeBytes=null: 物理约束跳过, 不当 0 算(否则每次提交都被拒)', JSON.stringify(rf));

  /* 8 GB 地板那个陷阱: capLimit 报 8GB 而盘只剩 5GB */
  const g = makeAdmit({ capLimit: 8 * GB, freeBytes: 5 * GB, plan: { total: 0, need: 0, freeable: 0 } });
  const rg = await g('/x', 6 * GB);
  ok(rg.ok === false && rg.reason === 'disk',
    '8GB 地板陷阱: capLimit 说 8GB 够, 但盘只剩 5GB -> 按 disk 拒(取严生效)', JSON.stringify(rg));

  /* 边距: 刚好等于剩余空间也要拒(留 0 会写到最后一个字节 ENOSPC) */
  const h = makeAdmit({ capLimit: null, freeBytes: 3 * GB, plan: { total: 0, need: 0, freeable: 0 } });
  const rh = await h('/x', 3 * GB);
  ok(rh.ok === false && rh.reason === 'disk',
    '边距生效: 需求恰好等于可用空间时仍拒(要留边距)', JSON.stringify(rh));
  ok(rh.margin >= 512 * MB, `边距至少 512MB (${Math.round(rh.margin / MB)}MB)`, String(rh.margin));
}

/* ---------------- 层 2: 集成 ---------------- */
console.log('\n== 层 2: 装不下时提交被拒, 且盘上文件数不变 ==');
fs.rmSync(OUT, { recursive: true, force: true });
const DATA = path.join(OUT, 'data');
const CACHE = path.join(OUT, 'cache');
const CFG = path.join(OUT, 'config');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(CFG, { recursive: true });
fs.writeFileSync(path.join(CFG, 'folders.json'), JSON.stringify({
  folders: [{ name: '夹具', path: DATA }], overrides: {},
}, null, 1), 'utf8');

/* 造一个"必须转封装"的源: 扩展名 .mkv 走容器不认那条路.
   内容不重要(不会真转到那一步 -- 我们要的是被拒之前就停), 但必须是个能 stat 的文件. */
const SRC_FAKE = path.join(DATA, 'need-remux.mkv');
fs.writeFileSync(SRC_FAKE, Buffer.alloc(2 * MB, 0x41));

/* 造一个装满的 play 桶, 而且要**清不出来**.
   ⚠ 路径是 <cache>/.thumbcache/play/<两位分片>/<40位键>.mp4:
     cacheDir() 返回的是 .thumbcache 那一层(DEFAULT_CACHE_DIR), 而 play 桶在它下面.
     第一版夹具放在 <cache>/play, 与真实布局差一层, planTrim 收到 0 个候选 ->
     victims 为空 -> 结论仍是 cap, 回包看着对, 但**测不到"先删后判"那个 bug**.
     这一层差异是 2026-12-13 用 DIAG 日志打出来的(root=...\.thumbcache\play),
     不是读码推的.
   ⚠ 文件名必须是 40 位十六进制: CACHE_PLAY_RE = /^[0-9a-f]{40}\.mp4$/
     (play 桶的键是 sha1).
   ⚠ 要让 freeable < need 同时 freeable > 0:
       候选 4MB(保护期外, 可删), 需求 2MB, 上限 1MB
       need = 4 + 2 - 1 = 5MB, freeable = 4MB -> 5 > 4 -> cap 拒绝
     这样候选确实可删(实现若先删会删掉它们), 但删光也不够(所以结论是拒绝). */
const PLAY_ROOT = path.join(CACHE, '.thumbcache', 'play');
fs.mkdirSync(PLAY_ROOT, { recursive: true });
const SHARD = path.join(PLAY_ROOT, 'ab');
fs.mkdirSync(SHARD, { recursive: true });
const old = new Date(Date.now() - 60 * 60 * 1000);
const KEY = (i) => String(i).repeat(40).slice(0, 40);        // 40 位十六进制
for (let i = 0; i < 4; i++) {
  const p = path.join(SHARD, `${KEY(i)}.mp4`);
  fs.writeFileSync(p, Buffer.alloc(MB, 0x42));
  fs.utimesSync(p, old, old);       // 保护期外 = 可删候选
}
const beforeFiles = fs.readdirSync(SHARD).length;
const beforeBytes = fs.readdirSync(SHARD).reduce((s, n) => s + fs.statSync(path.join(SHARD, n)).size, 0);
console.log(`  桶内 ${beforeFiles} 个文件 / ${Math.round(beforeBytes / MB)}MB (全部是可删候选, 保护期外)`);

/* 上限 1MB: need = 4 + 2 - 1 = 5MB, freeable = 4MB -> 5 > 4 -> cap 拒绝.
   候选确实可删(先删后判会删掉它们), 但删光也不够 -- 正好测出那个 bug. */
const CAP = 1 * MB;
const env = {
  ...process.env,
  LANSHELF_DATA: CFG, LANSHELF_CACHE: CACHE, PORT: String(PORT),
  /* T-20261216-06: 日志/审计与本机令牌目录也指到临时目录, 不写真实 logs/ 或读真实令牌. */
  LANSHELF_LOG_DIR: path.join(OUT, 'logs'),
  LOCALAPPDATA: path.join(OUT, 'localappdata'),
  PLAY_CACHE_MAX: String(CAP),
};
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'pipe' });
let srvOut = '';
srv.stdout.on('data', (d) => { srvOut += d.toString(); });
srv.stderr.on('data', (d) => { srvOut += d.toString(); });

const base = `http://127.0.0.1:${PORT}`;
const H = { 'sec-fetch-site': 'same-origin' };

try {
  let up = false;
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/api/config?full=1`, { headers: H }); if (r.ok) { up = true; break; } } catch { /* 还没起来 */ }
    await sleep(200);
  }
  ok(up, '实例起来了');
  if (up) {
    const rel = encodeURIComponent('夹具/need-remux.mkv');
    let d = null;
    try {
      const r = await fetch(`${base}/api/play/status?rel=${rel}&retry=1`, { headers: H });
      ok(r.ok, `status 返回 200 (${r.status})`);
      if (r.ok) d = await r.json();
    } catch (e) { ok(false, 'status 请求没抛错', e.message); }

    if (d) {
      console.log('  回包: ' + JSON.stringify(d));
      ok(d.refused === true, '回包带 refused: true', String(d.refused));
      ok(d.converting !== true, '没有起任务 (converting 不是 true)', String(d.converting));
      ok(typeof d.needBytes === 'number' && d.needBytes > 0, `带 needBytes (${d.needBytes})`, String(d.needBytes));
      ok(d.capLimit === CAP, `带 capLimit = PLAY_CACHE_MAX (${d.capLimit})`, String(d.capLimit));
      ok(d.refuseReason === 'cap' || d.refuseReason === 'disk',
        `refuseReason 是 cap 或 disk (${d.refuseReason})`, String(d.refuseReason));
    }

    /* ★ 核心断言: 拒绝路径不许动盘 */
    const afterFiles = fs.readdirSync(SHARD).length;
    const afterBytes = fs.readdirSync(SHARD).reduce((s, n) => s + fs.statSync(path.join(SHARD, n)).size, 0);
    ok(afterFiles === beforeFiles,
      `拒绝后文件数不变 (${beforeFiles} -> ${afterFiles})`, `${beforeFiles} -> ${afterFiles}`);
    ok(afterBytes === beforeBytes,
      `拒绝后字节数不变 (${beforeBytes} -> ${afterBytes})`, `${beforeBytes} -> ${afterBytes}`);

    /* 再来一次: 重复拒绝也不许动盘, 而且不许留下任务记录
       (留下的话第二次会读到 error 负缓存, 前端那颗"重新转封装"点不动). */
    try {
      const r2 = await fetch(`${base}/api/play/status?rel=${rel}&retry=1`, { headers: H });
      const d2 = r2.ok ? await r2.json() : null;
      ok(d2 && d2.refused === true, '第二次请求仍返回 refused(没被负缓存吃掉)',
        d2 ? JSON.stringify(d2).slice(0, 120) : 'null');
    } catch (e) { ok(false, '第二次请求没抛错', e.message); }
    const after2 = fs.readdirSync(SHARD).length;
    ok(after2 === beforeFiles, `两次拒绝后文件数仍不变 (${after2})`, String(after2));
  }
} finally {
  try { srv.kill(); } catch { /* 已经退了 */ }
  await sleep(300);
  try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* 文件还被占着 */ }
}

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
