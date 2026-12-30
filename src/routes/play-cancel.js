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
     - cancelPlayJob(...); 200 { rel, audioIdx, stopped, cancelled: stopped, ...playStatus(abs, st, audioIdx, {start:false, force}) }.
   T-20261230-10 (A-05): the 200 exit (stopped true or false) writes one explicit
   adminAudit action='play/cancel' target=rel user=content user via='content' ok:true
   and sets req.__auditDetail so the admin-override path is not double-audited by
   the generic sendJson hook. 403/400/404 exits add no audit. */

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
    const wantKey = String(u.searchParams.get('taskKey') || '');
    const owner = playOwner.ownerKey(c.user, u.searchParams.get('cid'));
    let rec = null;
    let tkey = '';
    /* T-20261229-05: 优先按完整任务键定位 (同文件的不同音轨/强制任务互不误伤);
       没有 taskKey 或任务表里找不到时, 退回旧的 (rel, audio, force) 查找. */
    if (wantKey && c.playJobs && typeof c.playJobs.get === 'function') {
      const hit = c.playJobs.get(wantKey);
      /* 任务键必须属于本次请求解析出的文件, 避免拿别的文件的任务键来取消. */
      const hitAbs = hit && hit.abs ? String(hit.abs).toLowerCase() : '';
      if (hit && hitAbs && hitAbs === String(abs).toLowerCase()) { rec = hit; tkey = wantKey; }
    }
    if (!rec && typeof c.findPlayJob === 'function') {
      const found = c.findPlayJob(abs, st, audioIdx, fForce);
      rec = found && found.rec;
      tkey = found && found.t && found.t.key ? found.t.key : '';
      /* T-20261230-16 (M-11): 指定键上是旧的终态记录 (阻塞路径按 TTL 保留的取消/失败) 而另一键有活跃任务时,
         取消要落到活跃任务上, 不能再次"取消"旧记录而放跑真正在跑的任务. */
      if (rec && (rec.cancelled || rec.error)) {
        const otherKey = c.playTarget(abs, st, audioIdx, !fForce).key;
        const other = (c.playJobs && typeof c.playJobs.get === 'function') ? c.playJobs.get(otherKey) : null;
        if (other && !other.cancelled && !other.error) { rec = other; tkey = otherKey; }
      }
    }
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
    if (!tkey) tkey = c.playTarget(abs, st, audioIdx, fForce).key;
    const prog = c.playProg.get(tkey) || {};
    /* T-20261229-05: 类型优先取任务登记时固定的 rec.kind (排队/准备中也能说准);
       旧记录没有 kind 时才按实际档位或 force 兜底. */
    const kind = (rec && (rec.kind === 'transcode' || rec.kind === 'remux'))
      ? rec.kind
      : (((typeof prog.tier === 'number' && prog.tier >= 2) || fForce) ? 'transcode' : 'remux');
    const word = kind === 'transcode' ? '转码' : '转封装';
    const why = (from === 'page' || from === 'chip') ? ('你在网页取消了这次的' + word)
      : from === 'nav' ? '离开播放页时自动取消(这次没按过后台)'
        : ('你在设置页取消了这次的' + word);
    const stopped = c.cancelPlayJob(abs, st, audioIdx, why, u.searchParams.get('force') === '1', from, tkey);
    const body = Object.assign({ rel, audioIdx, taskKey: tkey, kind, stopped, cancelled: stopped },
      c.playStatus(abs, st, audioIdx, { start: false, force: u.searchParams.get('force') === '1', owner }));
    if (c.req) c.req.__auditDetail = true;
    if (typeof c.adminAudit === 'function') {
      c.adminAudit({
        ip: typeof c.clientIp === 'function' ? c.clientIp(c.req) : '',
        user: c.user, via: 'content', action: 'play/cancel', target: rel,
        reason: (stopped ? 'stopped' : 'no-task') + ':' + kind, ok: true, status: 200,
      });
    }
    return c.sendJson(c.res, 200, body);
  },
};

module.exports = { route };
