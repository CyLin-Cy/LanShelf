'use strict';

/* T-20261218-12 (Q-06): /api/playcfg POST (transcoder tier / hardware probe / ffmpeg path).
   Migrated from the inline branch in server.js handle() (originally before the global method
   guard; now dispatched by mainRouteTable before that guard).
   Only POST reaches this handler; other methods keep the original fall-through (resolve()
   returns null because onMethodMismatch is not declared): GET/HEAD continue to later GET
   handling, other methods get 405 from the global method guard.
   Behavior kept identical:
     - requireAdmin fail -> 403 需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员);
     - canPlay = admPerm('play'), canFfmpeg = admPerm('ffmpegPath'); neither -> 403
       当前账号没有[视频播放]操作权限, 请联系管理员开放 (before reading the body);
     - readJsonBody fail -> 400 e.message;
     - action === 'ffmpeg' without canFfmpeg -> auditToolPath(req,'ffmpeg.path',path,false,403,'perm-denied')
       + 403 当前账号没有[FFmpeg 路径]操作权限, 请联系管理员开放;
     - any other action without canPlay -> 403 当前账号没有[视频播放]操作权限, 请联系管理员开放;
     - cfg = getThumbCfg(); all action work inside try/catch -> sendCfgSaveError(res, e);
     - transcoder: TRANSCODERS.has(want) else 400 transcoder 只能是 auto / software / hardware;
       updateThumbCfg(mutator) sets d.transcoder only when different; when changed clear hwProbe
       and log 转码器档位已改为:<label>; 200 { transcoder: want, changed, hardware };
     - probe: no ffmpeg -> 200 { probed:0, ok:0, items:[], hardware } without clearing hwProbe;
       else clear hwProbe, sequentially await hwProbeEncoder(ff, he) for HW_ENCODERS, collect
       { name, label, ok, err }, log 转码器预检完成:硬件编码可用 ok/total(labels|无), 200
       { probed, ok, items, hardware };
     - ffmpeg: empty raw -> updateThumbCfg d.ffmpeg='', resetFfmpeg(), auto = ffmpegPath(),
       log 清空 + 自动探测结果:<auto|没找到>, auditToolPath(req,'ffmpeg.path','(auto)',true,200,''),
       200 { ffmpeg:'', active: auto || '', auto: true }; inspect fail -> audit false 400 reason +
       400 这个路径用不了:<reason>; verify fail -> audit canonical false 400 reason + 400
       这个 ffmpeg 跑不起来:<reason>; success -> update d.ffmpeg=p, resetFfmpeg(),
       active = ffmpegPath() || p, log ffmpeg 路径已设为:<p>, audit true 200 '', 200
       { ffmpeg:p, active, auto:false };
     - unknown action -> 400 action 只能是 transcoder / probe / ffmpeg. */

