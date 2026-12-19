/* 一次性验证: no-store -> no-cache 后, 静态文件的缓存协商是否真的通了.
   流程: 用临时端口 + 临时缓存目录拉起 server.js 的一个实例, 请求 /index.html 两次,
   断言 (1) 200 带 Cache-Control: no-cache 与 ETag; (2) 带 If-None-Match 再请求得到 304
   且 304 的头与 200 一致. 全程不碰正在跑的 8787 服务, 也不写 logs/.
   + 2026-10-16 追加: /api/thumbcache 的"缓存数字"口径(见下面的 WANT).
   用法: node test/cachecheck.mjs                                              */
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/cachecheck.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = 8799;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-cachecheck-'));

/* ---- 造一份"已知大小"的缓存, 用来钉住 /api/thumbcache 的数字 ----
   为什么要有这一段: 旧 cacheStat 是**5 趟**遍历 + 把 stat 失败静默吞掉, 于是同一个进程
   连着两次调用 imgBytes 报 42714 又报 9670(磁盘上真实是 90.4 MB),playBytes 报 30.7 MB
   (真实 3.44 GB), 托盘上"已用空间"一直是错的.这里用确定的内容把口径钉死:
   图片/视频/play 各归各位, .meta 与 .tmp 与 subs/ 都不许混进来. */
const hex40 = (c) => c.repeat(40);
const CACHE_SEED = [
  ['jpg', 'a1', 'b2', hex40('1') + '.webp', 1000],
  ['jpg', 'a1', 'b2', hex40('2') + '.webp', 2000],
  ['jpg', 'c3', 'd4', hex40('3') + '.jpg', 3000],
  ['video', 'a1', 'b2', hex40('4') + '.jpg', 4000],
  ['video', 'a1', 'b2', hex40('5') + '.jpg', 5000],
  ['video', 'a1', 'b2', hex40('4') + '.jpg.meta', 10],      // 旁路: 不算 files/bytes
  ['video', 'a1', 'b2', hex40('5') + '.jpg.meta', 10],
  ['jpg', 'a1', 'b2', hex40('1') + '.webp.meta', 10],
  ['play', 'a1', '', hex40('6') + '.mp4', 7000000],         // 转封装产物
  ['play', 'a1', '', hex40('7') + '.mp4.999.888.tmp', 999], // 半成品: 不算
];
for (const [bucket, s1, s2, name, size] of CACHE_SEED) {
  const dir = path.join(tmp, 'cache', '.thumbcache', bucket, s1, s2);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), Buffer.alloc(size, 7));
}
// 外挂字幕缓存也长在同一棵树下, 但**不该**被计进缩略图/视频/play 任何一项
fs.mkdirSync(path.join(tmp, 'cache', '.thumbcache', 'subs'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'cache', '.thumbcache', 'subs', 'x.ext-1234abcd.vtt'), Buffer.alloc(500, 1));
/* 字幕缓存(2026-10-27): 种子在 subs/ 里放了一个 500 字节的 .vtt(没有配对 .json).
   口径是"个数只数 .vtt, 字节含配对 .json", 所以期望 1 个 / 500 字节.
   ⚠ files/bytes 这两项**仍然不含**字幕 -- 那是老口径, 设置页的合计由前端自己相加,
     所以这里两个都不能动(动了托盘上的数字就对不上了). */
const WANT = { files: 5, bytes: 15000, imgFiles: 3, imgBytes: 6000, vidFiles: 2, vidBytes: 9000,
  playFiles: 1, playBytes: 7000000, subFiles: 1, subBytes: 500 };

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fail++; console.log('  ✗ ' + label + (extra ? '  → ' + extra : '')); }
};

