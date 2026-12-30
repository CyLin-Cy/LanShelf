'use strict';

const crypto = require('node:crypto');

/* ETag 校验稳定列表内容, 不包含响应末尾附加的易变任务快照. 使用新前缀 list2,
   旧版按目录 mtime 派生的 list-* 校验器不再命中, 部署后浏览器缓存会自动失效. */
const LIST_ETAG_VOLATILE_KEYS = new Set(['jobs', 'queue', 'active', 'max']);
function listEtagForBody(body) {
  const stable = {};
  if (body && typeof body === 'object') {
    for (const k of Object.keys(body)) {
      if (!LIST_ETAG_VOLATILE_KEYS.has(k)) stable[k] = body[k];
    }
  }
  const hash = crypto.createHash('sha256').update(JSON.stringify(stable), 'utf8').digest('hex').slice(0, 32);
  return `W/"list2-${hash}"`;
}

/* 文件级进行中角标只读可见, 但按当前内容用户可见的根/覆盖权限过滤; 不向无权用户泄露任务文件名. */
function visiblePlayJobs(c, user) {
  const snap = c.playJobsSnapshot();
  if (typeof c.canAccess !== 'function' || !snap || !Array.isArray(snap.jobs)) return snap;
  return Object.assign({}, snap, { jobs: snap.jobs.filter((j) => j && c.canAccess(j.rel, user)) });
}

/* D-01: 请求逻辑 rel 归一. 斜杠统一, 去首尾与空段, 根名按当前配置规范化,
   根内别名子路径保持请求原样. 无 getRoots 的 mock 保持请求中的根名. */
function logicalListRel(rel, getRoots) {
  const segs = String(rel == null ? '' : rel).replace(/\\/g, '/').split('/').filter((s) => s !== '');
  if (!segs.length) return '';
  if (typeof getRoots === 'function') {
    try {
      const roots = getRoots();
      if (Array.isArray(roots)) {
        const head = segs[0].toLowerCase();
        const hit = roots.find((r) => r && typeof r.name === 'string' && r.name.toLowerCase() === head);
        if (hit) segs[0] = hit.name;
      }
    } catch (_) { /* 保持请求中的根名 */ }
  }
  return segs.join('/');
}

/* T-20261218-12 (Q-06): /api/list (main directory listing with caching and recursive media browse).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - rel=dir||'', kind = image/video ? requested kind : '', recursive=recursive==='1', mediaKind = kind || null;
     - virtual root (rel stripped of backslashes/leading slashes === ''):
       recursive -> iterate rootsFor(user), stop when all.length >= RECURSIVE_LIMIT, try
       listRecursive(r.path, mediaKind, undefined, user, r.name) (errors skip), sortEntries(all),
       200 {dir:'', absPath:null, parent:null, virtual:true, recursive:true, kind,
       truncated: all.length >= RECURSIVE_LIMIT, entries: all.slice(0, RECURSIVE_LIMIT), ...playJobsSnapshot()};
       otherwise 200 {dir:'', absPath:null, parent:null, virtual:true, recursive:false, kind:'',
       truncated:false, entries: await listRoots(rootsFor(user), user===null), ...playJobsSnapshot()};
     - resolvePath fail -> 404 这个文件夹不在列表里,或路径越界; stat fail -> 404 文件夹不存在;
       !isDirectory -> 400 不是文件夹;
     - dirMtimeMs = Math.round(st.mtimeMs);
       ckey = listCacheKey(abs, recursive, mediaKind) + (user===null?'|L':'|R:'+user) + '|c' + getRootsStamp()
       + '|hs' + (getBrowseOpts().hideSystem ? '1' : '0');
       markPhase(res,'dirstat'); cachedBody = listCacheGet(ckey, dirMtimeMs);
       hit -> markPhase(res,'cache-hit') + 200 {...cachedBody.body, ...playJobsSnapshot()}
       with {etag: cachedBody.etag, req, cache:'private, no-cache'};
     - miss: logicalRel = logicalListRel(rel, ctx.getRoots) (斜杠归一, 去首尾斜杠, 根名按配置规范化, 保留根内别名子路径);
       mark = (name)=>markPhase(res,name); entries = recursive ? await listRecursive(abs, mediaKind, mark, user, logicalRel)
        : await listSingle(abs, mark, user, logicalRel); if (!recursive) await idxNoteDir(abs, entries);
       parentRel = logicalRel.includes('/') ? logicalRel.slice(0, logicalRel.lastIndexOf('/')) : '';
       limit = recursive ? RECURSIVE_LIMIT : LIST_LIMIT;
       shown = entries.length > limit ? entries.slice(0, limit) : entries;
       body = {dir: logicalRel, absPath: user===null ? abs : undefined, parent: parentRel,
       recursive, kind, total: entries.length, limit, truncated: recursive ? entries.length >= limit :
       entries.length > limit, entries: shown}; etag = listCachePut(ckey, dirMtimeMs, body);
       200 {...body, ...playJobsSnapshot()} with {etag, req, cache:'private, no-cache'}.
       etag is SHA-256 over stable list content excluding jobs/queue/active/max; it is created on
       miss and reused from the cache record on hit. Skipped cache writes still return the etag.
     - rootsStamp is read through the injected getRootsStamp() getter (a module-level let that
       changes when roots are refreshed). */

