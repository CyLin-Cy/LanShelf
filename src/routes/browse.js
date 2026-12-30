'use strict';

/* T-20261218-12 (Q-06): /api/browse (server directory tree for the settings page).
   Migrated from the inline branch in server.js handle() (after the global method guard).
   Only GET/HEAD reach this handler; other methods fall through to that guard and get
   405 Allow: GET, HEAD (kept by not opting in to onMethodMismatch).
   Behavior kept identical:
     - requireAdmin(req) is called for its req.__adm side effect; then
       requireLocalPage(req) || admPerm(req,'browse') else 403
       当前账号没有[显示服务器磁盘]查看权限, 请联系管理员开放;
     - path param trim; files==='1' wantFiles; hidden==='1' showHidden;
       ext lowercased split(',') trim filter non-empty;
     - empty path -> listDrives() -> 200 { path:'', parent:'', dirs:drives, files:[], truncated:false };
     - path.resolve(raw) (throw -> 400 路径不合法); !isAbsolute -> 400 需要绝对路径;
     - fsp.readdir(abs,{withFileTypes:true}) failure -> 400 `打不开:${why}` with ENOENT ->
       这个文件夹不存在, EACCES/EPERM -> 没有权限打开这个文件夹, ENOTDIR -> 这不是文件夹, else e.message||String(e);
     - entries loop max 2000 total (dirs.length + files.length >= 2000 -> truncated=true break);
       symlink stat failure skips entry; non-dir skipped when !wantFiles; ext filter (when exts
       non-empty) before stat size; files get {name, path, size} (stat fail -> 0);
       dirs: isSysDirName -> hideSys = getBrowseOpts().hideSystem && isSys;
       hid = isHiddenUnder(rootFor(full) || rootFor(abs), full);
       skip when (hideSys || hid) && !showHidden; cell {name,path} + hidden/sys flags;
     - dirs/files sorted by localeCompare('zh-CN',{numeric:true,sensitivity:'base'});
     - parent = path.dirname(abs); isRoot = parent === abs; drives = isRoot ? await listDrives() : undefined;
     - 200 { path: abs, parent: isRoot ? '' : parent, dirs, files, drives, truncated }. */

