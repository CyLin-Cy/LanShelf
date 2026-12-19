'use strict';

/* T-20261218-12 (Q-06): /api/subtitle/file (serve an already extracted embedded subtitle).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - rel via resolvePath -> 404 这个文件不在列表里,或路径越界; stat fail -> 404 文件不存在;
       !isFile() || kindOf !== 'video' -> 400 这不是视频 (combined check);
     - track = max(0, floor(Number(track) || 0)); tr = await probeSubInfo(abs, st);
       track >= tr.subCount -> 404 没有这条字幕轨;
     - codec = tr.subs[track] && tr.subs[track].codec || '';
       hit = readSubCache(subCachePaths(abs, st, track, codec).meta);
       !hit -> 404 这条字幕还没抽好;
     - serveRaw(req, res, hit.file, download === '1'). */

const route = {
  path: '/api/subtitle/file',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'serve already extracted embedded subtitle via resolvePath/probeSubInfo/readSubCache + serveRaw(download?); 404 when not extracted',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await c.fsp.stat(abs); } catch { return c.sendError(res, 404, '文件不存在'); }
    if (!st.isFile() || c.kindOf(abs) !== 'video') return c.sendError(res, 400, '这不是视频');
    const track = Math.max(0, Math.floor(Number(u.searchParams.get('track')) || 0));
    // ⚠ 这里必须和 /api/subtitle(抽取)用**同一个口径**算缓存路径:文件名里带了 codec,
    // 而 ffprobe 的 codec 名和 box 解析的 CodecID 不是一回事(MKV 的 's_text/utf8' vs 'subrip'),
    // 用 mediaTracks 算出来就是另一个 sha1 -> 明明抽好了也 404(实测踩过).
    const tr = await c.probeSubInfo(abs, st);
    if (track >= tr.subCount) return c.sendError(res, 404, '没有这条字幕轨');
    const codec = (tr.subs[track] && tr.subs[track].codec) || '';
    const hit = c.readSubCache(c.subCachePaths(abs, st, track, codec).meta);
    if (!hit) return c.sendError(res, 404, '这条字幕还没抽好');
    return c.serveRaw(req, res, hit.file, u.searchParams.get('download') === '1');
  },
};

module.exports = { route };
