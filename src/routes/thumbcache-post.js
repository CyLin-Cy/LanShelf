'use strict';

/* T-20261218-12 (Q-06): /api/thumbcache POST (cache maintenance + thumbnail/video/auto settings actions).
   Migrated from the inline POST branch in server.js handle() (after content auth, before the
   old mainRouteTable dispatch point). mainRouteTable now dispatches POST here; GET/HEAD stay on
   src/routes/thumbcache.js; other methods still hit the global 405 exception.
   Behavior kept identical:
     - requireAdmin fail -> 403 admin message; canCache=admPerm('cache'), canSharp=admPerm('sharpPath');
       !canCache && !canSharp -> 403 未开放[缓存与清理]操作权限;
     - readJsonBody fail -> 400 e.message; action=String(body.action||'');
     - action==='sharp' without canSharp -> auditToolPath(req,'sharp.path',path,false,403,'perm-denied')
       + 403 Sharp 路径 msg; any other action without canCache -> 403 未开放[缓存与清理]操作权限;
     - cfg=getThumbCfg(); all action handlers wrapped in try/catch -> sendCfgSaveError(res,e);
     - actions clear/setDir/prevClear/prevOpen/prevMove/auto/cap/video/browse/engine/format/sharp
       copied with the same validation, cfg updates, cache invalidation, logs, audit calls,
       background starts and JSON/error responses;
     - unknown action -> 400 原文案 (clear / setDir / prevClear / prevOpen / prevMove / auto /
       video / browse / engine / format / sharp).
     Mutable state (prevJob, prevMoveReserved, sharpMod, sharpLoadedFrom, sharpSource) is read
     through getThumbPostRuntime(); writes go through setPrevMoveReserved / setSharpSource /
     setPrevJobError; prevJob returned to the client is re-read after startPrevMove. */

