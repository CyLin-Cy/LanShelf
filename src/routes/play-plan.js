'use strict';

/* T-20261218-12 (Q-06): /api/play/plan (preflight plan for a video).
   Migrated from the inline branch in server.js handle() (after checkAuth).
   Only GET/HEAD reach this handler: the original branch sat after the global method guard,\n   so other methods were rejected there with 405 Allow: GET, HEAD (kept by not opting in\n   to onMethodMismatch; non-GET/HEAD falls through to the same guard).
   Behavior kept identical:
     - resolvePath/stat/non-file/non-video -> 404/404/400/400;
     - audios = await probeAudioInfo(abs, st); audioIdx = clampAudioIdx(audio, audios); force flag;
     - !force && rawPlayable -> 200 { rel, audioIdx, audios, size, ready:true, converting:false,
       native:true, video, videoLabel, videoWidth, videoHeight, ...playQueueInfo() };
     - reason = force ? { ...playReason, plan:'video', lossy:true, lossKind:'video', forced:true } : playReason;
     - kind = (reason.videoBad || force) ? 'transcode' : 'remux';
     - 200 { rel, audioIdx, audios, size, kind, ...reason, ...playStatus(start:false, force), ...playQueueInfo() }. */

const route = {
  path: '/api/play/plan',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'play preflight plan: native/remux/transcode decision and queue info (any method as original)',
  async handler(ctx) {
    const c = ctx || {};
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(c.res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await c.fsp.stat(abs); } catch { return c.sendError(c.res, 404, '文件不存在'); }
    if (!st.isFile()) return c.sendError(c.res, 400, '这不是文件');
    if (c.kindOf(abs) !== 'video') return c.sendError(c.res, 400, '这不是视频');
    const audios = await c.probeAudioInfo(abs, st);
    const audioIdx = c.clampAudioIdx(u.searchParams.get('audio'), audios);
    const force = u.searchParams.get('force') === '1';
    if (!force && c.rawPlayable(abs, st, audioIdx)) {
      /* T-20261226-02: native plans still carry the video codec + dimensions so the client can
         probe HEVC decode capability before assigning the original URL to <video>. */
      const meta = c.playReason(abs, st, audios, audioIdx) || {};
      return c.sendJson(c.res, 200, Object.assign({
        rel, audioIdx, audios, size: st.size,
        ready: true, converting: false, native: true,
        video: meta.video || null,
        videoLabel: meta.videoLabel || '',
        videoWidth: Number(meta.videoWidth) || 0,
        videoHeight: Number(meta.videoHeight) || 0,
      }, c.playQueueInfo()));
    }
    const reason = force
      ? Object.assign({}, c.playReason(abs, st, audios, audioIdx), { plan: 'video', lossy: true, lossKind: 'video', forced: true })
      : c.playReason(abs, st, audios, audioIdx);
    const kind = (reason.videoBad || force) ? 'transcode' : 'remux';
    return c.sendJson(c.res, 200, Object.assign({
      rel, audioIdx, audios, size: st.size, kind,
    }, reason, c.playStatus(abs, st, audioIdx, { start: false, force }), c.playQueueInfo()));
  },
};

module.exports = { route };
