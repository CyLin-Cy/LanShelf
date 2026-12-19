'use strict';

/* T-20261218-12 (Q-06): /api/subtitle (embedded subtitle probe / extraction).
   Only GET/HEAD reach this handler; other methods fall through to the global guard.
   Q-05 close semantics:
     - res.writableEnded/writableFinished already true -> return immediately, no listener.
     - otherwise res 'close' listener is registered BEFORE the first await (stat/probe), so an
       early client disconnect during stat/probe is observed (clientGone=true) and no extraction
       or response is attempted; during extraction it calls the per-waiter cancel callback.
     - after clientGone no response/log-failure/negative-cache work is written; finally removes
       the res close listener on every return path.
   Existing behavior: resolvePath -> 404; stat fail -> 404; non-file -> 400; non-video -> 400;
   track clamp; probeSubInfo; noSub/image/cache/ffmpeg responses; extractSubtitle -> ready or
   cancelled; catch nostream/forgetSubInfo or 200 failure message. */

const route = {
  path: '/api/subtitle',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'embedded subtitle probe/extract with early res close cancellation and per-waiter cancellation',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(res, 404, '这个文件不在列表里,或路径越界');
    if (res.writableEnded || res.writableFinished) return;
    let clientGone = false;
    let onAbort = null;
    const abortMe = () => { if (onAbort) onAbort(); };
    const canListen = res && typeof res.on === 'function';
    const onResClose = () => {
      if (res.writableFinished || res.writableEnded) return;
      clientGone = true;
      abortMe();
    };
    if (canListen) res.on('close', onResClose);
    try {
      let st;
      try { st = await c.fsp.stat(abs); } catch { if (clientGone) return; return c.sendError(res, 404, '文件不存在'); }
      if (clientGone) return;
      if (!st.isFile()) return c.sendError(res, 400, '这不是文件');
      if (c.kindOf(abs) !== 'video') return c.sendError(res, 400, '这不是视频');
      const track = Math.max(0, Math.floor(Number(u.searchParams.get('track')) || 0));
      const tr = await c.probeSubInfo(abs, st);
      if (clientGone) return;
      if (!tr.subCount) return c.sendJson(res, 200, { ready: false, noSub: true, message: '这个文件里没有能抽出来的字幕轨' });
      if (track >= tr.subCount) return c.sendError(res, 400, `这个文件只有 ${tr.subCount} 条字幕轨`);
      const codec = (tr.subs[track] && tr.subs[track].codec) || '';
      if (!c.subToVtt(codec).ok) {
        return c.sendJson(res, 200, {
          ready: false, image: true, codec, tracks: tr.subCount,
          message: '图片字幕(PGS/VobSub)无法直接挂到网页播放器, 只能整片重编码烧进去. 本项目不做',
        });
      }
      const cachedSub = c.readSubCache(c.subCachePaths(abs, st, track, codec).meta);
      if (cachedSub) return c.sendJson(res, 200, { ready: true, bytes: cachedSub.bytes, cached: true, codec });
      const ff = c.ffmpegPath();
      if (!ff) return c.sendJson(res, 200, { ready: false, message: '未找到 ffmpeg, 无法提取字幕' });
      try {
        const r = await c.extractSubtitle(ff, abs, st, track, codec, (ab) => { onAbort = ab; });
        if (clientGone) return;
        if (r.ready) return c.sendJson(res, 200, { ready: true, bytes: r.bytes, cached: r.cached, codec, track: track + 1 });
        return c.sendJson(res, 200, { ready: false, cancelled: r.cancelled || '已取消' });
      } catch (e) {
        const msg = (e && e.message) || '未知错误';
        c.log('抽字幕失败:', rel, msg);
        if (clientGone) return;
        if (/matches no streams|does not support any stream/i.test(msg)) {
          c.forgetSubInfo(abs, st);
          return c.sendJson(res, 200, {
            ready: false, nostream: true,
            message: '这条字幕轨 ffmpeg 读不出内容(多半是空轨), 已从字幕菜单移除; 刷新页面后不再显示这个按钮',
          });
        }
        return c.sendJson(res, 200, { ready: false, message: `抽字幕失败:${msg}` });
      }
    } finally {
      if (canListen && typeof res.removeListener === 'function') res.removeListener('close', onResClose);
    }
  },
};

module.exports = { route };