const route = {
  path: '/api/browse',
  methods: ['GET', 'HEAD'],
  auth: 'content',
  perm: null,
  note: 'settings directory tree: local page or browse perm; drives/tree listing with hidden/system filters, ext filter, 2000 entry cap',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const u = c.u;
    // [显示服务器磁盘]查看权限 browse, 默认关闭: 本机页面照旧(requireLocalPage);
    // 远程管理员开着这项时也能列目录树. 只回目录名/路径/大小, 不回文件内容.
    c.requireAdmin(req); // 只为把鉴权结果挂上 req.__adm, 供 admPerm 读
    if (!(c.requireLocalPage(req) || c.admPerm(req, 'browse'))) {
      return c.sendError(res, 403, '当前账号没有[显示服务器磁盘]查看权限, 请联系管理员开放');
    }
    const raw = String(u.searchParams.get('path') || '').trim();
    const wantFiles = u.searchParams.get('files') === '1';
    // hidden=1(2026-10-23): 设置页目录树的 [显示隐藏] 开关开着时, 这次请求放开两类过滤,
    //   并给条目注记 hidden:true(用户隐藏)/sys:true(系统目录)让前端做弱化渲染.
    //   接口要求 requireLocalPage 或 admPerm('browse') (远程管理员仅在显式开放 browse 权限时可读);
    //   /api/list(主界面)没有这个参数, 那边一个字都不动.
    const showHidden = u.searchParams.get('hidden') === '1';
    // 扩展名过滤(选 ffmpeg.exe 时用).空 = 不过滤.
    const exts = String(u.searchParams.get('ext') || '').toLowerCase()
      .split(',').map((x) => x.trim()).filter(Boolean);

    // 不传 path = 列盘符. 显示名走 listDrives(): "备份 (G:)" 这种卷标 + 盘符的写法,
    // 与 Windows 资源管理器一致. 探 A-Z 不用 wmic(新系统上已经被移除了).
    if (!raw) {
      const drives = await c.listDrives();
      return c.sendJson(res, 200, { path: '', parent: '', dirs: drives, files: [], truncated: false });
    }

    let abs;
    try { abs = c.path.resolve(raw); } catch { return c.sendError(res, 400, '路径不合法'); }
    if (!c.path.isAbsolute(abs)) return c.sendError(res, 400, '需要绝对路径');

    let ents;
    try {
      ents = await c.fsp.readdir(abs, { withFileTypes: true });
    } catch (e) {
      // 这三个错各有各的说法,直接抛 e.message 会是 "ENOENT: no such file or directory, scandir..."
      const why = e.code === 'ENOENT' ? '这个文件夹不存在'
        : e.code === 'EACCES' || e.code === 'EPERM' ? '没有权限打开这个文件夹'
        : e.code === 'ENOTDIR' ? '这不是文件夹' : (e.message || String(e));
      return c.sendError(res, 400, `打不开:${why}`);
    }

    const dirs = [];
    const files = [];
    let truncated = false;
    /* T-20261230-23 (D-22): 浏览选项每批只取一次 (内部要 statSync 配置文件), 不在每条目上重复取. */
    const hideSystem = c.getBrowseOpts().hideSystem;
    for (const d of ents) {
      if (dirs.length + files.length >= 2000) { truncated = true; break; }
      let isDir = d.isDirectory();
      // 符号链接/junction 的 Dirent 只说明"它是个链接",目标是不是目录得 stat 一次
      // (Windows 上共享文件夹经常是 junction).
      if (d.isSymbolicLink()) {
        try { isDir = (await c.fsp.stat(c.path.join(abs, d.name))).isDirectory(); } catch { continue; }
      }
      const full = c.path.join(abs, d.name);
      if (isDir) {
        // 这一格要出现在目录树里, 得先过两道"不看":
        //   1) 系统目录($RECYCLE.BIN 这类), 受全局开关控制, 默认不看;
        //   2) 所属根的隐藏名单 -- 用户自己收起来的子目录.
        // 以前这条链路完全没做过滤, 于是主界面看不到的系统目录在共享文件夹里照样列出来.
        // hidden=1 时两道都不拦, 改成注记(2026-10-23, 配合树内 [显示隐藏] 开关):
        //   注记 hidden 的语义是"它或它的祖先在隐藏名单里", 前端 [取消隐藏] 按名单里的
        //   rel 减, 祖先藏了的情况树里进不来, 实际到不了.
        /* 2026-11-22: 身份与查看偏好拆开. isSys 是目录名的客观属性, 与开关无关;
           hideSys 只是"这次要不要过滤掉它". 关掉开关时仍要发 sys:true, 前端才能标系统. */
        const isSys = c.isSysDirName(d.name);
        const hideSys = hideSystem && isSys;
        const hid = c.isHiddenUnder(c.rootFor(full) || c.rootFor(abs), full);
        if (hideSys && !showHidden) continue;
        if (hid && !showHidden) continue;
        const cell = { name: d.name, path: full };
        if (hid) cell.hidden = true;
        if (isSys) cell.sys = true;
        dirs.push(cell);
        continue;
      }
      if (!wantFiles) continue;
      const ext = c.path.extname(d.name).toLowerCase();
      if (exts.length && !exts.includes(ext)) continue;
      let size = 0;
      try { size = (await c.fsp.stat(full)).size; } catch { /* 读不到就算了,只是显示用 */ }
      files.push({ name: d.name, path: full, size });
    }
    // 按名字排:资源管理器也是这么排的,用户找一个文件夹靠的是名字不是 inode 顺序.
    const cmp = (a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
    dirs.sort(cmp);
    files.sort(cmp);
    const parent = c.path.dirname(abs);
    const isRoot = parent === abs;
    // 盘符只在**根**上给:放在每个子目录的响应里等于每次多 26 次 access,没必要.
    // 卷标有 60 秒缓存, 所以这里再列一次盘也不会多起 PowerShell.
    const drives = isRoot ? await c.listDrives() : undefined;
    return c.sendJson(res, 200, {
      path: abs,
      parent: isRoot ? '' : parent,
      dirs, files, drives, truncated,
    });
  },
};

module.exports = { route };
