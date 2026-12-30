'use strict';

const playOwner = require('../play-owner');

/* T-20261218-12 (Q-06): /api/play (blocking video stream/remux/transcode entry).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - rel via resolvePath 404 这个文件不在列表里,或路径越界; stat fail 404 文件不存在;
       !isFile 400 这不是文件; kindOf!==video 400 这不是视频;
     - audioIdx = clampAudioIdx(audio, await probeAudioInfo(abs, st)); force = force==='1';
       !force && rawPlayable -> serveRaw(req,res,abs, download==='1');
     - jt = playTarget(abs,st,audioIdx,force); prevRec = playJobs.get(jt.key);
       prevRec && prevRec.cancelled && retry!=='1' -> 410 prevRec.cancelled;
     - ownJob = !playJobs.has(jt.key); jrec = existing or new {startedAt,lastSeen,error:'',
       cancelled:'', rel, abs, audioIdx, force, blocking:true, kind};
       (缺 kind 的已有记录按 playReason.videoBad 或 force 补齐); jrec.lastSeen=Date.now();
       if ownJob set; heartbeat setInterval 30s (unref if available);
       res.on('close', onGone) logs when !res.writableFinished:
       `play 转封装:客户端断开,这次 <basename> 会继续转完(按用户规则不自动取消)`;
     - out = await ensurePlayable(abs,st,{key:jt.key, job:jrec, audioIdx, force});
       inner catch: msg=(e&&e.message)||''; log('play 转封装失败:', rel, msg);
       if /matches no streams|does not contain any stream/i -> forgetSubInfo(abs,st) +
       forgetAudioInfo(abs,st); if e.refused: kind='transcode', try why=playReason(abs,st,[],
       audioIdx); if !force && !why.videoBad kind='remux'; 507 (or e.status) {rel,audioIdx,ready:false,
       converting:false,kind,refused:true,refuseReason:e.refused,error:msg,needBytes:e.needBytes,
       capLimit:e.capLimit,playBytes:e.playBytes}; else status (e.status===501 ? 501 : 500)
       {error: msg||'转封装失败', ffmpeg: Boolean(ffmpegPath())};
       finally: clearInterval(heartbeat), res.removeListener('close',onGone), if ownJob and
       playJobs.get(jt.key)===jrec delete;
     - touchPlayCache(out); return serveRaw(req,res,out, download==='1');
     - outer catch: if e.refused -> sendJson(e.status||507,{rel,audioIdx,ready:false,
       converting:false,refused:true,refuseReason:e.refused,error:e.message,needBytes:e.needBytes,
       capLimit:e.capLimit,playBytes:e.playBytes}); else rethrow.
   Note: rel/audioIdx are hoisted (mutable) in this module so the outer catch's refused branch
   has defined values instead of the original block-scope orphan reference; normal paths and
   all thrown/returned results are unchanged. */

