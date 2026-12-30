'use strict';

/* T-20261218-12 (Q-06): /api/probe (container/codec/duration/dims probe).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical: probeFile base, mediaTracks sniff for missing video dims,
   ffprobe fallback only when dims/duration needed and ffprobePath exists, audio codec/
   label/bad hints, videoProfileBad via badAvcProfile. */

const route = {
  path: '/api/probe',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'probe container/codec/duration/dims for a file; ffprobe fallback only when needed',
  async handler(ctx) {
    const c = ctx || {};
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(c.res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await c.fsp.stat(abs); } catch { return c.sendError(c.res, 404, '文件不存在'); }
    if (!st.isFile()) return c.sendError(c.res, 400, '这不是文件');

    const base = c.probeFile(abs, st);
    const ff = c.ffmpegPath();
    const kind = c.kindOf(abs);
    /* T-20261230-23 (D-22): 同一文件的 mediaTracks 只嗅探一次, 宽高/音频/视频 profile 共用结果
       (此前音频或视频分支最多会重复调用 3-4 次). */
    let tracks = null;
    let tracksReady = false;
    const getTracks = () => {
      if (!tracksReady) {
        tracksReady = true;
        try { tracks = c.mediaTracks(abs, st) || {}; } catch (_) { tracks = {}; }
      }
      return tracks;
    };
    /* T-20261230-23 (D-23): ffmpeg 绝对路径只给管理员身份; 内容用户只保留 remux 布尔能力位. */
    const isAdmin = (typeof c.requireAdmin === 'function' && c.req) ? !!(c.requireAdmin(c.req) || {}).ok : true;

    let dims = { width: Number(base.width) || 0, height: Number(base.height) || 0 };

    if (kind === 'video' && (!dims.width || !dims.height)) {
      const tr = getTracks();
      if (tr.width && tr.height) dims = { width: tr.width, height: tr.height };
    }

    let durationSec = Number(base.durationSec) || 0;
    const needDimsProbe = (kind === 'video' && (!dims.width || !dims.height));
    const needDurProbe = !durationSec && (kind === 'video' || kind === 'audio');

    if (needDimsProbe || needDurProbe) {
      const fp = c.ffprobePath(ff);
      if (fp) {
        if (needDimsProbe) {
          const p = await c.probeVideoDims(ff, abs, st);
          if (p) dims = p;
        }
        if (needDurProbe) {
          try { durationSec = await c.probeDurationSec(ff, abs, st); } catch (_) {}
        }
      }
    }

    return c.sendJson(c.res, 200, Object.assign({
      rel,
      size: st.size,
      ffmpeg: isAdmin ? (ff || '') : '',
      remux: Boolean(ff),
    }, base, {
      width: dims.width || 0,
      height: dims.height || 0,
      durationSec: durationSec || null,
      audioCodec: kind === 'audio' ? (getTracks().audio || null) : null,
      audioLabel: kind === 'audio'
        ? (() => { const cc = getTracks().audio; return cc ? (c.AUDIO_LABELS[String(cc).toLowerCase()] || String(cc).toUpperCase()) : ''; })()
        : '',
      audioBad: kind === 'audio'
        ? (() => { const cc = getTracks().audio; return Boolean(cc && !c.MP4_NATIVE_AUDIO.has(String(cc).toLowerCase())); })()
        : false,
      videoProfileBad: kind === 'video' ? c.badAvcProfile(getTracks().vprofile) : false,
    }));
  },
};

module.exports = { route };
