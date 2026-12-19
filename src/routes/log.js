'use strict';

/* T-20261218-12 (Q-06): /api/log (runtime log viewer with incremental offset reads).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - requireAdmin fail -> 403 需要管理员才能查看运行日志;
     - remote admin without admPerm('log') -> 403 未开放[运行日志]查看权限;
     - seeRaw = viaLocal || admPerm('logRaw'); remote non-raw text goes through
       adminRedactLog, then always redactLogSecrets; offsets always computed on raw text;
     - src out|err else 400 src 只能是 out / err;
     - stat fail -> 200 { src, file: local ? file : undefined, size:0, off:0, next:0,
       text:'', rotated:false, missing:true };
     - max = clampInt(maxKB, 8, 2048, 256) * 1024; off = clampInt(off,0,MAX_SAFE_INTEGER,0)
       or max(0, size - max); off > size -> off = max(0, size - max), rotated = true;
     - len = min(max, size - off); len <= 0 -> 200 with file always included, empty text;
     - read one preceding byte when off > 0; prevIsNl = back === 0 || buf[0] === 0x0a;
       open/read failure -> 500 读日志失败:<msg>; fh always closed;
     - off mid-line (!prevIsNl) -> drop partial first line, advance off by its UTF-8 bytes;
     - next = off + utf8 bytes of remaining text; 200 with file only when local,
       redacted = !viaLocal, more = next < size. */

const route = {
  path: '/api/log',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'runtime log tail/incremental read; admin + remote log/logRaw perms; bleeding-edge raw offsets',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    const adm = c.requireAdmin(req);
    if (!adm.ok) return c.sendError(res, 403, '需要管理员才能查看运行日志');
    // [运行日志]查看权限 log 默认开, 关着时远程不给读;
    // [日志原文]查看权限 logRaw 默认关, 关着时远程仍看脱敏版, 开着时给原文.
    if (!adm.viaLocal && !c.admPerm(req, 'log')) return c.sendError(res, 403, '未开放[运行日志]查看权限');
    const seeRaw = adm.viaLocal || c.admPerm(req, 'logRaw');
    // 远程管理员看的是**脱敏后**的文本: 绝对路径抹成 ...\ , 账号相关行去掉.
    // 偏移量(off/next)一律按**原文**算 -- 脱敏会改变长度, 拿它算偏移会读重或者跳字节.
    const red = (t) => c.redactLogSecrets(seeRaw ? t : c.adminRedactLog(t));
    const src = String(u.searchParams.get('src') || 'out');
    const name = c.LOG_FILES[src];
    if (!name) return c.sendError(res, 400, 'src 只能是 out / err');
    const file = c.path.join(c.LOG_DIR, name);

    let size = 0;
    let mtime = 0;
    try {
      const st = await c.fsp.stat(file);
      size = st.size;
      mtime = st.mtimeMs;
    } catch {
      // 还没产生日志(err 桶很常见:一切正常时它就是空的)
      return c.sendJson(res, 200, { src, file: adm.viaLocal ? file : undefined, size: 0, off: 0, next: 0, text: '', rotated: false, missing: true });
    }

    const max = c.clampInt(u.searchParams.get('maxKB'), 8, 2048, 256) * 1024;
    let off = u.searchParams.has('off')
      ? c.clampInt(u.searchParams.get('off'), 0, Number.MAX_SAFE_INTEGER, 0)
      : Math.max(0, size - max);
    let rotated = false;
    // off 比文件还大 = 中途轮转了(server.out.log -> server.out.1.log).
    // 不能就这么返回空:页面会永远停在一个"读不到东西"的位置,所以从头重新给一段.
    if (off > size) { off = Math.max(0, size - max); rotated = true; }

    const len = Math.min(max, size - off);
    if (len <= 0) {
      return c.sendJson(res, 200, { src, file, size, off, next: off, text: '', rotated, mtime });
    }
    /* 多读 off 前面那 1 个字节, 用来判断 off 是否正好落在行首 (见下面那段注释).
       off === 0 时没有前一个字节, 当作行首. */
    const back = off > 0 ? 1 : 0;
    const buf = Buffer.alloc(len + back);
    let fh = null;
    try {
      fh = await c.fsp.open(file, 'r');
      await fh.read(buf, 0, len + back, off - back);
    } catch (e) {
      return c.sendError(res, 500, `读日志失败:${e.message}`);
    } finally {
      if (fh) { try { await fh.close(); } catch { /* ignore */ } }
    }
    const prevIsNl = back === 0 || buf[0] === 0x0a;
    const body = back ? buf.subarray(back) : buf;

    let text = body.toString('utf8');
    /* off 落在某一行中间时, 开头是半行; 更糟的是可能把一个汉字的三个字节劈开,
       那片会变成 U+FFFD. 丢掉这半行, 让 next 从下一个换行之后算起.

       ⚠⚠ 2026-12-12 修: 与 /api/admin/audit 同一处缺陷, 一起修.
       原来这里**无条件**丢第一行, 而增量场景 off 几乎总是正好落在行首
       (上一轮的 next 就是上一行的行尾), 于是第一条**完整记录**被当半行丢掉,
       而 next 已推进 => 永久读不回来.
       实测构造: 文件 14539 字节, off=14480 正好是最后一条记录的起始,
       读到 59 字节完整一行, 第一个换行在 58 (= 记录结尾),
       结果 text="" 而 next=14539, 整条记录消失.

       为什么运行日志一直没人报: 它一次通常拉几十几百行, 丢掉第一行只占总量的
       很小一部分, 肉眼看不出来. 审计一次往往只拉一条, 丢一条就是 100% --
       所以同一个缺陷在审计那边立刻显形, 在这边被"概率"掩盖了.
       这正是"两个地方同一形状, 只有一个报障"的典型.

       正确判据: 只有 off **确实落在行中间**时才丢 -- 也就是 off 前一个字节不是换行. */
    if (off > 0 && !prevIsNl) {
      const nl = text.indexOf('\n');
      if (nl >= 0) {
        off += Buffer.byteLength(text.slice(0, nl + 1), 'utf8');
        text = text.slice(nl + 1);
      }
    }
    const next = off + Buffer.byteLength(text, 'utf8');
    return c.sendJson(res, 200, {
      src, file: adm.viaLocal ? file : undefined, size, off, next,
      text: red(text), rotated, mtime, more: next < size, redacted: !adm.viaLocal,
    });
  },
};

module.exports = { route };