function get(pathname, headers = {}) {
  if (!headers['Sec-Fetch-Site'] && !headers['sec-fetch-site']) headers['Sec-Fetch-Site'] = 'same-origin';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, headers }, (res) => {
      let len = 0;
      res.on('data', (c) => { len += c.length; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, bytes: len }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** 本机页面的写请求. ⚠ 必须带 Sec-Fetch-Site: same-origin --
 *  requireAdmin 认的是"这是本机页面发来的"(见 server.js 的 isLocalPageRequest),
 *  少了这个头会直接被 403, 看起来像接口坏了. */
function postJson(pathname, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: pathname, method: 'POST',
      headers: {
        Host: '127.0.0.1:' + PORT, 'Sec-Fetch-Site': 'same-origin',
        'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data),
      },
    }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(s); } catch { /* 非 JSON 时看 raw */ }
        resolve({ status: res.statusCode, j, raw: s });
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  env: {
    ...process.env,
    PORT: String(PORT),
    // 数据目录/缓存根都指到临时目录:不碰用户真实的 folders.json 与缩略图缓存
    LANSHELF_DATA: path.join(tmp, 'data'),
    LANSHELF_CACHE: path.join(tmp, 'cache'),
    // 2026-12-16 (T-20261216-02): 日志目录与本机令牌目录也指到临时目录, 避免向真实 logs/ 写审计行或读真实令牌.
    LANSHELF_LOG_DIR: path.join(tmp, 'logs'),
    LOCALAPPDATA: path.join(tmp, 'localappdata'),
    BROWSE_ROOT: tmp,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOut = '';
child.stdout.on('data', (d) => { serverOut += d; });
child.stderr.on('data', (d) => { serverOut += d; });

const stop = () => { try { child.kill(); } catch {} };

try {
  // 等服务起来(最多 15s)
  let up = false;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    try { await get('/index.html'); up = true; break; } catch {}
  }
  if (!up) throw new Error('服务没起来(15s). 输出:\n' + serverOut);

  console.log('第 1 次请求 /index.html');
  const r1 = await get('/index.html');
  ok(r1.status === 200, 'HTTP 200', '实测 ' + r1.status);
  ok(r1.headers['cache-control'] === 'no-cache', 'Cache-Control: no-cache', '实测 ' + JSON.stringify(r1.headers['cache-control']));
  ok(!!r1.headers.etag, '带 ETag', '实测 ' + JSON.stringify(r1.headers.etag));
  ok(r1.bytes > 100000, '正文完整(>100KB)', '实测 ' + r1.bytes);

  console.log('第 2 次请求: 带上 If-None-Match = ' + r1.headers.etag);
  const r2 = await get('/index.html', { 'If-None-Match': r1.headers.etag });
  ok(r2.status === 304, 'HTTP 304(没有重传正文)', '实测 ' + r2.status);
  ok(r2.bytes === 0, '304 正文 0 字节', '实测 ' + r2.bytes);
  ok(r2.headers['cache-control'] === 'no-cache', '304 也是 no-cache', '实测 ' + JSON.stringify(r2.headers['cache-control']));
  ok(r2.headers.etag === r1.headers.etag, '304 的 ETag 与 200 相同');

  console.log('第 3 次请求: 带一个过期的 If-None-Match');
  const r3 = await get('/index.html', { 'If-None-Match': '"0-0"' });
  ok(r3.status === 200, 'ETag 不匹配时回 200(会拿到新内容)', '实测 ' + r3.status);

  console.log('顺带看一眼非 HTML 静态文件');
  const r4 = await get('/index.html?x=1');   // 换 query, 避免复用连接缓存
  ok(r4.headers['cache-control'] === 'no-cache', 'index.html?x=1 同样 no-cache');

  /* ---------- /settings 的 ETag 必须含 app.css 指纹(2026-12-10 修) ----------
     背景(踩过的坑): T7 把样式表从 index.html 抽到 public/app.css, serveSettings 改成
     读 app.css 内联进 <style>. 但 ETag 还是只由 index.html 的 size+mtime 算出来 --
     于是**只改 app.css 时设置页永远不刷新**: index.html 没动 -> ETag 不变 ->
     浏览器带 If-None-Match 来 -> 304 -> 继续用含旧内联 CSS 的整页缓存.
     症状极具误导性: 源码里 CSS 已经改干净了, /app.css 单独访问也是新的,
     但设置页布局纹丝不动, 看起来像"CSS 没删干净".
     2026-12-10 的"共享文件夹两侧留白"就是这么被误报的(用户截图里 9 列 = 旧封顶 1600
     的布局, 而源码早已铺满 13 列). 所以这条断言钉的是"CSS 变了, 设置页 ETag 必须变". */
  console.log('/settings 的 ETag 必须跟随 app.css');
  const st1 = await get('/settings');
  ok(st1.status === 200, '/settings HTTP 200', '实测 ' + st1.status);
  ok(!!st1.headers.etag, '/settings 带 ETag', '实测 ' + JSON.stringify(st1.headers.etag));
  const st2 = await get('/settings', { 'If-None-Match': st1.headers.etag });
  ok(st2.status === 304, '/settings 协商命中回 304', '实测 ' + st2.status);
  /* 只动 app.css 的 mtime(内容一字不改), ETag 必须跟着变 -- 这是"含 css 指纹"的判据.
     ⚠ 用 mtime 而不是改内容: 改内容会污染工作区, 而 ETag 的输入本来就含 mtime. */
  const cssAbs = path.join(ROOT, 'public', 'app.css');
  const cssBefore = fs.statSync(cssAbs);
  fs.utimesSync(cssAbs, cssBefore.atime, new Date(cssBefore.mtimeMs + 2000));
  const st3 = await get('/settings');
  ok(st3.headers.etag !== st1.headers.etag,
    '只改 app.css 时 /settings 的 ETag 跟着变(否则浏览器永远吃旧内联 CSS)',
    st1.headers.etag + ' -> ' + st3.headers.etag);
  const st4 = await get('/settings', { 'If-None-Match': st1.headers.etag });
  ok(st4.status === 200, '拿旧 ETag 来必须回 200(强制重新下发), 不许 304', '实测 ' + st4.status);
  /* 还原 mtime, 别把工作区的时间戳留在改过的状态 */
  fs.utimesSync(cssAbs, cssBefore.atime, cssBefore.mtime);

  console.log('缓存数字口径(/api/thumbcache)');
  const jget = (p) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p, headers: { Host: '127.0.0.1:' + PORT, 'Sec-Fetch-Site': 'same-origin' } }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(new Error('不是 JSON: ' + s.slice(0, 120))); } });
    }).on('error', reject);
  });
  const c1 = await jget('/api/thumbcache');
  for (const k of Object.keys(WANT)) {
    ok(c1[k] === WANT[k], `${k} = ${WANT[k]}`, '实测 ' + c1[k]);
  }
  const c2 = await jget('/api/thumbcache');
  ok(Object.keys(WANT).every((k) => c1[k] === c2[k]), '连着两次调用数字完全一致(旧实现会乱变)');

  /* 新装默认值 (Q3 四细分之后, 2026-12-14 改).
     形状变了: auto 从布尔变成四类各一份 { on, unit, value }, keepUnit / keepValue / scope 三个
     顶层字段消失 (服务端还留着只读派生, 但那不进这个接口的返回体).
     默认值定案:
       四类全关 -- 默认值不替用户做删除决定 (用户 2026-12-14 裁定)
       单位 month / 保留期 1 -- 与 DEFAULT_KEEP_VALUE 一致
     ⚠ 四类全关这条**不是**Q3 文档 §2.4 那张表的结论 (那张表主张只开视频缓存).
       用户否决了那条推理, 理由是同一条尺子: 不替用户做决定. 见 server.js 的
       DEFAULT_AUTO_ON 注释. 这条断言就是那个裁定的钉子, 改它之前先看那段注释. */
  const DEFAULTS = { prevDir: '', nextCleanAt: 0 };
  for (const k of Object.keys(DEFAULTS)) {
    ok(c1[k] === DEFAULTS[k], `默认 ${k} = ${JSON.stringify(DEFAULTS[k])}`, '实测 ' + JSON.stringify(c1[k]));
  }
  const AUTO_KEYS = ['thumb', 'cover', 'sub', 'play'];
  ok(!!c1.auto && typeof c1.auto === 'object' && !Array.isArray(c1.auto),
    '默认 auto 是对象(四类各一份)', JSON.stringify(c1.auto));
  for (const k of AUTO_KEYS) {
    const it = (c1.auto || {})[k] || {};
    ok(it.on === false, `默认 auto.${k}.on = false (四类全关)`, JSON.stringify(it));
    ok(it.unit === 'month', `默认 auto.${k}.unit = "month"`, JSON.stringify(it));
    ok(it.value === 1, `默认 auto.${k}.value = 1`, JSON.stringify(it));
  }
  /* 旧字段消失: 这三个键是四细分之前的形状, 留着就是两个真相 */
  ok(c1.keepUnit === undefined && c1.keepValue === undefined && c1.scope === undefined,
    '旧形状三字段已从接口消失(keepUnit / keepValue / scope)',
    JSON.stringify({ keepUnit: c1.keepUnit, keepValue: c1.keepValue, scope: c1.scope }));
  ok(!!c1.defaultDir && c1.effectiveDir === c1.defaultDir, '新装生效目录就是默认目录', c1.effectiveDir);

  /* 旧位置记账(2026-10-27 加; 2026-10-28 v2: prevForget 已删, [知道了]移除,
     面板出口只剩搬运/删除): setDir 只改配置不搬文件, 旧目录里的缓存会原地留下.
     这条流程是"用户以为搬到 D 盘了, 其实 C 盘还压着"那个问题的全部后端契约:
     记账 -> 能报出占用(合计 + 四桶) -> 可以真删(只删白名单文件). */
  console.log('旧位置记账(setDir / prevClear)');
  const target = path.join(tmp, 'cache2');
  fs.mkdirSync(target, { recursive: true });
  const before = c1.effectiveDir;
  const seedFiles = 3 + 2 + 1 + 1;                       // img + vid + sub + play
  const seedBytes = 6000 + 9000 + 500 + 7000000;

  const s1 = await postJson('/api/thumbcache', { action: 'setDir', dir: target });
  ok(s1.status === 200, 'setDir 到新目录: 200', '实测 ' + s1.status + ' ' + (s1.raw || '').slice(0, 80));
  const c3 = await jget('/api/thumbcache');
  ok(c3.effectiveDir === target, '生效目录已切过去', c3.effectiveDir);
  ok(c3.prevDir === before, '旧位置记下了改之前的目录', c3.prevDir);
  ok(c3.prevFiles === seedFiles, '旧位置个数 = ' + seedFiles, '实测 ' + c3.prevFiles);
  ok(c3.prevBytes === seedBytes, '旧位置字节 = ' + seedBytes, '实测 ' + c3.prevBytes);
  /* prevBuckets(2026-10-28, 样板 v2b): 面板 2x2 四格的数据源, 必须与合计同一本账.
     key 用前端 NAME 表的键(cover 而不是 vid). 顺序固定 img/cover/sub/play(与占用卡同序). */
  ok(Array.isArray(c3.prevBuckets) && c3.prevBuckets.length === 4
    && c3.prevBuckets[0].key === 'img' && c3.prevBuckets[0].files === 3 && c3.prevBuckets[0].bytes === 6000
    && c3.prevBuckets[1].key === 'cover' && c3.prevBuckets[1].files === 2 && c3.prevBuckets[1].bytes === 9000
    && c3.prevBuckets[2].key === 'sub' && c3.prevBuckets[2].files === 1 && c3.prevBuckets[2].bytes === 500
    && c3.prevBuckets[3].key === 'play' && c3.prevBuckets[3].files === 1 && c3.prevBuckets[3].bytes === 7000000,
    'prevBuckets 四桶逐桶对上(与合计同一本账)', JSON.stringify(c3.prevBuckets));
  ok(c3.files === 0, '新目录是空的(files 不会串到旧目录)', '实测 ' + c3.files);

  /* prevForget 已删(2026-10-28, 用户定案[知道了]移除): action 落进"未知 action"兜底. */
  const s2 = await postJson('/api/thumbcache', { action: 'prevForget' });
  ok(s2.status === 400, 'prevForget 已删: 未知 action 被拒(400)', '实测 ' + s2.status);
  ok(fs.existsSync(path.join(tmp, 'cache', '.thumbcache', 'play', 'a1', hex40('6') + '.mp4')),
    '盘上的文件当然还在(动作都不存在了)');
  const c4 = await jget('/api/thumbcache');
  ok(c4.prevDir === before, '登记不受影响', c4.prevDir);

  /* 回默认 -> 再离开: 这一趟旧位置又指向默认目录(它还有 7 个文件), 这回真删. */
  await postJson('/api/thumbcache', { action: 'setDir', dir: '' });
  await postJson('/api/thumbcache', { action: 'setDir', dir: target });
  const c5 = await jget('/api/thumbcache');
  ok(c5.prevDir === before && c5.prevFiles === seedFiles, '再离开一次又记上旧位置', c5.prevDir + '/' + c5.prevFiles);
  /* P0-4 启动全量清理会删掉启动前写入的半成品 .tmp: 这里先确认种子 .tmp 已被清理, 证明该行为在生效. */
  ok(!fs.existsSync(path.join(tmp, 'cache', '.thumbcache', 'play', 'a1', hex40('7') + '.mp4.999.888.tmp')),
    '启动阶段遗留的半成品 .tmp 已被 P0-4 启动清理删除');
  /* freed 的口径比 prevBytes **大**: 它把配对 .meta(10x3) 和 play 的半成品 .tmp 也算进去了 --
     那些字节确实从盘上消失了, 只是不算"可用缓存", 所以不进 prevBytes/prevFiles.
     照 prevBytes 比会多出 .meta 与 .tmp, 看着像 bug, 其实是两个字段各说各的.
     2026-12-16 (T-20261216-02): 种子里的 .tmp 若在服务启动前写入, 会被 P0-4 的启动全量清理删掉,
     到 prevClear 时已不在盘上; 所以这里在 prevClear 前重新写入一个 play 半成品, 验证 prevClear 的
     白名单会把它计入 freed 而不计入 prevFiles/prevBytes. */
  const lateTmp = path.join(tmp, 'cache', '.thumbcache', 'play', 'a1', hex40('8') + '.mp4.777.666.tmp');
  fs.writeFileSync(lateTmp, Buffer.alloc(999, 7));
  /* 注意: 服务端 prevStatCached 有 30 秒记忆, c5 的 GET 已把 prevFiles/prevBytes 记住, 直接再 GET 会拿到旧值,
     测不到 lateTmp 是否被错误计入. 这里做一次可观测判别证明 c5b 是现算而非记忆值:
     先临时删掉 7,000,000 字节的种子 play mp4, setDir 往返使记忆失效, GET 应现算出 6 个 / 15500 字节;
     再恢复该文件, 再次 setDir 往返失效后 GET 应回到 7 个 / 7015500 字节 (lateTmp 仍未计入). */
  const seedPlay = path.join(tmp, 'cache', '.thumbcache', 'play', 'a1', hex40('6') + '.mp4');
  const seedPlayBytes = fs.readFileSync(seedPlay);
  fs.rmSync(seedPlay);
  await postJson('/api/thumbcache', { action: 'setDir', dir: '' });
  await postJson('/api/thumbcache', { action: 'setDir', dir: target });
  const c5probe = await jget('/api/thumbcache');
  ok(c5probe.prevDir === before && c5probe.prevFiles === seedFiles - 1 && c5probe.prevBytes === seedBytes - 7000000,
    '判别: 删去大 play 文件并失效记忆后 prevFiles/prevBytes 现算变小 (非记忆值)', c5probe.prevDir + ' ' + c5probe.prevFiles + '/' + c5probe.prevBytes);
  fs.writeFileSync(seedPlay, seedPlayBytes);
  await postJson('/api/thumbcache', { action: 'setDir', dir: '' });
  await postJson('/api/thumbcache', { action: 'setDir', dir: target });
  const c5b = await jget('/api/thumbcache');
  ok(c5b.prevDir === before && c5b.prevFiles === seedFiles && c5b.prevBytes === seedBytes,
    'prevClear 前的半成品 .tmp 不计入 prevFiles/prevBytes (记忆失效后现算)', c5b.prevDir + ' ' + c5b.prevFiles + '/' + c5b.prevBytes);
  const s3 = await postJson('/api/thumbcache', { action: 'prevClear' });
  ok(s3.status === 200 && s3.j && s3.j.removed === seedFiles, 'prevClear 删掉 ' + seedFiles + ' 个', s3.raw.slice(0, 100));
  const freedAll = seedBytes + 30 + 999;
  ok(s3.j && s3.j.freed === freedAll, 'prevClear 报出腾出的字节(含 .meta 与 .tmp)', s3.j && s3.j.freed);
  ok(!fs.existsSync(lateTmp), 'prevClear 把 prevClear 前写入的半成品 .tmp 一并删掉');
  ok(s3.j && s3.j.prevDir === '', 'prevClear 之后登记也清了', s3.j && s3.j.prevDir);
  ok(!fs.existsSync(path.join(tmp, 'cache', '.thumbcache', 'play', 'a1', hex40('6') + '.mp4')),
    '旧位置的文件真的没了');
  const c6 = await jget('/api/thumbcache');
  ok(c6.prevDir === '' && c6.prevFiles === 0, '清完不再提示旧位置', c6.prevDir + '/' + c6.prevFiles);

  /* 不给路径也能拒绝: prevClear 不接受任何路径参数, 没有登记时是空转(不是报错). */
  const s4 = await postJson('/api/thumbcache', { action: 'prevClear' });
  ok(s4.status === 200 && s4.j && s4.j.removed === 0, '没有登记时 prevClear 空转', s4.raw.slice(0, 80));
  /* 空间前检(2026-10-27 加): 快照带 freeBytes 给搬运确认框报"目标盘当前可用";
     statfs 取不到时是 null(前端整行不画), 有值必须是正数.
     真要造"盘比要搬的还小"得灌 GB 级数据, 不现实, 空间不足那条 400 由代码评审守. */
  ok(c1.freeBytes === null || (typeof c1.freeBytes === 'number' && c1.freeBytes > 0),
    '快照带 freeBytes(statfs 取不到时是 null)', String(c1.freeBytes));
  const s5 = await postJson('/api/thumbcache', { action: 'prevMove' });
  ok(s5.status === 400, '没有登记时 prevMove 拒绝(400)', '实测 ' + s5.status);
  /* scope 拆分(2026-10-27 加): 这是这次改版**唯一真正的风险点** -- 四个 [清除] 各清各的
     桶, 任何一个分支写错都会连带删掉别人的缓存, 而界面上看不出任何异常(数字变小了而已).
     clearCache 的 scope 白名单认不出时会**静默退化成 all**(整盘清空), 所以这四条必须钉住.
     上面那轮 prevClear 已经把种子清掉了, 这里回默认目录重新种一套干净的. */
  console.log('scope 拆分(cover / play / sub / image 互不越界)');
  await postJson('/api/thumbcache', { action: 'setDir', dir: '' });
  const R = path.join(tmp, 'cache', '.thumbcache');
  const S2 = {
    /* ⚠ 分片目录名必须是两位十六进制: eachCacheFile 按 <桶>/<两位十六进制>/ 下钻,
       写成 zz/yy 这种"看着像分片"的名字会被整棵跳过, 表现为 clear image 报 removed 0
       (实测踩过一次). */
    img1: path.join(R, 'jpg', 'aa', 'bb', hex40('a') + '.webp'),
    img2: path.join(R, 'jpg', 'aa', 'bb', hex40('b') + '.webp'),
    cov: path.join(R, 'video', 'cc', 'dd', hex40('c') + '.jpg'),
    play: path.join(R, 'play', 'ee', hex40('d') + '.mp4'),
    vtt: path.join(R, 'subs', 'foo.ext-1.vtt'),
    json: path.join(R, 'subs', 'foo.ext-1.json'),
  };
  for (const [p2, size] of [[S2.img1, 1000], [S2.img2, 1000], [S2.cov, 2000],
    [S2.play, 3000], [S2.vtt, 700], [S2.json, 100]]) {
    fs.mkdirSync(path.dirname(p2), { recursive: true });
    fs.writeFileSync(p2, Buffer.alloc(size, 5));
  }
  const live = (p2) => fs.existsSync(p2);
  const clr = (scope) => postJson('/api/thumbcache', { action: 'clear', scope });

  const k1 = await clr('cover');
  ok(k1.status === 200 && k1.j && k1.j.removed === 1, 'clear cover 只删视频封面桶(1 个)',
    k1.raw.slice(0, 100));
  ok(live(S2.img1) && live(S2.img2), 'clear cover 没动图片封面');
  ok(live(S2.play), 'clear cover 没动视频缓存');
  ok(live(S2.vtt) && live(S2.json), 'clear cover 没动字幕缓存');
  ok(!live(S2.cov), '视频封面确实没了');

  const k2 = await clr('play');
  ok(k2.status === 200 && k2.j && k2.j.removed === 1, 'clear play 只删视频缓存(1 个)',
    k2.raw.slice(0, 100));
  ok(live(S2.img1) && live(S2.img2), 'clear play 没动图片封面');
  ok(live(S2.vtt), 'clear play 没动字幕缓存');
  ok(!live(S2.play), '视频缓存确实没了');

  /* 字幕的配对 .json 不是 .meta: 走 wipe 会被多算一个, "清掉 96 个"就报成 192.
     所以这一条同时钉两件事 -- 文件都删掉, 但 removed 只数 .vtt. */
  const k3 = await clr('sub');
  ok(k3.status === 200 && k3.j && k3.j.removed === 1, 'clear sub 只把 .vtt 计数(配对 .json 不算)',
    k3.raw.slice(0, 100));
  ok(!live(S2.vtt) && !live(S2.json), '字幕的 .vtt 与配对 .json 都删掉了');
  ok(live(S2.img1) && live(S2.img2), 'clear sub 没动图片封面');
  const c7 = await jget('/api/thumbcache');
  ok(c7.subFiles === 0 && c7.subBytes === 0, '清完字幕, 报表里的字幕口径归零',
    c7.subFiles + '/' + c7.subBytes);

  const k4 = await clr('image');
  ok(k4.status === 200 && k4.j && k4.j.removed === 2, 'clear image 删掉两张图片封面',
    k4.raw.slice(0, 100));
  ok(!live(S2.img1) && !live(S2.img2), '图片封面确实没了');

  /* 认不出的 scope 现在直接 400(2026-10-27 之前是**静默落到 all**, 那才是真正的坑:
     任何一个新 scope 忘了进 CLEAR_SCOPES, 表现就是"点一下清 X, 整个缓存没了").
     这里钉的是"返回体里的 scope 与请求一致", 便于排查"清错了桶". */
  ok(k1.j && k1.j.scope === 'cover' && k2.j.scope === 'play' && k3.j.scope === 'sub'
    && k4.j.scope === 'image', '返回体里带回实际执行的 scope(便于排查"清错了桶")',
    [k1.j && k1.j.scope, k2.j && k2.j.scope, k3.j && k3.j.scope, k4.j && k4.j.scope].join('/'));

  /* clear 的 dir: 只认程序自己算得出的目录(2026-10-27 收口).
     以前无条件接受任意路径, 实测能删掉缓存目录之外, 名字刚好是 40 位十六进制的文件
     (白名单只挡文件名, 不挡目录). 前端从来不发 dir. */
  const outside = path.join(tmp, 'outside');
  fs.mkdirSync(outside, { recursive: true });
  const stray = path.join(outside, hex40('e') + '.jpg');
  fs.writeFileSync(stray, Buffer.alloc(800, 2));
  const badDir = await postJson('/api/thumbcache',
    { action: 'clear', scope: 'image', dir: outside });
  ok(badDir.status === 400, 'clear 传任意 dir -> 400', badDir.status);
  ok(live(stray), '被拒之后那个文件一个字节都没动');

  /* 天档上界 = 120 * 30 = 3600(2026-10-27): 原来写 3650, 切到月是 ceil(3650/30) = 122,
     被夹回 120, 再切回天只剩 3600 -- 切一下单位悄悄少 50 天, 而且换不回来.
     Q3 四细分之后请求形状变了: 单位与数值挂在某一类下面, 不再有顶层 keepUnit / keepValue. */
  const kd = await postJson('/api/thumbcache',
    { action: 'auto', auto: { thumb: { on: true, unit: 'day', value: 3650 } } });
  ok(kd.j && kd.j.auto && kd.j.auto.thumb.value === 3600,
    'day 3650 被夹到 3600(与 120 月严格等价)',
    kd.j && kd.j.auto && JSON.stringify(kd.j.auto.thumb));

  /* prevMove 端到端(2026-10-28): 造一个有货的旧位置 -> 搬 -> 桶结构原样落到新位置,
     同名同大跳过并删源, 源删不掉 -> partial 且登记保留. 搬运范围与 prevClear 同口径
     (.meta 跟着搬, tmp 直接删), 这条流程就是面板四颗按钮的后端契约.
     此时 prevDir 记着 cache2(229 行回默认时记下的, 里面是空的), 先给它种货. */
  console.log('prevMove(上一个缓存位置搬运)');
  const s6 = await postJson('/api/thumbcache', { action: 'prevMove' });
  ok(s6.status === 400, '没有登记时 prevMove 拒绝(400)', '实测 ' + s6.status);
  /* setDir 只在"离开的目录真有缓存"时才记账(dirHasCache), 所以先把货种进 cache2,
     再走一遍 换过去 -> 回默认 的记账舞步. */
  const PV = {
    img:  path.join(target, 'jpg', 'aa', 'bb', hex40('e') + '.webp'),
    cov:  path.join(target, 'video', 'cc', 'dd', hex40('f') + '.jpg'),
    play: path.join(target, 'play', 'ee', hex40('8') + '.mp4'),
    vtt:  path.join(target, 'subs', 'bar.ext-2.vtt'),
    json: path.join(target, 'subs', 'bar.ext-2.json'),
    meta: path.join(target, 'jpg', 'aa', 'bb', hex40('e') + '.webp.meta'),
    tmp:  path.join(target, 'play', 'ee', hex40('9') + '.mp4.1.2.tmp'),
  };
  for (const [p2, size] of [[PV.img, 1111], [PV.cov, 2222], [PV.play, 7654321],
    [PV.vtt, 700], [PV.json, 100], [PV.meta, 10], [PV.tmp, 888]]) {
    fs.mkdirSync(path.dirname(p2), { recursive: true });
    fs.writeFileSync(p2, Buffer.alloc(size, 6));
  }
  /* 同名同大的那份提前放进目标目录: 搬运时应跳过并删源, 不重复占空间. */
  const dupDst = path.join(tmp, 'cache', '.thumbcache', 'jpg', 'aa', 'bb', hex40('e') + '.webp');
  fs.mkdirSync(path.dirname(dupDst), { recursive: true });
  fs.writeFileSync(dupDst, Buffer.alloc(1111, 6));
  await postJson('/api/thumbcache', { action: 'setDir', dir: target });  // 离开默认(空的, 不记账)
  await postJson('/api/thumbcache', { action: 'setDir', dir: '' });      // 离开 cache2(有货, 记账)
  const c8 = await jget('/api/thumbcache');
  /* prevFiles = img + vid + play + sub(只数 .vtt) = 4; subBytes 含配对 .json, 所以字节多 100. */
  ok(c8.prevDir === target && c8.prevFiles === 4 && c8.prevBytes === 7658454,
    '旧位置个数/字节按白名单现算(.meta 与 .tmp 不进)', c8.prevDir + ' ' + c8.prevFiles + '/' + c8.prevBytes);
  /* ⚠ partial(源删不掉)在这套 e2e 里**造不出来**: 实测 openSync 锁不住(libuv 打开时
     共享 DELETE 位, rm 照删), 只读属性也被清掉(libuv 的 unlink 会摘 FILE_ATTRIBUTE_READONLY
     后重试). 所以这里只钉 done 路径; partial 的服务端收尾(登记保留/重数)与前端三态
     由 setcheck 注 SP.thumb.prevMove 的 mock 覆盖. */
  const s7 = await postJson('/api/thumbcache', { action: 'prevMove' });
  ok(s7.status === 200 && s7.j && s7.j.job, 'prevMove 接受: 路由先回 {job}', s7.raw.slice(0, 80));
  let pvJob = null;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const c9 = await jget('/api/thumbcache');
    if (c9.prevMove && c9.prevMove.state !== 'running') { pvJob = c9.prevMove; break; }
  }
  ok(!!pvJob && pvJob.state === 'done', '搬运干净结束(done)', pvJob && pvJob.state);
  ok(pvJob && pvJob.moved === 5 && pvJob.same === 1 && pvJob.kept === 0 && pvJob.undeleted === 0
    && pvJob.removedTmp === 1 && pvJob.total === 7,
    '计数: 搬 5 / 跳过 1(同名同大) / 删 tmp 1 / 共 7', JSON.stringify(pvJob));
  ok(live(dupDst) && !fs.existsSync(PV.img), '同名同大: 目标保留, 源删掉(不重复占空间)');
  ok(fs.existsSync(path.join(tmp, 'cache', '.thumbcache', 'play', 'ee', hex40('8') + '.mp4'))
    && fs.existsSync(path.join(tmp, 'cache', '.thumbcache', 'video', 'cc', 'dd', hex40('f') + '.jpg'))
    && fs.existsSync(path.join(tmp, 'cache', '.thumbcache', 'subs', 'bar.ext-2.vtt'))
    && fs.existsSync(path.join(tmp, 'cache', '.thumbcache', 'jpg', 'aa', 'bb', hex40('e') + '.webp.meta')),
    '桶结构原样落到新位置(play/video/subs 分片与 .meta 都跟过来)');
  ok(!fs.existsSync(PV.play) && !fs.existsSync(PV.cov) && !fs.existsSync(PV.vtt),
    '搬成功的源文件删掉了');
  ok(!fs.existsSync(PV.tmp), '半成品 tmp 直接删(不搬)');
  const c10 = await jget('/api/thumbcache');
  ok(c10.prevDir === '' && c10.prevFiles === 0 && c10.prevMove && c10.prevMove.state === 'done',
    'done 之后登记清空(旧位置彻底空了)', c10.prevDir + ' ' + c10.prevFiles);

  /* Q-08: 空登记不再由 GET 自动清 (GET/HEAD 是纯读). 读快照只报告 prevEmpty=true,
     管理员显式 POST prevClear 才清登记并落盘. 用一条从没被统计过的目录当旧位置,
     免得撞上 prevStatCached 那 30 秒记忆. */
  console.log('空登记: GET 纯读报告, POST prevClear 显式清理');
  const seedRoot = path.join(tmp, 'cache4');
  /* ⚠ 分片目录必须是两位十六进制(CACHE_SHARD_RE): 写成 zz 之类不会被遍历到,
     于是 dirHasCache 判 false, 这一趟连登记都立不起来(实测踩过). */
  const seedOne = path.join(seedRoot, 'jpg', 'aa', hex40('a') + '.webp');
  fs.mkdirSync(path.dirname(seedOne), { recursive: true });
  fs.writeFileSync(seedOne, Buffer.alloc(4321, 7));
  await postJson('/api/thumbcache', { action: 'setDir', dir: seedRoot });
  await postJson('/api/thumbcache', { action: 'setDir', dir: path.join(tmp, 'cache5') });
  const cfgOnDisk = JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'thumbs.json'), 'utf8'));
  ok(cfgOnDisk.prevDir === seedRoot, '登记先立起来(磁盘上的 prevDir)', String(cfgOnDisk.prevDir));
  fs.rmSync(seedOne);                       // 绕过服务端清空(手工删 / 系统清理 / 清理工具)
  const c11 = await jget('/api/thumbcache');
  ok(c11.prevDir === seedRoot && c11.prevFiles === 0 && c11.prevEmpty === true,
    'GET 纯读: 报告旧位置为空(prevEmpty), 不清登记', c11.prevDir + ' ' + c11.prevFiles + ' empty=' + c11.prevEmpty);
  const cfgAfterGet = JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'thumbs.json'), 'utf8'));
  ok(cfgAfterGet.prevDir === seedRoot, 'GET 后磁盘上的 prevDir 原样保留', String(cfgAfterGet.prevDir));
  const pcEmpty = await postJson('/api/thumbcache', { action: 'prevClear' });
  ok(pcEmpty.status === 200 && pcEmpty.j && pcEmpty.j.prevDir === '',
    'POST prevClear 显式清理空登记', pcEmpty.raw.slice(0, 120));
  const cfgAfter = JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'thumbs.json'), 'utf8'));
  ok(cfgAfter.prevDir === '', '显式清理后 prevDir 落盘为空', String(cfgAfter.prevDir));

} catch (e) {
  fail++;
  console.log('  ✗ 异常: ' + e.message);
} finally {
  stop();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log('\ncachecheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
