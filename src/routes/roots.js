'use strict';

/* T-20261218-12 (Q-06): /api/roots (shared folders + overrides read/save).
   Migrated from the inline branch in server.js handle() (before mainRouteTable dispatch,
   after content auth). Dispatched by mainRouteTable with methods GET/POST plus
   onMethodMismatch: '405' so EVERY method reaches the handler exactly like the original
   branch (requireAdmin first, GET list, any other non-POST -> its own 405 body
   '只支持 GET / POST').
   Behavior kept identical:
     - requireAdmin fail -> 403 需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员);
     - GET -> 200 {folders: getRoots(), overrides: getOverrides()};
     - non-POST -> 405 只支持 GET / POST;
     - readJsonBody fail -> 400 e.message; !admPerm('roots') -> 403
       当前账号没有[共享文件夹]操作权限, 请联系管理员开放 (after reading body);
     - incoming = Array body ? body : body && body.folders; !Array -> 400 需要 { folders: [{name,path}] };
     - normPath lowercases slashes and strips trailing slashes; diskRoots = getRoots();
       next = normalizeRoots(incoming.map(it => { srcPath = string?it:it.path;
         prev = diskRoots.find(normPath equal); hasUsers/hasHidden plain own properties;
         name = string?undefined:it.name; users/hidden keep from prev when field absent }))
       (strings: name undefined; invalid entries passed through to normalizeRoots as before);
     - hasOv = body truthy non-array with own 'overrides'; nextOv = hasOv ? normalizeOverrides(body.overrides) : getOverrides();
       when !hasOv: rename mapping old root name -> new root name by path; drop overrides whose first segment
       is no longer in liveNames; moved keys logged 文件夹"<seg>"改名了,覆盖项跟着改:<k> -> <moved>;
       dropped keys logged 文件夹"<seg>"已不在清单里,丢掉它的覆盖项:<k>;
     - each remaining override key validOverrideKey(k, next) else 400
       覆盖路径不合法(必须在某个已配置的文件夹之下,且不能为空);
     - beforeCover = getRootsLive().map(rootCmpKey).filter(Boolean).sort().join('\0');
       afterCover = next.map(rootCmpKey).filter(Boolean).sort().join('\0');
       updateRootsCfg(d => { nowCover = d.folders...; if (nowCover !== beforeCover) return {skip:true};
         d.folders = next; d.overrides = nextOv; }) errors -> sendCfgSaveError;
       upd.skipped -> 409 共享文件夹清单正在被并发修改, 请重试;
     - log 文件夹清单已更新:<N> 个(权限覆盖 <M> 条);
       reindexing = (beforeCover !== afterCover) ? scheduleSearchRebuild('文件夹清单变了') : false;
     - 200 {folders: next, overrides: nextOv, reindexing, indexCoversRoots: rootsCoveredByIndex(),
       indexBuilding: !!getSearchRuntime().searchScan.running}. */

