'use strict';

/* T-20261218-12 (Q-06): /api/fileinfo (player panel info: plan, loss, audio, subtitles, direct link).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical: resolvePath/stat/non-file checks; audios via probeAudioInfo for
   video only; clampAudioIdx; playPlan prediction overridden by actual cached playLoss entry;
   playReason; probeSubInfo + probeExtSubs in parallel; unsupported ext subs list; direct
   link via fileToken; response fields in the same override order. */

const route = {
  path: '/api/fileinfo',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'player panel info: plan/lossy/tier, audio tracks, embedded+external subs, direct link',
  async handler(ctx) {
    const c = ctx || {};
    const u = c.u;
    const rel = u.searchParams.get('rel') || '';
    const abs = c.resolvePath(rel, c.user);
    if (!abs) return c.sendError(c.res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await c.fsp.stat(abs); } catch { return c.sendError(c.res, 404, '文件不存在'); }
    if (!st.isFile()) return c.sendError(c.res, 400, '这不是文件');
    const isVideo = c.kindOf(abs) === 'video';
    const audios = isVideo ? await c.probeAudioInfo(abs, st) : [];
    const audioIdx = c.clampAudioIdx(u.searchParams.get('audio'), audios);
    const plan = c.playPlan(abs, st, audios, audioIdx);
    const pt = c.playTarget(abs, st, audioIdx);
    const cached = c.playCacheHit(pt);
    const actual = cached ? (c.playLoss.get(cached) || c.playLoss.get(pt.out)) : null;
    const pr = c.playReason(abs, st, audios, audioIdx);
    const both = await Promise.all([
      c.probeSubInfo(abs, st),
      isVideo ? c.probeExtSubs(abs) : Promise.resolve([]),
    ]);
    const sub = both[0], exts = both[1];
    const extsOther = isVideo
      ? (await c.probeExtSubs(abs, 'other')).map((x) => ({ name: x.name, kind: x.kind, why: x.why }))
      : [];
    return c.sendJson(c.res, 200, Object.assign({
      rel,
      name: c.pathBasename(abs),
      size: st.size,
      direct: '/file?rel=' + encodeURIComponent(rel) + '&k=' + c.fileToken(rel, st, c.user),
      plan: actual ? ((plan.lossy || actual.lossy) ? plan.code : 'remux') : plan.code,
      lossy: actual ? actual.lossy : plan.lossy,
      lossKind: actual ? actual.lossKind : plan.lossKind,
      tier: actual ? actual.tier : null,
      stage: actual ? (actual.stage || '') : '',
    }, pr, {
      audioIdx,
      audio: (audios[audioIdx] || {}).codec || pr.audio,
      subCount: sub.subCount,
      subs: sub.subs,
      extSubs: exts,
      extSubsOther: extsOther,
    }));
  },
};

module.exports = { route };
