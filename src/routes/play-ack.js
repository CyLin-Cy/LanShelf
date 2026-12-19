'use strict';

/* T-20261218-12 (Q-06): POST /api/play/ack (clear a cancelled play record).
   Migrated from the inline branch in server.js handle().
   Behavior kept identical:
     - POST only (non-POST falls through as before);
     - resolvePath(rel, user) -> 404; stat failure -> 404; not a file / not video -> 400;
     - audioIdx floor(max(0, Number(audio)||0)), force = (force === '1');
     - findPlayJob -> only clears when rec.cancelled; deletes playJobs[t.key],
       logs 已确认取消:<basename>(<cancelled>);
     - 200 { rel, audioIdx, cleared } (cleared false for running/failed/missing). */

const route = {
  path: '/api/play/ack',
  methods: ['POST'],
  auth: 'content',
  perm: null,
  note: 'acknowledge cancelled play record; clears only cancelled entries (no ffprobe)',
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
    const audioIdx = Math.max(0, Math.floor(Number(u.searchParams.get('audio')) || 0));
    const force = u.searchParams.get('force') === '1';
    const found = c.findPlayJob(abs, st, audioIdx, force);
    const t = found.t, rec = found.rec;
    let cleared = false;
    if (rec && rec.cancelled) {
      c.playJobs.delete(t.key);
      cleared = true;
      c.log('已确认取消:' + c.pathBasename(abs) + '(' + rec.cancelled + ')');
    }
    return c.sendJson(c.res, 200, { rel, audioIdx, cleared });
  },
};

module.exports = { route };
