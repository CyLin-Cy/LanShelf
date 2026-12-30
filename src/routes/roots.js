'use strict';

/* T-20261218-12 (Q-06): /api/roots (shared folders + overrides read/save).
   T-20261229-06 (F-05): POST 不再用入口快照整表覆盖, 改为锁内字段级合并.
   Dispatched by mainRouteTable with methods GET/POST plus onMethodMismatch: '405' so EVERY
   method reaches the handler exactly like the original branch (requireAdmin first, GET list,
   any other non-POST -> its own 405 body '只支持 GET / POST').
   Behavior:
     - requireAdmin fail -> 403 需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员);
     - GET -> 200 {folders: getRoots(), overrides: getOverrides()};
     - non-POST -> 405 只支持 GET / POST;
     - readJsonBody fail -> 400 e.message; !admPerm('roots') -> 403
       当前账号没有[共享文件夹]操作权限, 请联系管理员开放 (after reading body);
     - incoming = Array body ? body : body && body.folders; !Array -> 400 需要 { folders: [{name,path}] };
     - baseRoots/baseOv = 请求入口时读到的配置快照; wantRoots = normalizeRoots(incoming, 缺字段沿用
       入口快照的 users/hidden); 相对入口快照计算字段级 diff (增根/删根/改名/users/hidden/顺序);
     - 顶层没有 overrides 这个键 -> 覆盖表随改名迁移/随删除丢弃; 显式 {} / null 才算清空;
       显式覆盖键先按 wantRoots 校验, 不合法 400 且不写盘;
     - updateRootsCfg 锁内把 diff 合并到最新状态: 同字段当前值等于入口旧值才写入, 已被别的请求
       改成不同值 -> 409 共享文件夹清单正在被并发修改, 请重试; 已等于目标值则幂等跳过;
       删除时该根被并发改过 -> 409; 覆盖键按根路径改名映射到新名; 最终覆盖键必须落在最终根清单之下;
     - 写盘失败 -> sendCfgSaveError (500, 内存/磁盘保持旧值);
     - 200 {folders, overrides, reindexing, indexCoversRoots, indexBuilding}, 回显锁内合并后的最终状态;
       覆盖范围变化才 scheduleSearchRebuild('文件夹清单变了'). */

const CONCURRENT_MSG = '共享文件夹清单正在被并发修改, 请重试';

function normPathKey(x) {
  return String(x || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '').toLowerCase();
}