const route = {
  path: '/api/playcfg',
  methods: ['POST'],
  auth: 'content',
  perm: null,
  note: 'transcoder tier / hardware probe / ffmpeg path; per-action play/ffmpegPath perms, body read after perms',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    if (!c.requireAdmin(req).ok) return c.sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    const canPlay = c.admPerm(req, 'play');
    const canFfmpeg = c.admPerm(req, 'ffmpegPath');
    if (!canPlay && !canFfmpeg) return c.sendError(res, 403, '当前账号没有[视频播放]操作权限, 请联系管理员开放');
    let body;
    try { body = await c.readJsonBody(req); } catch (e) { return c.sendError(res, 400, e.message); }
    const action = String((body && body.action) || '');
    if (action === 'ffmpeg') {
      if (!canFfmpeg) {
        c.auditToolPath(req, 'ffmpeg.path', String((body && body.path) || ''), false, 403, 'perm-denied');
        return c.sendError(res, 403, '当前账号没有[FFmpeg 路径]操作权限, 请联系管理员开放');
      }
    } else if (!canPlay) {
      return c.sendError(res, 403, '当前账号没有[视频播放]操作权限, 请联系管理员开放');
    }
    const cfg = c.getThumbCfg();
    try {

    // 转码器档位:auto(优先硬件) / software(坚持 libx264) / hardware(只用硬件).
    // 换了档位就把硬件预检的结论清掉:那些结论是"按上一档探出来的",留着会让新档位用错判断
    // (比如刚从 software 切回 auto,却还沿用"硬编不可用"的旧结论).
    if (action === 'transcoder') {
      const want = String((body && body.transcoder) || '').trim();
      if (!c.TRANSCODERS.has(want)) return c.sendError(res, 400, 'transcoder 只能是 auto / software / hardware');
      let changed = false;
      await c.updateThumbCfg((d) => { if (want !== d.transcoder) { d.transcoder = want; changed = true; } });
      if (changed) {
        c.hwProbe.clear();
        c.log(`转码器档位已改为:${want === 'software' ? '软件编码(libx264)' : (want === 'hardware' ? '只用硬件编码' : '自动(优先硬件)')}`);
      }
      return c.sendJson(res, 200, { transcoder: want, changed, hardware: c.ffmpegEncoderStatus() });
    }

    // 转码器档位那块"重新检测":对每个硬编现场跑一帧 lavfi 彩条,把结论报给设置页.
    // 为什么要留这个按钮:硬件能不能编只有**真跑一帧**才知道(见 hwEncoderPreflight),
    // 而那份结论是按文件族缓存的;用户换了显卡驱动,插/拔了独显之后,
    // 唯一能自救的就是把缓存清掉重探(所以这里先 hwProbe.clear()).
    // ⚠ 探针用 lavfi 现场生成,**不需要任何真实视频文件**,也不会把结论写进预检缓存.
    if (action === 'probe') {
      const ff = c.ffmpegPath();
      if (!ff) return c.sendJson(res, 200, { probed: 0, ok: 0, items: [], hardware: c.ffmpegEncoderStatus() });
      c.hwProbe.clear();
      const items = [];
      for (const he of c.HW_ENCODERS) {
        // eslint-disable-next-line no-await-in-loop -- 一个个试,顺序固定才能稳定复现
        const r = await c.hwProbeEncoder(ff, he);
        items.push({ name: he.codec, label: he.label, ok: r.ok, err: r.err });
      }
      const okLabels = items.filter((i) => i.ok).map((i) => i.label);
      c.log(`转码器预检完成:硬件编码可用 ${okLabels.length}/${items.length}(${okLabels.join(',') || '无'})`);
      return c.sendJson(res, 200, { probed: items.length, ok: okLabels.length, items, hardware: c.ffmpegEncoderStatus() });
    }

    if (action === 'ffmpeg') {
      const raw = String((body && body.path) || '').trim();
      if (!raw) {
        await c.updateThumbCfg((d) => { d.ffmpeg = ''; });
        c.resetFfmpeg();
        const auto = c.ffmpegPath();
        c.log(`ffmpeg 路径已清空,自动探测结果:${auto || '没找到'}`);
        c.auditToolPath(req, 'ffmpeg.path', '(auto)', true, 200, '');
        return c.sendJson(res, 200, { ffmpeg: '', active: auto || '', auto: true });
      }
      const ins = c.inspectFfmpegCandidate(raw, 'manual');
      if (!ins.ok) {
        c.auditToolPath(req, 'ffmpeg.path', raw, false, 400, ins.reason);
        return c.sendError(res, 400, `这个路径用不了:${ins.reason}`);
      }
      const vr = c.verifyFfmpegExe(ins.canonical);
      if (!vr.ok) {
        c.auditToolPath(req, 'ffmpeg.path', ins.canonical, false, 400, vr.reason);
        return c.sendError(res, 400, `这个 ffmpeg 跑不起来:${vr.reason}`);
      }
      const p = ins.canonical;
      await c.updateThumbCfg((d) => { d.ffmpeg = p; });
      c.resetFfmpeg();
      const active = c.ffmpegPath() || p;
      c.log(`ffmpeg 路径已设为:${p}`);
      c.auditToolPath(req, 'ffmpeg.path', p, true, 200, '');
      return c.sendJson(res, 200, { ffmpeg: p, active, auto: false });
    }

    return c.sendError(res, 400, 'action 只能是 transcoder / probe / ffmpeg');
    } catch (e) { return c.sendCfgSaveError(res, e); }
  },
};

module.exports = { route };
