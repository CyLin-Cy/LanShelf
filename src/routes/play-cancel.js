'use strict';

const playOwner = require('../play-owner');

/* T-20261218-12 (Q-06): POST /api/play/cancel (cancel one play conversion).
   Migrated from the inline branch in server.js handle().
   Behavior kept identical:
     - POST only (non-POST falls through as before);
     - resolvePath(rel, user) -> 404; stat -> 404; non-file/non-video -> 400;
     - audioIdx via clampAudioIdx(audio, await probeAudioInfo(abs, st));
     - from default 'sp'; force flag from query;
     - word = 转码 when progress tier >= 2 or force, else 转封装;
     - why text by from (page/chip -> 你在网页取消了这次的<word>; nav -> 离开播放页时自动取消(这次没按过后台);
       else -> 你在设置页取消了这次的<word>);
     - cancelPlayJob(...); 200 { rel, audioIdx, stopped, cancelled: stopped, ...playStatus(abs, st, audioIdx, {start:false, force}) }. */

const route = {
  path: '/api/play/cancel',
  methods: ['POST'],
  auth: 'content',
  perm: null,
  note: 'cancel one play conversion; reason text by from, 200 includes stopped/cancelled and read-only playStatus',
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
    const audioIdx = c.clampAudioIdx(u.searchParams.get('audio'), await c.probeAudioInfo(abs, st));
    const from = u.searchParams.get('from') || 'sp';
    const fForce = u.searchParams.get('force') === '1';
    const owner = playOwner.ownerKey(c.user, u.searchParams.get('cid'));
    const found = typeof c.findPlayJob === 'function' ? c.findPlayJob(abs, st, audioIdx, fForce) : null;
    const rec = found && found.rec;
    let adminOk = false;
    if (rec && !playOwner.owns(rec.owner, owner)
        && typeof c.requireAdmin === 'function' && typeof c.admPerm === 'function') {
      try {
        const adm = c.requireAdmin(c.req);
        adminOk = !!(adm && adm.ok && c.admPerm(c.req, 'play'));
      } catch (_) { adminOk = false; }
    }
    if (rec && !playOwner.owns(rec.owner, owner) && !adminOk) {
      return c.sendError(c.res, 403, '这条任务由其它客户端发起, 只能由发起客户端或管理员取消');
    }
    const prog = c.playProg.get(c.playTarget(abs, st, audioIdx, fForce).key) || {};
    const word = ((typeof prog.tier === 'number' && prog.tier >= 2) || fForce) ? '转码' : '转封装';
    const why = (from === 'page' || from === 'chip') ? ('你在网页取消了这次的' + word)
      : from === 'nav' ? '离开播放页时自动取消(这次没按过后台)'
        : ('你在设置页取消了这次的' + word);
    const stopped = c.cancelPlayJob(abs, st, audioIdx, why, u.searchParams.get('force') === '1', from);
    return c.sendJson(c.res, 200, Object.assign({ rel, audioIdx, stopped, cancelled: stopped },
      c.playStatus(abs, st, audioIdx, { start: false, force: u.searchParams.get('force') === '1', owner })));
  },
};

module.exports = { route };