const route = {
  path: '/api/play',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'blocking play entry: raw direct or ensurePlayable with job record/heartbeat/close log, refusal mapping, touchPlayCache + serveRaw',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const user = c.user;
    let rel = '';
    let audioIdx = 0;
    try {
      rel = u.searchParams.get('rel') || '';
      const abs = c.resolvePath(rel, user);
      if (!abs) return c.sendError(res, 404, '这个文件不在列表里,或路径越界');
      let st;
      try { st = await c.fsp.stat(abs); } catch { return c.sendError(res, 404, '文件不存在'); }
      if (!st.isFile()) return c.sendError(res, 400, '这不是文件');
      if (c.kindOf(abs) !== 'video') return c.sendError(res, 400, '这不是视频');
      audioIdx = c.clampAudioIdx(u.searchParams.get('audio'), await c.probeAudioInfo(abs, st));
      // force=1 = 客户端说"这个编码我解不了,给我重编码":跳过"能直出"这一判,
      // 直接走强制重编码的那条独立键(见 playTarget 那段).
      const force = u.searchParams.get('force') === '1';
      const owner = playOwner.ownerKey(user, u.searchParams.get('cid'));
      if (!force && c.rawPlayable(abs, st, audioIdx)) return c.serveRaw(req, res, abs, u.searchParams.get('download') === '1');
      // 阻塞式等待:**全程没有任何状态轮询**,所以这一路必须自己把"还有人要"说清楚 --
      // 2026-10-17 之前这里只"顺手刷一下已存在的记录",而这条路上**从来不会有人先建记录**
      // (只有 playStatus 会建),于是三件事同时失效:
      //   ① /api/play/cancel 找不到记录 -> 回 stopped:false 且连 abort 都不做, ffmpeg 继续转;
      //   ② 客户端断开(前端 abort / 关页面)后照样转完并落缓存 -- 没人要的活儿白烧 CPU/磁盘.
      // 现在的做法:自己登记一条记录(标 blocking,转完自己收掉)+ 心跳刷 lastSeen(状态条据此看出"有人在看")
      // + 客户端一走就按"取消"处理.
      const jt = c.playTarget(abs, st, audioIdx, force);
      // ★ 取消记录还在 + 这次不是显式重试 = 不许"顺手"把这次转封装再跑一遍.
      //   这一路原来只判"表里有没有记录", 从不看那条记录是不是 cancelled; 而它交给 ensurePlayable
      //   的 token 是新建的(cancelled 恒为空, 见 ensurePlayable), 所以取消过的片照样能被一次
      //   /api/play 转完并落进缓存(2026-10-17 审计发现的旁路: 留着旧地址的标签页 / 手工敲这个 URL
      //   / 浏览器重试那次连接都能走到). retry=1 = 客户端明确"我要重开".
      //   ⚠ 只看**这次请求自己的键**(与 playStatus 的 cancelled 分支同口径): 用 findPlayJob 把另一个键
      //     也扫进来是错的 -- 例如强制重编码那一份被取消过, 之后对普通键的一次正常播放会被误判成 410
      //     (2026-10-17 transcodecheck 第 16 节抓到的: 产物明明已经转好却回 410).
      const prevRec = c.playJobs.get(jt.key);
      if (prevRec && prevRec.cancelled && u.searchParams.get('retry') !== '1') {
        return c.sendError(res, 410, prevRec.cancelled);
      }
      // 本入口不在登记任务前重复做准入: ensurePlayable 会先判断缓存命中与同键在途任务,
      // 只有确实需要新转封装时才调用 admitPlay. 准入拒绝在下方 catch 中转换为 507/503.
      const ownJob = !c.playJobs.has(jt.key);
      /* 任务类型在登记时固定, 排队时没有 playProg.tier 也能正确显示.
         已有记录若缺 kind (旧记录/另一入口先建), 这里按同一判据补齐. */
      let jobKind = '';
      if (force) jobKind = 'transcode';
      else if (ownJob || !prevRec.kind) {
        try {
          const why = c.playReason(abs, st, [], audioIdx);
          jobKind = why && why.videoBad ? 'transcode' : 'remux';
        } catch (_) {
          jobKind = '';
        }
      }
      const jrec = prevRec
        || { startedAt: Date.now(), lastSeen: Date.now(), error: '', cancelled: '', rel, abs, audioIdx, force, blocking: true, owner, kind: jobKind };
      if (!jrec.kind && jobKind) jrec.kind = jobKind;
      jrec.lastSeen = Date.now();
      if (ownJob) c.playJobs.set(jt.key, jrec);
      const heartbeat = setInterval(() => { jrec.lastSeen = Date.now(); }, 30 * 1000);
      if (heartbeat.unref) heartbeat.unref();
      // 客户端走了(res 还没写完 = 连接断了 / 用户 abort 了).
      // ★ 2026-10-17 用户规则: **任务不随"没人看"而取消** -- 只有显式取消(灯箱/状态条)能停它.
      //   所以这里只留一条日志便于排查, 不再调 cancelPlayJob(以前会取消, 也就是那条 from=gone 的死路).
      //   ⚠ 用 res 的 close + writableFinished 判,别用 req 的 close:后者在"响应正常结束"时也会触发.
      const onGone = () => {
        if (res.writableFinished) return;
        c.log(`play 转封装:客户端断开,这次 ${c.path.basename(abs)} 会继续转完(按用户规则不自动取消)`);
      };
      res.on('close', onGone);
      let out;
      try {
        out = await c.ensurePlayable(abs, st, { key: jt.key, job: jrec, audioIdx, force, owner: jrec.owner || owner });
      } catch (e) {
        const msg = (e && e.message) || '';
        c.log('play 转封装失败:', rel, msg);
        /* T-20261230-16 (M-11): 阻塞路径失败也要把原因写进任务记录 (取消优先, 不改写已取消/已失败记录),
           与后台路径一致按 TTL 保留, 后续状态查询/负缓存才能看到真实原因. */
        if (jrec && !jrec.cancelled && !jrec.error) {
          jrec.error = msg || '转封装失败';
          jrec.failedAt = Date.now();
        }
        // "这件事说明清单是错的"(ffmpeg 说没有这条流):两个探针的结论一起作废,
        // 下次 /api/fileinfo 会重新问 ffprobe -- 界面上的音轨/字幕菜单自己就修正了(见 forgetAudioInfo)
        if (/matches no streams|does not contain any stream/i.test(msg)) {
          c.forgetSubInfo(abs, st);
          c.forgetAudioInfo(abs, st);
        }
        if (e && e.refused) {
          let kind = 'transcode';
          try {
            const why = c.playReason(abs, st, [], audioIdx);
            if (!force && !why.videoBad) kind = 'remux';
          } catch { /* 未知时按转码标注 */ }
          return c.sendJson(res, e.status || 507, { rel, audioIdx, ready: false, converting: false,
            kind, refused: true, refuseReason: e.refused, error: msg, needBytes: e.needBytes,
            capLimit: e.capLimit, playBytes: e.playBytes });
        }
        return c.sendJson(res, e && e.status === 501 ? 501 : 500, { error: msg || '转封装失败', ffmpeg: Boolean(c.ffmpegPath()) });
      } finally {
        clearInterval(heartbeat);
        res.removeListener('close', onGone);
        /* T-20261230-16 (M-11): 成功时仍立刻收掉自建记录 (任务已结束, 不能永远挂着不存在的任务);
           失败/取消记录按 PLAY_JOB_TTL_MS 保留 (与 playStatus 后台任务一致), 让后续状态查询看到原因并作为负缓存. */
        if (ownJob && c.playJobs.get(jt.key) === jrec) {
          if (jrec.error || jrec.cancelled) {
            const keepMs = Number(c.PLAY_JOB_TTL_MS) > 0 ? Number(c.PLAY_JOB_TTL_MS) : 300000;
            const ttlTimer = setTimeout(() => { if (c.playJobs.get(jt.key) === jrec) c.playJobs.delete(jt.key); }, keepMs);
            if (ttlTimer && ttlTimer.unref) ttlTimer.unref();
          } else {
            c.playJobs.delete(jt.key);
          }
        }
      }
      // 真的要发这份产物了:刷一次 mtime -- 长片播放期间它就是"最近用过"的证据,
      // trimPlayCache / 自动清理按 mtime 挑最旧的那一份,不刷就会把正在看的片删掉(2026-10-17 审计提出).
      c.touchPlayCache(out);
      return c.serveRaw(req, res, out, u.searchParams.get('download') === '1');
    } catch (e) {
      if (e && e.refused) {
        return c.sendJson(res, e.status || 507, { rel, audioIdx, ready: false, converting: false,
          refused: true, refuseReason: e.refused, error: e.message, needBytes: e.needBytes,
          capLimit: e.capLimit, playBytes: e.playBytes });
      }
      throw e;
    }
  },
};

module.exports = { route };