const route = {
  path: '/api/list',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'directory listing: virtual root/recursive media, path/stat checks, cache key+etag, jobs appended outside cache body',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const user = c.user;
    const rel = u.searchParams.get('dir') || '';
    /* T-20261230-22 (D-11): 响应/ETag 与缓存键使用同一规范值; 非 image/video 一律视为无过滤,
       不再让不同原始 kind 共享缓存却回显各自不同的值. */
    const requestedKind = u.searchParams.get('kind') || '';
    const kind = (requestedKind === 'image' || requestedKind === 'video') ? requestedKind : '';
    const recursive = u.searchParams.get('recursive') === '1';
    const mediaKind = kind || null;

    // --- 虚拟根 ---
    if (String(rel).replace(/\\/g, '/').replace(/^\/+/, '') === '') {
      if (recursive) {
        // "图片 / 视频"标签页在虚拟根上要跨所有文件夹(只跨这个用户看得见的那些)
        const all = [];
        for (const r of c.rootsFor(user)) {
          if (all.length >= c.RECURSIVE_LIMIT) break;
          try { all.push(...await c.listRecursive(r.path, mediaKind, undefined, user, r.name)); } catch { /* 跳过离线的 */ }
        }
        c.sortEntries(all);
        return c.sendJson(res, 200, {
          dir: '', absPath: null, parent: null, virtual: true, recursive: true, kind,
          truncated: all.length >= c.RECURSIVE_LIMIT,
          entries: all.slice(0, c.RECURSIVE_LIMIT),
          // ⚠ 这条早退分支也要带 jobs:以前只有普通目录那两条带, 于是"图片/视频"标签页一点
          //   就把前端的任务表清空 -> 页面右下角状态条和列表角标凭空消失(2026-10-16 实测 bug).
          ...visiblePlayJobs(c, user),
        });
      }
      return c.sendJson(res, 200, {
        dir: '', absPath: null, parent: null, virtual: true, recursive: false, kind: '',
        truncated: false,
        entries: await c.listRoots(c.rootsFor(user), user === null),
        // 同上:首页(虚拟根)也要带 jobs, 否则一"返回首页"状态条就没了
        ...visiblePlayJobs(c, user),
      });
    }

    const logicalRel = logicalListRel(rel, c.getRoots);
    const abs = c.resolvePath(rel, user);
    if (!abs) return c.sendError(res, 404, '这个文件夹不在列表里,或路径越界');
    let st;
    try { st = await c.fsp.stat(abs); } catch { return c.sendError(res, 404, '文件夹不存在'); }
    if (!st.isDirectory()) return c.sendError(res, 400, '不是文件夹');
    // 目录自己的 mtime 只用于服务端 listCache 的命中与失效判断(目录一变就自动不算命中); 浏览器 ETag 由稳定列表内容哈希生成.
    const dirMtimeMs = Math.round(st.mtimeMs);
    // 缓存桶按用户分开:本机那份 body 里带 absPath,而且现在条目本身也按权限过滤过了
    // (局域网两个账号看见的子文件夹可能不一样,共用一份 body 就会把别人的子目录名发出去).
    // 再挂上配置的 mtime:权限改过之后,同一目录的旧缓存(按旧权限过滤的)必须立刻作废,
    // 不然改完权限还要等 TTL 过期才生效.
    const ckey = c.listCacheKey(abs, recursive, mediaKind)
      + (user === null ? '|L' : '|R:' + user) + '|c' + c.getRootsStamp()
      // T-20261229-04: 不同逻辑路径可解析到同一真实目录 (根内 junction 别名),
      // 过滤结果与条目的 rel 依赖请求 rel, 必须进缓存键, 否则别名请求会污染规范路径缓存.
      + '|b:' + String(rel).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase()
      // 开关一变, 同一目录的 body 就不同了(系统目录列不列), 必须进缓存键 --
      // 否则关掉开关后还要等 TTL 过期才看得见
      + '|hs' + (c.getBrowseOpts().hideSystem ? '1' : '0');
    c.markPhase(res, 'dirstat');
    const cached = c.listCacheGet(ckey, dirMtimeMs);
    if (cached) {
      const cachedBody = cached.body;
      c.markPhase(res, 'cache-hit');
      // ⚠ jobs 必须在**发出去的时候**追加, 不能进缓存体:它每秒都在变,
      //   进了缓存就会给出一份"卡住的转封装进度"(而列表本身可以缓存几分钟).
      return c.sendJson(res, 200, { ...cachedBody, ...visiblePlayJobs(c, user) }, { etag: cached.etag, req, cache: 'private, no-cache' });
    }
    // 分阶段计时:每段各记一次,最后跟总耗时一起打进日志(见 markPhase / finish 钩子)
    const mark = (name) => c.markPhase(res, name);
    const entries = recursive
      ? await c.listRecursive(abs, mediaKind, mark, user, logicalRel)
      : await c.listSingle(abs, mark, user, logicalRel);
    // 顺手把这一层并进搜索索引(日常浏览就能把索引养热,不必等下一次全量扫描)
    if (!recursive) await c.idxNoteDir(abs, entries);
    const parentRel = logicalRel.includes('/') ? logicalRel.slice(0, logicalRel.lastIndexOf('/')) : '';
    // 单个普通目录也设上限:盘符根上万个文件夹时,几十 MB 的 JSON 会让页面直接卡死.
    // 超出就截断,页面照旧显示"结果过多已截断".
    const limit = recursive ? c.RECURSIVE_LIMIT : c.LIST_LIMIT;
    const shown = entries.length > limit ? entries.slice(0, limit) : entries;
    const body = {
      dir: logicalRel,
      // 本机保留真实盘符路径(本机页面要用),局域网用户不给
      absPath: (user === null) ? abs : undefined,
      parent: parentRel,
      recursive,
      kind,
      total: entries.length,
      limit,
      // 递归那条路是"凑够 5000 就停",正好等于上限也算截断;
      // 普通目录是真的列全了再截,只有真的超出才算
      truncated: recursive ? entries.length >= limit : entries.length > limit,
      entries: shown,
    };
    // 缓存这份结果:同一目录在 TTL 内再被打开就整段跳过(见 listCache 那段注释)
    const etag = c.listCachePut(ckey, dirMtimeMs, body);
    // 同上:缓存的是"目录内容", jobs 每次现取(见上面 cachedBody 那一段的注释)
    return c.sendJson(res, 200, { ...body, ...visiblePlayJobs(c, user) }, { etag, req, cache: 'private, no-cache' });
  },
};

module.exports = { route, listEtagForBody };