function sameList(a, b) {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function sameField(field, a, b) {
  if (field === 'name') return String(a == null ? '' : a) === String(b == null ? '' : b);
  return sameList(a, b);
}

function sameRoot(a, b) {
  if (!a || !b) return false;
  return sameField('name', a.name, b.name)
    && sameField('users', a.users, b.users)
    && sameField('hidden', a.hidden, b.hidden);
}

function sameOverride(a, b) {
  return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
}

function cloneEntry(x) {
  return JSON.parse(JSON.stringify(x));
}

const route = {
  path: '/api/roots',
  methods: ['GET', 'POST'],
  auth: 'content',
  perm: null,
  onMethodMismatch: '405',
  note: 'shared folders GET / POST save: lock-internal field-level merge, 409 on same-field conflict, overrides rename/drop/validation, rebuild scheduling',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req;
    const res = c.res;
    const adm = c.requireAdmin(req);
    if (!adm.ok) return c.sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (req.method === 'GET') {
      return c.sendJson(res, 200, { folders: c.getRoots(), overrides: c.getOverrides() });
    }
    /* A-10 (T-20261230-20): 405 带 Allow 头 (文案不变); 旧 mock 无该函数时回退. */
    if (req.method !== 'POST') return (typeof c.sendMethodNotAllowed === 'function')
      ? c.sendMethodNotAllowed(res, ['GET', 'POST']) : c.sendError(res, 405, '只支持 GET / POST');
    // 共享文件夹写入口的权限闸是 roots (默认关): 规则(overrides)/隐藏名单/改名/排序/可见用户/移除
    // 全走这一个写入口 (writeRootsFile 唯一的请求侧调用点就是这里).
    let body;
    try { body = await c.readJsonBody(req); } catch (e) { return c.sendError(res, 400, e.message); }
    // 闸在字段规范化与写盘之前 (body 已由上一行 readJsonBody 读出): 无权限时远程不改任何内存或磁盘状态.
    if (!c.admPerm(req, 'roots')) {
      return c.sendError(res, 403, '当前账号没有[共享文件夹]操作权限, 请联系管理员开放');
    }
    const incoming = Array.isArray(body) ? body : (body && body.folders);
    if (!Array.isArray(incoming)) return c.sendError(res, 400, '需要 { folders: [{name,path}] }');

    /* 入口快照是本次请求的基线. 锁内不整表覆盖, 只把相对基线的字段级 diff 合并到最新状态. */
    const baseRoots = c.getRoots();
    const baseOv = c.getOverrides();
    const hasOv = Boolean(body) && !Array.isArray(body)
      && Object.prototype.hasOwnProperty.call(body, 'overrides');
    // 缺字段 = 保留入口快照原值; 只有显式写 null / [] / {} 才算是"要清空".
    const wantRoots = c.normalizeRoots(incoming.map((it) => {
      const srcPath = (typeof it === 'string') ? it : (it && it.path);
      const prev = baseRoots.find((r) => normPathKey(r.path) === normPathKey(srcPath));
      const hasUsers = it && typeof it === 'object' && Object.prototype.hasOwnProperty.call(it, 'users');
      const hasHidden = it && typeof it === 'object' && Object.prototype.hasOwnProperty.call(it, 'hidden');
      return {
        name: (typeof it === 'string') ? undefined : (it && it.name),
        path: srcPath,
        users: hasUsers ? it.users : (prev ? prev.users : undefined),
        hidden: hasHidden ? it.hidden : (prev ? prev.hidden : undefined),
      };
    }));
    let wantOv = null;
    if (hasOv) {
      wantOv = c.normalizeOverrides(body.overrides);
      for (const k of Object.keys(wantOv)) {
        if (!c.validOverrideKey(k, wantRoots)) {
          return c.sendError(res, 400, '覆盖路径不合法(必须在某个已配置的文件夹之下,且不能为空)');
        }
      }
    }

    const baseByPath = new Map(baseRoots.map((r) => [normPathKey(r.path), r]));
    const wantByPath = new Map(wantRoots.map((r) => [normPathKey(r.path), r]));
    const changes = [];
    for (const r of baseRoots) {
      const k = normPathKey(r.path);
      if (!wantByPath.has(k)) changes.push({ type: 'del', path: k, base: r });
    }
    for (const r of wantRoots) {
      const k = normPathKey(r.path);
      const b = baseByPath.get(k);
      if (!b) { changes.push({ type: 'add', path: k, entry: r }); continue; }
      for (const f of ['name', 'users', 'hidden']) {
        if (!sameField(f, b[f], r[f])) changes.push({ type: 'set', path: k, field: f, baseVal: b[f], value: r[f] });
      }
    }
    const ovSets = [];
    const ovDels = [];
    if (hasOv) {
      for (const k of Object.keys(wantOv)) {
        const hasBase = Object.prototype.hasOwnProperty.call(baseOv, k);
        if (!hasBase || !sameOverride(baseOv[k], wantOv[k])) {
          ovSets.push({ key: k, hasBase, baseVal: baseOv[k], value: wantOv[k] });
        }
      }
      for (const k of Object.keys(baseOv)) {
        if (!Object.prototype.hasOwnProperty.call(wantOv, k)) ovDels.push({ key: k, baseVal: baseOv[k] });
      }
    }
    const baseOrder = baseRoots.map((r) => normPathKey(r.path));
    const wantOrder = wantRoots.map((r) => normPathKey(r.path));
    const orderChanged = !sameList(baseOrder, wantOrder);

    let upd;
    try {
      upd = await c.updateRootsCfg((d) => {
        const conflict = () => {
          const e = new Error(CONCURRENT_MSG);
          e.httpStatus = 409;
          e.httpMessage = CONCURRENT_MSG;
          throw e;
        };
        const liveIndex = (p) => d.folders.findIndex((r) => normPathKey(r.path) === p);
        /* 1. 根字段与增删. */
        for (const ch of changes) {
          if (ch.type === 'del') {
            const i = liveIndex(ch.path);
            if (i < 0) continue;                       // 已被并发删除: 幂等
            if (!sameRoot(d.folders[i], ch.base)) conflict();
            const removed = d.folders.splice(i, 1)[0];
            const seg = c.normRelKey(removed.name);
            if (seg) {
              for (const k of Object.keys(d.overrides)) {
                if (k.split('/')[0] === seg) delete d.overrides[k];
              }
            }
          } else if (ch.type === 'add') {
            const i = liveIndex(ch.path);
            if (i >= 0) {
              if (!sameRoot(d.folders[i], ch.entry)) conflict();
              continue;
            }
            const seg = c.normRelKey(ch.entry.name);
            if (seg && d.folders.some((r) => c.normRelKey(r.name) === seg)) conflict();
            d.folders.push(cloneEntry(ch.entry));
          } else if (ch.type === 'set') {
            const i = liveIndex(ch.path);
            if (i < 0) conflict();                     // 根已被并发删除
            const cur = d.folders[i];
            const curVal = cur[ch.field];
            if (sameField(ch.field, curVal, ch.value)) continue;   // 已是目标值: 幂等
            if (!sameField(ch.field, curVal, ch.baseVal)) conflict(); // 已被别的请求改成别的值
            if (ch.field === 'name') {
              /* T-20261230-22 (D-16): 改名也要在 updater 锁内查重, 否则两个并发请求可把不同根
                 改成同一个名字, 后续 rel/权限解析产生歧义. 大小写口径与新增根一致. */
              const seg = c.normRelKey(ch.value);
              if (seg && d.folders.some((r, idx) => idx !== i && c.normRelKey(r.name) === seg)) conflict();
              cur.name = ch.value;
            }
            else if (ch.field === 'users') {
              if (ch.value === undefined) delete cur.users;
              else cur.users = ch.value.slice();
            } else if (ch.field === 'hidden') {
              if (!Array.isArray(ch.value) || !ch.value.length) delete cur.hidden;
              else cur.hidden = ch.value.slice();
            }
          }
        }
        /* 锁内最终校验: 覆盖只改一个字段或并发新增等路径, 都不允许留下重名根. */
        const rootNames = new Set();
        for (const r of d.folders) {
          const seg = c.normRelKey(r.name);
          if (seg && rootNames.has(seg)) conflict();
          if (seg) rootNames.add(seg);
        }
        /* 2. 顺序: 只调整本请求基线内仍存在的根; 并发新增的根排在后面. */
        if (orderChanged) {
          const baseSet = new Set(baseOrder);
          const liveBase = d.folders.map((r) => normPathKey(r.path)).filter((k) => baseSet.has(k));
          const baseStill = baseOrder.filter((k) => liveIndex(k) >= 0);
          if (!sameList(liveBase, baseStill)) conflict();
          const byPath = new Map(d.folders.map((r) => [normPathKey(r.path), r]));
          const out = [];
          const used = new Set();
          for (const k of wantOrder) {
            if (byPath.has(k) && !used.has(k)) { out.push(byPath.get(k)); used.add(k); }
          }
          for (const r of d.folders) {
            const k = normPathKey(r.path);
            if (!used.has(k)) { out.push(r); used.add(k); }
          }
          d.folders = out;
        }
        /* 3. 覆盖表: 显式提交按键合并; 未提交时随改名迁移/随删除丢弃. */
        const mapOverrideKey = (k) => {
          const seg = k.split('/')[0];
          const rest = k.slice(seg.length);
          const src = baseRoots.find((r) => c.normRelKey(r.name) === seg)
            || wantRoots.find((r) => c.normRelKey(r.name) === seg);
          if (!src) return k;
          const i = liveIndex(normPathKey(src.path));
          if (i < 0) return k;
          return c.normRelKey(d.folders[i].name) + rest;
        };
        if (hasOv) {
          for (const ch of ovSets) {
            const k = mapOverrideKey(ch.key);
            const has = Object.prototype.hasOwnProperty.call(d.overrides, k);
            if (has && sameOverride(d.overrides[k], ch.value)) continue;
            if (ch.hasBase && !has) conflict();
            if (ch.hasBase && has && !sameOverride(d.overrides[k], ch.baseVal)) conflict();
            if (!ch.hasBase && has) conflict();
            d.overrides[k] = cloneEntry(ch.value);
          }
          for (const ch of ovDels) {
            const k = mapOverrideKey(ch.key);
            const has = Object.prototype.hasOwnProperty.call(d.overrides, k);
            if (!has) continue;
            if (!sameOverride(d.overrides[k], ch.baseVal)) conflict();
            delete d.overrides[k];
          }
        } else {
          const nameByPath = new Map();
          for (const r of baseRoots) nameByPath.set(normPathKey(r.path), c.normRelKey(r.name));
          const renamed = new Map();
          const liveNames = new Set();
          for (const r of d.folders) {
            const rn = c.normRelKey(r.name);
            if (!rn) continue;
            liveNames.add(rn);
            const oldName = nameByPath.get(normPathKey(r.path));
            if (oldName && oldName !== rn) renamed.set(oldName, rn);
          }
          const kept = {};
          for (const [k, v] of Object.entries(d.overrides)) {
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
          d.overrides = kept;
        }
        /* 4. 最终覆盖键必须落在最终根清单之下. */
        for (const k of Object.keys(d.overrides)) {
          if (!c.validOverrideKey(k, d.folders)) {
            const e = new Error('覆盖路径不合法(必须在某个已配置的文件夹之下,且不能为空)');
            e.httpStatus = 400;
            e.httpMessage = e.message;
            throw e;
          }
        }
      });
    } catch (e) { return c.sendCfgSaveError(res, e); }

    /* D-04: 索引 rel/key 含根显示名, 路径不变但名字变了旧索引同样失效.
       覆盖键按 (路径, 显示名) 成对构造, 顺序无关. */
    const coverOf = (list) => (list || []).map((r) => {
      const p = c.rootCmpKey(r && r.path);
      if (!p) return '';
      const n = String((r && r.name) == null ? '' : r.name).trim().toLowerCase();
      return p + '\u0001' + n;
    }).filter(Boolean).sort().join('\u0000');
    const beforeCover = coverOf(upd.before && upd.before.folders);
    const afterCover = coverOf(upd.next && upd.next.folders);
    c.log(`文件夹清单已更新:${upd.next.folders.length} 个(权限覆盖 ${Object.keys(upd.next.overrides).length} 条)`);
    // 加了/删了文件夹 -> 内置索引立刻过时.
    const reindexing = (beforeCover !== afterCover) ? c.scheduleSearchRebuild('文件夹清单变了') : false;
    return c.sendJson(res, 200, {
      folders: upd.next.folders,
      overrides: upd.next.overrides,
      reindexing,
      indexCoversRoots: c.rootsCoveredByIndex(),
      indexBuilding: !!c.getSearchRuntime().searchScan.running,
    });
  },
};

module.exports = { route };