const route = {
  path: '/api/roots',
  methods: ['GET', 'POST'],
  auth: 'content',
  perm: null,
  onMethodMismatch: '405',
  note: 'shared folders GET / POST save: overrides rename/drop/validation, concurrency-skip update, rebuild scheduling and 200 fields kept',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const adm = c.requireAdmin(req);
    if (!adm.ok) return c.sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (req.method === 'GET') {
      return c.sendJson(res, 200, { folders: c.getRoots(), overrides: c.getOverrides() });
    }
    if (req.method !== 'POST') return c.sendError(res, 405, '只支持 GET / POST');
    // 共享文件夹写入口的权限闸是 roots (默认关): 2026-10-24 C 档曾对远程一律 403,
    // 后由 14 项扩展到 [共享文件夹] 操作权限时放开 -- 见下方 admPerm 与风险说明.
    // 规则(overrides)/隐藏名单/改名/排序/可见用户/移除 全走这一个写入口(writeRootsFile
    // 唯一的请求侧调用点就是这里).
    let body;
    try { body = await c.readJsonBody(req); } catch (e) { return c.sendError(res, 400, e.message); }
    // 闸在字段规范化与写盘之前 (body 已由上一行 readJsonBody 读出): 无权限时远程不改任何内存或磁盘状态.
    // [共享文件夹]操作权限 roots 默认关闭; 开启后远程也能改, 风险由确认文案说明:
    // 加一条指向盘符根的条目 + 文件直链 = 整块磁盘可读.
    if (!c.admPerm(req, 'roots')) {
      return c.sendError(res, 403, '当前账号没有[共享文件夹]操作权限, 请联系管理员开放');
    }
    const incoming = Array.isArray(body) ? body : (body && body.folders);
    if (!Array.isArray(incoming)) return c.sendError(res, 400, '需要 { folders: [{name,path}] }');
    // 路径归一: 反斜杠统一成 /, 压掉重复与尾斜杠, 小写. 只用于回答"这条是不是磁盘上那个根",
    // 不用于显示. 注意它**不**折叠 `..` / `.`, 也不裁前后空格 -- 所以它只配用来把 incoming
    // 对上 diskRoots(下面 find 那句), 不能拿去当"路径白名单"用. 远程那道判定走另一套, 见后.
    const normPath = (x) => String(x || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '').toLowerCase();
    // 缺字段 = **保留磁盘原值**:旧版那条保存路径只发
    // name / path,要是"缺字段就补个默认值",用户每保存一次文件夹清单,权限名单和覆盖就被清空一次.
    // 只有显式写 null / [] / {} 才算是"要清空".
    const diskRoots = c.getRoots();
    const next = c.normalizeRoots(incoming.map((it) => {
      const srcPath = (typeof it === 'string') ? it : (it && it.path);
      const prev = diskRoots.find((r) => normPath(r.path) === normPath(srcPath));
      const hasUsers = it && typeof it === 'object' && Object.prototype.hasOwnProperty.call(it, 'users');
      const hasHidden = it && typeof it === 'object' && Object.prototype.hasOwnProperty.call(it, 'hidden');
      return {
        name: (typeof it === 'string') ? undefined : (it && it.name),
        path: srcPath,
        users: hasUsers ? it.users : (prev ? prev.users : undefined),
        hidden: hasHidden ? it.hidden : (prev ? prev.hidden : undefined),
      };
    }));
    // (2026-10-24 前的远程细粒度判定已删: 那时"能改已有条目, 只挡新增/换路径",
    //  判定放 normalizeRoots 之后, 拿 resolve 口径比 path 集合. C 档后远程在更早处
    //  一律 403, 这里不再有远程分支 -- 本机路径的所有解析照旧.)
    // 顶层没有 overrides 这个键 -> 整个保留磁盘原值;显式 {} / null 才算清空
    const hasOv = Boolean(body) && !Array.isArray(body)
      && Object.prototype.hasOwnProperty.call(body, 'overrides');
    let nextOv = hasOv ? c.normalizeOverrides(body.overrides) : c.getOverrides();
    // 设置页那边"改名 / 删除文件夹"也是走这条保存,而它**只发 name / path**,
    // overrides 是从磁盘原样保留下来的.保留的键必须跟着这次的改名/删除走:
    //   * 改了显示名(路径没变) -> 键的第一段(根名)换成新名,不然老键指向一个不存在的根,
    //     紧接着那道校验就会 400 -- 用户只是改个名,却连保存都点不动;
    //   * 根被删掉 -> 它的覆盖项一起丢掉,同理(留着就是下一个 400,文件夹反而删不掉).
    // 显式传进来的 overrides 不在这里处理:那是用户在权限窗口里填的,由下面那道校验负责报 400.
    if (!hasOv) {
      const nameByPath = new Map();
      for (const r of diskRoots) nameByPath.set(normPath(r.path), c.normRelKey(r.name));
      const liveNames = new Set();
      const renamed = new Map();          // 老根名 -> 新根名(同一个路径,只换了名字)
      for (const r of next) {
        const rn = c.normRelKey(r.name);
        if (!rn) continue;
        liveNames.add(rn);
        const oldName = nameByPath.get(normPath(r.path));
        if (oldName && oldName !== rn) renamed.set(oldName, rn);
      }
      const kept = {};
      for (const [k, v] of Object.entries(nextOv)) {
        const seg = k.split('/')[0];
        if (renamed.has(seg)) {
          const moved = renamed.get(seg) + k.slice(seg.length);
          c.log(`文件夹"${seg}"改名了,覆盖项跟着改:${k} -> ${moved}`);
          kept[moved] = v;
        } else if (liveNames.has(seg)) {
          kept[k] = v;
        } else {
          c.log(`文件夹"${seg}"已不在清单里,丢掉它的覆盖项:${k}`);
        }
      }
      nextOv = kept;
    }
    // key 必须在某个已配置文件夹之下,且规整后非空;不合法直接 400 并且**一个字节都不写**
    // (否则会留下一条谁也用不到的孤儿键,权限窗口还会把它当真规则渲染出来)
    for (const k of Object.keys(nextOv)) {
      if (!c.validOverrideKey(k, next)) {
        return c.sendError(res, 400, '覆盖路径不合法(必须在某个已配置的文件夹之下,且不能为空)');
      }
    }
    // 覆盖范围变没变(按**路径**比:只有改显示名或调顺序不算变,不必白扫一遍)
    const beforeCover = c.getRootsLive().map((r) => c.rootCmpKey(r.path)).filter(Boolean).sort().join('\u0000');
    const afterCover = next.map((r) => c.rootCmpKey(r.path)).filter(Boolean).sort().join('\u0000');
    let upd;
    try {
      upd = await c.updateRootsCfg((d) => {
        const nowCover = d.folders.map((r) => c.rootCmpKey(r.path)).filter(Boolean).sort().join('\u0000');
        if (nowCover !== beforeCover) return { skip: true };
        d.folders = next;
        d.overrides = nextOv;
      });
    } catch (e) { return c.sendCfgSaveError(res, e); }
    if (upd.skipped) return c.sendError(res, 409, '共享文件夹清单正在被并发修改, 请重试');
    c.log(`文件夹清单已更新:${next.length} 个(权限覆盖 ${Object.keys(nextOv).length} 条)`);
    // 加了/删了文件夹 -> 内置索引立刻过时.以前这里什么都不做,而"偏旧"判断又只看时间,
    // 于是"加完文件夹重启服务"也不会重建 -- 新加的东西一直搜不到(组合索引下 Everything
    // 正常时看不出来,一旦退回内置索引就露馅;内置索引模式则直接搜不到).
    // 引擎是"只用 Everything"时索引不参与搜索,不必花这个时间.
    const reindexing = (beforeCover !== afterCover) ? c.scheduleSearchRebuild('文件夹清单变了') : false;
    return c.sendJson(res, 200, {
      folders: next,
      // 覆盖表一并回给设置页:保存后可以直接核对"写进去的和窗口里的是不是一份"
      overrides: nextOv,
      // 设置页据此告诉用户"正在后台重建"还是"索引没变,不用重建"
      reindexing,
      indexCoversRoots: c.rootsCoveredByIndex(),
      indexBuilding: !!c.getSearchRuntime().searchScan.running,
    });
  },
};

module.exports = { route };
