'use strict';

/* T-20261218-12 (Q-06): /api/thumb (on-demand thumbnail generation and serving).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - rel -> resolvePath -> 404 这个文件夹不在列表里,或路径越界;
     - w clamped to 64..1600, default THUMB_SIZE; video forced to VIDEO_THUMB_SIZE;
     - negative cache key abs|size|kind (+ videoSecond for video); live hit -> 415
       { error, fallback: 'client' };
     - ensureThumb(rel, abs, kind, size, clientWantsWebp(req, u));
     - catch: status 501 -> 501 { error, fallback: 'client' }; status 415 -> 415
       { error, fallback: 'icon' }; otherwise log + negative-cache write (non-404,
       maps capped at 2000/200) + sendError 404/500 '缩略图生成失败';
     - success: X-Thumb-Engine / X-Thumb-Requested when present, X-Thumb-Format
       webp|jpg, serveStatic(private, max-age=300). */

const route = {
  path: '/api/thumb',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'on-demand thumbnail via ensureThumb with negative cache and X-Thumb-* headers',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    let size = Math.min(Math.max(Number(u.searchParams.get('w')) || c.THUMB_SIZE, 64), 1600);
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(res, 404, '这个文件夹不在列表里,或路径越界');
    const kind = c.kindOf(abs);
    // 视频只有一档(见 VIDEO_THUMB_SIZE): 宽度进了缓存键, 不钳的话同一个视频会被
    // 96/160/480 各存一份, 每次换视图都要再抽一次帧. 钳在路由层而不是生成层,
    // 缓存键 / 失败负缓存 / 响应头就全都自动跟着同一个宽度走了.
    if (kind === 'video') size = c.VIDEO_THUMB_SIZE;
    // 失败负缓存:一个目录里几十张解不开的图(HEIC 之类)如果每次都重开
    // PowerShell 去试,刷新一次就是几十个进程,永远不会收敛.
    // **只有 sharp 和 PowerShell 两个引擎都失败之后才会记到这里**(见 runImageThumb):
    // 要是 sharp 一报错就拉黑,兜底那条路就没机会走了.
    // 键要带上"第几秒":在设置页把视频缩略图改成另一秒之后,旧的失败记录不能继续挡住新设置.
    /* T-20261230-24 (M-14): 负缓存键带上源文件的 size 与 mtime, 源文件被替换/修复后立刻不再被旧失败拦住. */
    let srcStat = null;
    try { srcStat = await c.fsp.stat(abs); } catch (_) { srcStat = null; }
    const srcStamp = srcStat ? `${srcStat.size}|${Math.round(srcStat.mtimeMs)}` : 'nostat';
    const failKey = `${abs}|${size}|${kind}|${srcStamp}`
      + (kind === 'video' ? `|${c.getThumbCfg().videoSecond}` : '');
    const failedUntil = c.thumbFailed.get(failKey);
    if (failedUntil && failedUntil > Date.now()) {
      return c.sendJson(res, 415, { error: '这个文件生成缩略图失败过,稍后再试', fallback: 'client' });
    }
    /* Q-05: 客户端断开时取消仍在排队等缩略图槽位的这一个任务; 已经开始生成的保持原行为. */
    const cancelToken = { cancelled: false, reason: '' };
    const canListen = res && typeof res.on === 'function';
    const onClose = () => {
      if (res.writableFinished) return;
      cancelToken.cancelled = true;
      cancelToken.reason = '缩略图请求已取消';
      if (typeof c.cancelQueuedThumb === 'function') {
        try { c.cancelQueuedThumb(cancelToken, cancelToken.reason); } catch (_) { /* 已经收尾 */ }
      }
    };
    if (canListen) res.on('close', onClose);
    let got;
    try {
      // webp 能不能给:只看 URL 的 ?f=(不看 Accept,见 clientWantsWebp 里那段解释)
      got = await c.ensureThumb(rel, abs, kind, size, c.clientWantsWebp(req, u), cancelToken);
    } catch (e) {
      if (e && e.cancelled) return c.sendError(res, 499, '缩略图请求已取消');
      // 记一下是哪条路失败的:以前只有"thumb failed: 文件 原因",分不清是 sharp 还是 PowerShell.
      // 现在按"这张图本来会走哪条路"来说:sharp 试过且解不开 -> 说"两条路都失败",
      // 否则就是当前引擎失败(sharp 只能解这个扩展名之外的那些).
      const reason = String((e && e.message) || e).replace(/[\r\n]/g, ' ').slice(0, 200);
      const sharpFailed = c.getSharpFailed();
      const engineTried = (!sharpFailed && c.imageEngineFor(c.path.extname(abs).slice(1).toLowerCase()) === 'legacy')
        ? 'legacy' : (sharpFailed ? 'sharp+legacy' : c.imageEngine());
      if (e && e.status === 501) return c.sendJson(res, 501, { error: e.message, fallback: 'client' });
      if (e && e.status === 415) return c.sendJson(res, 415, { error: e.message, fallback: 'icon' });
      c.log(`thumb failed [${engineTried}]:`, rel, reason);
      if (e && e.status !== 404) {
        if (c.thumbFailed.size > 2000) c.evictOldest(c.thumbFailed, 2000);
        c.thumbFailed.set(failKey, Date.now() + c.THUMB_FAIL_TTL_MS);
        // 值里不能塞附加字段(读取处直接拿它当时间戳比大小),原因单独放一张小表
        if (c.thumbFailReason.size > 200) c.evictOldest(c.thumbFailReason, 200);
        c.thumbFailReason.set(failKey, { engine: engineTried, reason, rel, at: Date.now() });
      }
      return c.sendError(res, e && e.status === 404 ? 404 : 500, '缩略图生成失败');
    } finally {
      if (canListen && typeof res.removeListener === 'function') res.removeListener('close', onClose);
    }
    // 缓存文件的内容跟着源文件(size/mtime 已在缓存键里),但浏览器看不到这一层,
    // 所以不能给 immutable:换了封面/重编码视频后要能很快看到新图.
    //   X-Thumb-Engine    = 这条缓存**实际**是哪个引擎生成的(缓存命中时按 .meta 反查,见 ensureThumb)
    //   X-Thumb-Requested = 这张图按当前配置**本来会走**哪条路.两者不同说明这次是复用了
    //                       另一个引擎已经生成好的缓存(换过引擎,或 sharp 单张失败退了兜底)
    if (got.engine) res.setHeader('X-Thumb-Engine', got.engine);
    if (got.requested) res.setHeader('X-Thumb-Requested', got.requested);
    const fmt = got.format === 'webp' ? 'webp' : 'jpg';
    res.setHeader('X-Thumb-Format', fmt);
    return c.serveStatic(res, got.out, c.MIME_BY_THUMB_FMT[fmt], 'private, max-age=300', req);
  },
};

module.exports = { route };