const route = {
  path: '/api/thumbcache',
  methods: ['POST'],
  auth: 'content',
  perm: null,
  note: 'cache maintenance + settings POST actions; admin first, cache/sharpPath perm gates, action branches with cfg updates and invalidations',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    if (!c.requireAdmin(req).ok) return c.sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    const canCache = c.admPerm(req, 'cache');
    const canSharp = c.admPerm(req, 'sharpPath');
    if (!canCache && !canSharp) return c.sendError(res, 403, '未开放[缓存与清理]操作权限');
    let body;
    try { body = await c.readJsonBody(req); } catch (e) { return c.sendError(res, 400, e.message); }
    const action = String((body && body.action) || '');
    if (action === 'sharp') {
      if (!canSharp) {
        c.auditToolPath(req, 'sharp.path', String((body && body.path) || ''), false, 403, 'perm-denied');
        return c.sendError(res, 403, '当前账号没有[Sharp 路径]操作权限, 请联系管理员开放');
      }
    } else if (!canCache) {
      return c.sendError(res, 403, '未开放[缓存与清理]操作权限');
    }
    const cfg = c.getThumbCfg();
    try {
      if (action === 'clear') {
        let target = c.cacheDir();
        if (body && body.dir) {
          let want = '';
          try { want = c.path.resolve(String(body.dir)); } catch { return c.sendError(res, 400, '路径不合法'); }
          const legal = [c.cacheDir(), c.prevSafe()].filter(Boolean);
          if (!legal.includes(want)) return c.sendError(res, 400, '这个目录不是缓存目录, 不能从这里清');
          target = want;
        }
        const scope = String((body && body.scope) || 'all').trim();
        if (!c.CLEAR_SCOPES.has(scope)) {
          return c.sendError(res, 400, 'scope 只能是 ' + [...c.CLEAR_SCOPES].join(' / '));
        }
        const r = await c.clearCache(target, scope);
        const st = await c.cacheStatCached(c.cacheDir());
        const what = scope === 'image' ? '图片封面缓存'
          : (scope === 'cover' ? '视频封面缓存'
            : (scope === 'sub' ? '字幕缓存'
              : (scope === 'play' ? '转封装视频缓存'
                : (scope === 'video' ? '视频缓存(封面 + 转封装)'
                  : '全部缓存'))));
        c.log(`已清空${what}:${target}(${r.removed} 个 / ${c.fmtBytes(r.freed)}`
          + `${r.removedMeta || r.removedTmp ? `;另删配对 .meta ${r.removedMeta || 0} 个 / 半成品 ${r.removedTmp || 0} 个` : ''})`);
        c.broadcastInvalidate(['thumb']);
        return c.sendJson(res, 200, {
          removed: r.removed, freed: r.freed, scope, clearedDir: target,
          removedMeta: r.removedMeta || 0, removedTmp: r.removedTmp || 0, removedPlay: r.removedPlay || 0,
          ...st, ...c.indexStat(),
        });
      }

      if (action === 'setDir') {
        const raw = String((body && body.dir) || '').trim();
        let next = '';
        if (raw) {
          try { next = c.path.resolve(raw); } catch { return c.sendError(res, 400, '路径不合法'); }
          try {
            await c.fsp.mkdir(next, { recursive: true });
            await c.fsp.access(next, c.fs.constants.W_OK);
          } catch (e) { return c.sendError(res, 400, `这个文件夹不能用:${e.message}`); }
        }
        const after = next || c.DEFAULT_CACHE_DIR;
        let upd = null;
        for (let attempt = 0; attempt < 4; attempt++) {
          const beforeNow = c.cacheDir();
          const moved = c.normalizePathKey(beforeNow) !== c.normalizePathKey(after);
          const hasCache = moved ? await c.dirHasCache(beforeNow) : false;
          upd = await c.updateThumbCfg((d) => {
            const curEff = d.dir || c.DEFAULT_CACHE_DIR;
            if (c.normalizePathKey(curEff) !== c.normalizePathKey(beforeNow)) return { skip: true };
            let prev = typeof d.prevDir === 'string' ? d.prevDir : '';
            if (moved && hasCache) prev = beforeNow;
            d.dir = next;
            d.prevDir = prev;
          });
          if (!upd.skipped) break;
        }
        if (!upd || upd.skipped) return c.sendError(res, 409, '缓存目录正在被并发修改, 请重试');
        const prevDir = upd.next.prevDir;
        c.invalidateCacheStat();
        c.invalidatePrevStat();
        const st = await c.cacheStatCached(c.cacheDir());
        c.log(`缩略图缓存目录已改为:${c.cacheDir()}`
          + (prevDir ? `(旧位置 ${prevDir} 的缓存还在, 已提示用户)` : ''));
        return c.sendJson(res, 200, { dir: next, effectiveDir: c.cacheDir(), prevDir, ...st });
      }

      if (action === 'prevClear') {
        const rt = c.getThumbPostRuntime();
        if (rt.prevJob && rt.prevJob.state === 'running') {
          return c.sendError(res, 409, '正在搬运, 等这一趟结束再操作');
        }
        const pdir = c.prevSafe();
        if (!pdir) {
          await c.updateThumbCfg((d) => { if (d.prevDir) return { skip: true }; d.prevDir = ''; });
          return c.sendJson(res, 200, { removed: 0, freed: 0, prevDir: '', skipped: true });
        }
        const r = await c.clearCache(pdir, 'all');
        const upd = await c.updateThumbCfg((d) => {
          if (c.normalizePathKey(d.prevDir || '') !== c.normalizePathKey(pdir)) return { skip: true };
          d.prevDir = '';
        });
        c.invalidatePrevStat();
        c.log(`已删除旧位置的缓存:${pdir}(${r.removed} 个 / ${c.fmtBytes(r.freed)})`);
        return c.sendJson(res, 200, { removed: r.removed, freed: r.freed, prevDir: upd.next.prevDir });
      }

      if (action === 'prevOpen') {
        if (!c.isLocalPageRequest(req)) return c.sendError(res, 403, '打开文件夹只能通过服务器本机管理通道操作');
        const dir = c.prevSafe();
        if (!dir) return c.sendError(res, 400, '旧位置已经没有了');
        if (!c.fs.existsSync(dir)) return c.sendError(res, 400, '这个文件夹已经不存在了');
        try {
          c.spawn('explorer', [dir], { detached: true, stdio: 'ignore' }).unref();
        } catch (e) { return c.sendError(res, 500, '打不开: ' + e.message); }
        return c.sendJson(res, 200, { dir });
      }

      if (action === 'prevMove') {
        const pdir = c.prevSafe();
        if (!pdir) return c.sendError(res, 400, '旧位置已经没有了', 'prev_move_no_source');
        const rt0 = c.getThumbPostRuntime();
        if ((rt0.prevJob && rt0.prevJob.state === 'running') || rt0.prevMoveReserved) {
          return c.sendError(res, 409, '已经在搬了, 等这一趟结束', 'prev_move_busy');
        }
        c.setPrevMoveReserved(true);
        let list;
        try {
          list = await c.collectPrevFiles(pdir);
          const free = c.cacheFreeBytes();
          if (free !== null) {
            const need = await c.prevCopyBytes(list);
            if (need > free) {
              c.setPrevMoveReserved(false);
              return c.sendError(res, 400, '目标盘可用空间不够(需要 '
                + c.fmtBytes(need) + ', 只有 ' + c.fmtBytes(free) + '), 先清理或换更大的盘', 'prev_move_no_space');
            }
          }
        } catch (e) {
          c.setPrevMoveReserved(false);
          throw e;
        }
        // 不 await: 搬运可能几分钟, 前端靠 GET 里的快照看进度
        const started = c.startPrevMove(list);
        c.setPrevMoveReserved(false);
        started.catch((e) => {
          c.setPrevJobError(e.message);
          c.log('上一个缓存位置搬运失败:', e.message);
        });
        return c.sendJson(res, 200, { job: c.getThumbPostRuntime().prevJob });
      }

      if (action === 'auto') {
        const upd = await c.updateThumbCfg((d) => {
          for (const k of c.AUTO_KEYS) {
            const it = (body && body.auto && typeof body.auto === 'object') ? body.auto[k] : null;
            if (it && typeof it === 'object') {
              if (it.on !== undefined) d.auto[k].on = it.on === true;
              if (it.unit !== undefined) d.auto[k].unit = it.unit;
              if (it.value !== undefined) d.auto[k].value = it.value;
            }
          }
        });
        const next = upd.next;
        const onTxt = c.AUTO_KEYS.filter((k) => next.auto[k].on)
          .map((k) => `${c.AUTO_LABELS[k]} ${next.auto[k].value} `
            + (next.auto[k].unit === 'day' ? '天' : '个月')).join(', ');
        c.log(`自动清理缓存:${c.anyAutoOn(next.auto) ? `开(${onTxt})` : '关(四类全关)'}`);
        if (c.anyAutoOn(next.auto)) c.cleanOldThumbs('刚开启').catch(() => {});
        return c.sendJson(res, 200, { auto: next.auto, lastClean: next.lastClean });
      }

      if (action === 'cap') {
        if (body && body.capMode !== undefined) {
          if (!c.CAP_MODES.has(body.capMode)) return c.sendError(res, 400, 'capMode 只能是 unlimited / auto / manual');
        }
        const upd = await c.updateThumbCfg((d) => {
          if (body && body.capMode !== undefined) d.capMode = body.capMode;
          if (body && body.capCeil !== undefined) d.capCeil = body.capCeil;
          if (body && body.capRatio !== undefined) d.capRatio = body.capRatio;
          if (body && body.capFixed !== undefined) d.capFixed = body.capFixed;
        });
        const next = upd.next;
        const capNow = c.readCapState();
        const effMode = capNow.mode;
        const effLimit = capNow.limit;
        c.log(`视频缓存上限:模式 ${effMode}, 生效值 ${effLimit === null ? '不限' : c.fmtBytes(effLimit)}`
          + `(最大值 ${next.capCeil} GB / 比例 ${next.capRatio}% / 手动 ${next.capFixed} GB)`);
        return c.sendJson(res, 200, {
          capMode: next.capMode, capCeil: next.capCeil, capRatio: next.capRatio, capFixed: next.capFixed,
          capLimit: effLimit, capModeEffective: effMode,
          capFreeMissing: capNow.freeMissing, capFreeGB: capNow.freeGB,
          envLocked: c.PLAY_CACHE_MAX > 0,
        });
      }

      if (action === 'video') {
        let changed = false;
        let oldSeconds = 0;
        const upd = await c.updateThumbCfg((d) => {
          oldSeconds = d.videoSecond;
          const seconds = c.clampInt(body && body.seconds, 0, 3600, d.videoSecond);
          changed = seconds !== d.videoSecond;
          d.videoSecond = seconds;
        });
        const seconds = upd.next.videoSecond;
        c.clearThumbFailures();
        let purged = { removed: 0, freed: 0 };
        if (changed) purged = await c.purgeVideoThumbs(`秒数 ${oldSeconds} -> ${seconds}`);
        c.log(`视频缩略图改为取第 ${seconds} 秒的画面${changed ? '' : '(没变化)'}`);
        return c.sendJson(res, 200, { videoSecond: seconds, changed, purged: purged.removed, purgedBytes: purged.freed });
      }

      if (action === 'browse') {
        let changed = false;
        let wantSource = '';
        if (body && typeof body.source === 'string' && body.source.trim()) {
          wantSource = body.source.trim();
          if (!c.BROWSE_SOURCES.has(wantSource)) return c.sendError(res, 400, 'source 只能是 thumb / auto / original');
        }
        let wantMax = null;
        if (body && body.maxSourceMB !== undefined) {
          const n = Number(body.maxSourceMB);
          if (!Number.isFinite(n)) return c.sendError(res, 400, 'maxSourceMB 必须是数字');
          wantMax = n;
        }
        const upd = await c.updateThumbCfg((d) => {
          if (wantSource && wantSource !== d.browseSource) { d.browseSource = wantSource; changed = true; }
          if (wantMax !== null) {
            const v = c.clampInt(wantMax, c.SOURCE_MAX_MB_MIN, c.SOURCE_MAX_MB_MAX, d.maxSourceMB);
            if (v !== d.maxSourceMB) { d.maxSourceMB = v; changed = true; }
          }
        });
        const next = upd.next;
        const mb = c.thumbSourceMaxMB();
        c.log(`浏览图源:${next.browseSource}`
          + (next.browseSource === 'auto' ? `(超过 ${mb}MB 的图片才用缩略图)` : '')
          + (changed ? '' : '(没变化)'));
        return c.sendJson(res, 200, {
          source: next.browseSource,
          maxSourceMB: mb,
          maxSourceMBFromCfg: next.maxSourceMB,
          envLocked: Number.isFinite(Number(process.env.THUMB_SOURCE_MAX_MB)),
          changed,
        });
      }

      if (action === 'engine') {
        const want = String((body && body.engine) || '').trim();
        if (!c.IMAGE_ENGINES.has(want)) return c.sendError(res, 400, 'engine 只能是 auto / sharp / legacy');
        let changed = false;
        const upd = await c.updateThumbCfg((d) => {
          if (want !== d.imageEngine) { d.imageEngine = want; changed = true; }
        });
        if (changed) {
          c.clearThumbFailures();
          c.resetLegacyUsable();
        }
        const info = c.imageThumbsInfo();
        c.log(`图片缩略图引擎:${want}(实际生效:${info.engine})`);
        return c.sendJson(res, 200, { configured: want, applied: info.engine, changed });
      }

      if (action === 'format') {
        const want = String((body && body.format) || '').trim();
        if (!c.THUMB_FORMATS.has(want)) return c.sendError(res, 400, 'format 只能是 jpg / webp');
        if (want === 'webp' && !c.getThumbPostRuntime().sharpMod) {
          return c.sendError(res, 400, 'webp 需要 sharp;当前 sharp 不可用, 缩略图只能生成 jpg');
        }
        let changed = false;
        await c.updateThumbCfg((d) => {
          if (want !== d.thumbFormat) { d.thumbFormat = want; changed = true; }
        });
        if (changed) {
          c.clearThumbFailures();
        }
        c.log(`图片缩略图输出格式:${want}${changed ? '' : '(没变化)'}`);
        return c.sendJson(res, 200, { format: want, changed });
      }

      if (action === 'sharp') {
        const raw = String((body && body.path) || '').trim();
        if (!raw) {
          await c.updateThumbCfg((d) => { d.sharpPath = ''; });
          const cleared = c.resetSharp();
          c.log(`sharp 路径已清空,自动探测结果:`
            + (cleared.engine === 'sharp' ? (cleared.sharpVersion + ' 来自 ' + cleared.sharpSource) : '没找到(' + cleared.sharpError + ')'));
          c.auditToolPath(req, 'sharp.path', '(auto)', true, 200, '');
          return c.sendJson(res, 200, { sharpPath: '', active: cleared.sharpActive, engine: cleared.engine, auto: true });
        }
        const ins = c.inspectSharpCandidate(raw, 'manual');
        if (!ins.ok) {
          c.auditToolPath(req, 'sharp.path', raw, false, 400, ins.reason);
          return c.sendError(res, 400, `这个路径用不了:${ins.reason}`);
        }
        const p = ins.canonical;
        const keepPath = c.getThumbCfg().sharpPath || '';
        const rt = c.getThumbPostRuntime();
        if (rt.sharpMod && c.samePath(p, keepPath)) {
          if (c.samePath(ins.entry, rt.sharpLoadedFrom)) {
            if (!/^manual:/.test(rt.sharpSource)) c.setSharpSource('manual:' + p);
            c.log(`sharp 路径没变,跳过重新加载:${p}`);
            c.auditToolPath(req, 'sharp.path', p, true, 200, 'unchanged');
            return c.sendJson(res, 200, {
              sharpPath: p,
              active: c.sharpActivePath() || rt.sharpLoadedFrom,
              engine: 'sharp',
              auto: false,
              unchanged: true,
            });
          }
        }
        let loaded;
        try {
          loaded = c.loadSharpFrom(p, 'manual');
        } catch (e) {
          c.auditToolPath(req, 'sharp.path', raw, false, 400, 'verify-failed');
          return c.sendError(res, 400, `这个路径用不了:${(e && e.message) || e}`);
        }
        if (!c.isSharpLike(loaded.mod)) {
          c.auditToolPath(req, 'sharp.path', p, false, 400, 'not-sharp-like');
          return c.sendError(res, 400, '这个路径能加载,但看着不是 sharp(读不到 libvips 版本)');
        }
        await c.updateThumbCfg((d) => { d.sharpPath = p; });
        const now = c.resetSharp();
        c.log(`sharp 路径已设为:${p}`);
        c.auditToolPath(req, 'sharp.path', p, true, 200, '');
        return c.sendJson(res, 200, {
          sharpPath: p,
          active: now.sharpActive || loaded.from,
          engine: now.engine,
          auto: false,
        });
      }

      return c.sendError(res, 400, 'action 只能是 clear / setDir / prevClear / prevOpen / prevMove'
        + ' / auto / video / browse / engine / format / sharp');
    } catch (e) { return c.sendCfgSaveError(res, e); }
  },
};

module.exports = { route };
