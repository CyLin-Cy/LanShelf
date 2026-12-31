/* T-20261218-12 (Q-06): declarative route table and first migrated route
   (/api/admin/sessions). Pure unit with injected stubs; no service, no ports.

   Usage: node test/q06routes.mjs */

import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createRouteTable } = require(path.join(ROOT, 'src', 'route-table.js'));
const { route: sessionsRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-sessions.js'));
const { route: adminSessionsRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-sessions.js'));
const { route: logoutRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-logout.js'));
const { route: sessionRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-session.js'));
const { route: statsRoute } = require(path.join(ROOT, 'src', 'routes', 'stats.js'));
const { createStatsSnapshot } = require(path.join(ROOT, 'src', 'stats-snapshot.js'));
const { route: auditClearRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-audit-clear.js'));
const { route: auditReadRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-audit-read.js'));
const { route: adminConfigRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-config.js'));
const { route: challengeRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-challenge.js'));
const { route: loginRoute } = require(path.join(ROOT, 'src', 'routes', 'admin-login.js'));
const { route: contentLogoutRoute } = require(path.join(ROOT, 'src', 'routes', 'logout.js'));
const { route: playJobsRoute } = require(path.join(ROOT, 'src', 'routes', 'play-jobs.js'));
const { route: playDoneRoute } = require(path.join(ROOT, 'src', 'routes', 'play-done.js'));
const { route: browseoptsRoute } = require(path.join(ROOT, 'src', 'routes', 'browseopts.js'));
const { route: playAckRoute } = require(path.join(ROOT, 'src', 'routes', 'play-ack.js'));
const { route: coversRoute } = require(path.join(ROOT, 'src', 'routes', 'covers.js'));
const { route: playCancelRoute } = require(path.join(ROOT, 'src', 'routes', 'play-cancel.js'));
const { route: contentLoginRoute } = require(path.join(ROOT, 'src', 'routes', 'login.js'));
const { route: syncEventsRoute } = require(path.join(ROOT, 'src', 'routes', 'sync-events.js'));
const { route: playPlanRoute } = require(path.join(ROOT, 'src', 'routes', 'play-plan.js'));
const { route: coverRoute } = require(path.join(ROOT, 'src', 'routes', 'cover.js'));
const { route: dimsRoute } = require(path.join(ROOT, 'src', 'routes', 'dims.js'));
const { route: probeRoute } = require(path.join(ROOT, 'src', 'routes', 'probe.js'));
const { route: fileinfoRoute } = require(path.join(ROOT, 'src', 'routes', 'fileinfo.js'));
const { route: thumbRoute } = require(path.join(ROOT, 'src', 'routes', 'thumb.js'));
const { route: logRoute } = require(path.join(ROOT, 'src', 'routes', 'log.js'));
const { route: playcfgRoute } = require(path.join(ROOT, 'src', 'routes', 'playcfg.js'));
const { route: searchcfgRoute } = require(path.join(ROOT, 'src', 'routes', 'searchcfg.js'));
const { route: searchcfgPostRoute } = require(path.join(ROOT, 'src', 'routes', 'searchcfg-post.js'));
const { route: subtitleRoute } = require(path.join(ROOT, 'src', 'routes', 'subtitle.js'));
const { attachSubtitleWaiter } = require(path.join(ROOT, 'src', 'subtitle-job-waiters.js'));
const { createMemoryGuard, DEFAULT_WARN_MB, DEFAULT_ACTION_MB } = require(path.join(ROOT, 'src', 'memory-guard.js'));
const { route: subtitleExtRoute } = require(path.join(ROOT, 'src', 'routes', 'subtitle-ext.js'));
const { route: subtitleExtFileRoute } = require(path.join(ROOT, 'src', 'routes', 'subtitle-ext-file.js'));
const { route: subtitleFileRoute } = require(path.join(ROOT, 'src', 'routes', 'subtitle-file.js'));
const { route: shutdownRoute } = require(path.join(ROOT, 'src', 'routes', 'shutdown.js'));
const { route: usersRoute } = require(path.join(ROOT, 'src', 'routes', 'users.js'));
const { route: browseRoute } = require(path.join(ROOT, 'src', 'routes', 'browse.js'));
const { route: configRoute } = require(path.join(ROOT, 'src', 'routes', 'config.js'));
const { route: listRoute, listEtagForBody } = require(path.join(ROOT, 'src', 'routes', 'list.js'));
const { route: searchRoute } = require(path.join(ROOT, 'src', 'routes', 'search.js'));
const playStatusMod = require(path.join(ROOT, 'src', 'routes', 'play-status.js'));
const playStatusRoute = playStatusMod.route;
const playStartRoute = playStatusMod.startRoute;
const { route: rootsRoute } = require(path.join(ROOT, 'src', 'routes', 'roots.js'));
const { route: thumbcacheRoute } = require(path.join(ROOT, 'src', 'routes', 'thumbcache.js'));
const { route: playRoute } = require(path.join(ROOT, 'src', 'routes', 'play.js'));
const { route: fileRoute } = require(path.join(ROOT, 'src', 'routes', 'file.js'));
const { route: thumbcachePostRoute } = require(path.join(ROOT, 'src', 'routes', 'thumbcache-post.js'));

let pass = 0;
let fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + ' -> ' + String(extra === undefined ? '' : extra).slice(0, 300)); }
};

/* ---------- 1. route table validation ---------- */
{
  let e1 = null, e2 = null, e3 = null;
  try { createRouteTable([{ path: '/x', methods: ['GET'], handler() {} }]); } catch (e) { e1 = e; }
  try { createRouteTable([{ path: '/api/x', methods: [], handler() {} }]); } catch (e) { e2 = e; }
  try { createRouteTable([{ path: '/api/x', methods: ['GET'] }]); } catch (e) { e3 = e; }
  ok(e1 instanceof TypeError && /\/api\//.test(e1.message), 'path 必须以 /api/ 开头 (或精确 /file)');
  ok(e2 instanceof TypeError && /methods/.test(e2.message), 'methods 不能为空');
  ok(e3 instanceof TypeError && /handler/.test(e3.message), 'handler 必填');
  let fileOk = null, badExact = null;
  try { fileOk = createRouteTable([{ path: '/file', methods: ['GET'], handler() {} }]); } catch (e) { fileOk = e; }
  try { createRouteTable([{ path: '/files', methods: ['GET'], handler() {} }]); } catch (e) { badExact = e; }
  ok(fileOk && !(fileOk instanceof Error) && fileOk.resolve('/file', 'GET') !== null, '精确非 API 路径 /file 被允许 (直出路由)');
  ok(badExact instanceof TypeError && /\/api\//.test(badExact.message), '其他非 /api/ 路径 (/files) 仍拒绝');
}

/* ---------- 2. metadata and matching ---------- */
{
  const r1 = { path: '/api/a', methods: ['GET', 'HEAD'], auth: 'admin', perm: 'sessionsView', note: 'n1', handler() {} };
  const r2 = { path: '/api/b', methods: ['POST'], auth: 'local', note: 'n2', handler() {} };
  const table = createRouteTable([r1, r2]);
  ok(table.size() === 2, 'size 反映条目数');
  const meta = table.list();
  ok(meta.length === 2 && meta[0].path === '/api/a' && meta[0].methods.join(',') === 'GET,HEAD' && meta[0].auth === 'admin' && meta[0].perm === 'sessionsView', 'list() 暴露 path/methods/auth/perm/note 元数据');
  ok(meta[1].perm === null, '未声明 perm 归一为 null');
  meta[0].methods.push('DELETE');
  ok(table.list()[0].methods.join(',') === 'GET,HEAD', 'list() 返回副本, 外部修改不影响表');
  ok(table.match('/api/a', 'GET') === r1 && table.match('/api/a', 'head') === r1, 'match 按 path + 方法 (大小写归一) 命中');
  ok(table.match('/api/a', 'POST') === null, '方法不在 methods 返回 null');
  ok(table.pathOf('/api/a') === r1 && table.pathOf('/api/a', 'POST') === r1, 'pathOf 只看 path, 供 405 分支使用');
  ok(table.allowed('/api/a').join(',') === 'GET,HEAD' && table.allowed('/api/none') === null, 'allowed() 返回方法表或 null');
  ok(table.resolve('/api/a', 'GET') === r1 && table.resolve('/api/a', 'POST') === null, 'resolve: 未声明 onMethodMismatch 的路由非匹配方法返回 null (沿用原流向)');
  const optIn = { path: '/api/c', methods: ['GET'], onMethodMismatch: '405', handler() {} };
  const table2 = createRouteTable([optIn]);
  ok(table2.resolve('/api/c', 'GET') === optIn && table2.resolve('/api/c', 'POST') === optIn, 'resolve: onMethodMismatch=405 的路由非匹配方法也交给 handler 发 405');
  ok(table2.match('/api/c', 'POST') === null, 'match 仍严格按方法返回 null');
  const rGet = { path: '/api/split', methods: ['GET', 'HEAD'], handler() {} };
  const rDelete = { path: '/api/split', methods: ['DELETE'], handler() {} };
  const rPost = { path: '/api/split', methods: ['POST', 'GET'], handler() {} };
  const split = createRouteTable([rGet, rDelete, rPost]);
  ok(split.allowed('/api/split').join(',') === 'GET,HEAD,DELETE,POST', 'D-14: allowed() 合并同路径多条目方法并按首次出现顺序去重');
  ok(split.allowed('/api/none') === null, 'D-14: 不存在的路径 allowed 仍为 null');
}

/* ---------- 3. admin sessions route metadata ---------- */
{
  ok(sessionsRoute.path === '/api/admin/sessions', '路径为 /api/admin/sessions');
  ok(sessionsRoute.methods.join(',') === 'GET,HEAD', '只允许 GET/HEAD');
  ok(sessionsRoute.auth === 'admin' && sessionsRoute.perm === 'sessionsView', 'auth=admin, perm=sessionsView');
  ok(typeof sessionsRoute.handler === 'function', 'handler 存在');
  ok(adminSessionsRoute === sessionsRoute, '模块导出同一 route 对象');
  ok(sessionsRoute.onMethodMismatch === '405', 'sessions 路由声明 onMethodMismatch=405 (非 GET 仍由 handler 发 405)');
  const table = createRouteTable([sessionsRoute]);
  ok(table.match('/api/admin/sessions', 'GET') === sessionsRoute && table.match('/api/admin/sessions', 'HEAD') === sessionsRoute, '表内 GET/HEAD 命中');
  ok(table.pathOf('/api/admin/sessions') === sessionsRoute, 'pathOf 能取到路由 (非 GET 由 handler 发 405)');
  ok(table.resolve('/api/admin/sessions', 'POST') === sessionsRoute, 'resolve: POST /api/admin/sessions 仍交 handler 发 405');
}

/* ---------- 3b. admin logout route metadata and behavior ---------- */
{
  ok(logoutRoute.path === '/api/admin/logout', 'logout 路径为 /api/admin/logout');
  ok(logoutRoute.methods.join(',') === 'POST', 'logout 只允许 POST');
  ok(logoutRoute.auth === 'admin' && logoutRoute.perm === null, 'logout auth=admin, 无单项权限');
  ok(logoutRoute.onMethodMismatch === undefined, 'logout 未声明 onMethodMismatch: 非 POST 仍不匹配直接下落');
  const table = createRouteTable([logoutRoute]);
  ok(table.match('/api/admin/logout', 'POST') === logoutRoute && table.match('/api/admin/logout', 'GET') === null, 'logout 表内仅 POST 命中');
  ok(table.resolve('/api/admin/logout', 'GET') === null, 'resolve: GET /api/admin/logout 不消费, 与原流向一致');
  const calls = { removed: [], audits: [], json: [], mna: [] };
  const ctx = (who, method) => ({
    res: {}, method, who,
    removeAdminSession: (h) => { calls.removed.push(h); },
    adminAudit: (r) => { calls.audits.push(r); },
    sendJson: (res, status, obj) => { calls.json.push([status, obj]); return true; },
    sendMethodNotAllowed: (res, allow) => { calls.mna.push(allow); return true; },
  });
  const withSess = { session: { sidHash: 'hash-z', ip: '10.0.0.5', user: 'root' }, user: 'root' };
  ok(logoutRoute.handler(ctx(withSess, 'POST')) === true && calls.removed.join(',') === 'hash-z' && calls.json.length === 1 && calls.json[0][0] === 200 && calls.json[0][1].ok === true, 'POST 且带会话: 删除会话哈希并回 200 { ok: true }', JSON.stringify(calls));
  const a = calls.audits[0];
  ok(a && a.ip === '10.0.0.5' && a.user === 'root' && a.via === 'remote' && a.action === 'admin.logout' && a.ok === true, '写 admin.logout 审计 (ip/user/via/action/ok)', JSON.stringify(a));
  const local = { viaLocal: true, user: null, session: null };
  const beforeRemoved = calls.removed.length;
  ok(logoutRoute.handler(ctx(local, 'POST')) === true && calls.removed.length === beforeRemoved && calls.audits.length === 1 && calls.json.length === 2, '无会话时只回 200, 不删会话不写审计');
  const bad = logoutRoute.handler(ctx(null, 'GET'));
  ok(bad === true && calls.mna.length === 1 && calls.mna[0].join(',') === 'POST', 'handler 遇非 POST 返回 405 + Allow: POST');
}

/* ---------- 3c. admin session DELETE route metadata and behavior ---------- */
{
  ok(sessionRoute.path === '/api/admin/session', 'session 路径为 /api/admin/session');
  ok(sessionRoute.methods.join(',') === 'DELETE', 'session 只允许 DELETE');
  ok(sessionRoute.auth === 'admin' && sessionRoute.perm === 'kickOthers / kickBatch', 'session auth=admin, 声明 kickOthers/kickBatch');
  ok(sessionRoute.onMethodMismatch === undefined, 'session 未声明 onMethodMismatch: 非 DELETE 仍不匹配直接下落');
  const table = createRouteTable([sessionRoute]);
  ok(table.resolve('/api/admin/session', 'DELETE') === sessionRoute && table.resolve('/api/admin/session', 'GET') === null, 'resolve: 仅 DELETE 消费, GET 保持原下落');

  function mk(opt) {
    const o = opt || {};
    const calls = { sent: [], err: [], removed: [], dropContent: [], dropUser: [], audit: [], logs: [], find: [], perms: [] };
    const ctx = {
      req: { headers: {} }, res: {}, who: o.who || null,
      u: new URL('http://x/api/admin/session' + (o.query || '')),
      admPerm: (req, k) => { calls.perms.push(k); return Boolean((o.perms || {})[k]); },
      SID_PUB_RE: /^[0-9a-f]{12}$/,
      findSessionByPub: (sid) => { calls.find.push(sid); return o.hit || null; },
      removeAdminSession: (h) => calls.removed.push(h),
      dropAdminSessions: (pred) => { calls.dropPred = pred; return o.dropList || []; },
      dropUserSessions: (n, why) => calls.dropUser.push([n, why]),
      dropContentSessionsFor: (n, why) => calls.dropContent.push([n, why]),
      clientIp: () => '10.0.0.9',
      adminAudit: (r) => calls.audit.push(r),
      log: (...a) => calls.logs.push(a.join(' ')),
      sendJson: (res, st, obj) => { calls.sent.push([st, obj]); return 'json'; },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
    };
    return { ctx, calls, run: () => sessionRoute.handler(ctx) };
  }

  let t = mk({ who: { viaLocal: false, user: 'root', session: { sidHash: 'self' } }, query: '?sid=not-a-sid' });
  ok(t.run() === 'err' && t.calls.err[0][0] === 400 && t.calls.err[0][1] === '会话标识不对' && t.calls.find.length === 0, 'sid 非 12 位 hex -> 400 会话标识不对');

  t = mk({ who: { viaLocal: false, user: 'root', session: { sidHash: 'self' } }, query: '?sid=abcdef123456', hit: null });
  ok(t.run() === 'json' && t.calls.sent[0][0] === 200 && t.calls.sent[0][1].missing === true && t.calls.find[0] === 'abcdef123456', 'sid 不存在 -> 200 { ok: true, missing: true } 幂等');

  t = mk({ who: { viaLocal: false, user: 'root', session: { sidHash: 'self' } }, query: '?sid=abcdef123456', hit: ['otherhash', { user: 'alice', ip: '1.2.3.4' }] });
  ok(t.run() === 'err' && t.calls.err[0][0] === 403 && t.calls.err[0][1].indexOf('没有[当前会话]操作权限') >= 0 && t.calls.removed.length === 0, '远程踢别人且无 kickOthers -> 403 不改会话');
  ok(t.calls.perms.join(',') === 'kickOthers', '权限按 kickOthers 查询');

  t = mk({ who: { viaLocal: false, user: 'root', session: { sidHash: 'self' } }, query: '?sid=abcdef123456', hit: ['otherhash', { user: 'alice', ip: '1.2.3.4' }], perms: { kickOthers: true } });
  ok(t.run() === 'json' && t.calls.removed.join(',') === 'otherhash' && t.calls.dropContent[0].join(',') === 'alice,kicked-by-session', '有权限: 删除目标会话并撤销目标内容会话');
  const a1 = t.calls.audit[0];
  ok(a1 && a1.ip === '10.0.0.9' && a1.user === 'root' && a1.via === 'remote' && a1.action === 'admin.session.kick' && a1.target === 'sid:abcdef123456' && a1.ok === true, '审计 admin.session.kick target=sid:<sid>');
  ok(t.calls.logs[0] === '已下线一个远程会话: alice(来源 1.2.3.4)', '日志 已下线一个远程会话: <user>(来源 <ip>)', t.calls.logs[0]);
  ok(t.calls.sent[0][0] === 200 && t.calls.sent[0][1].ok === true, '成功回 200 { ok: true }');

  t = mk({ who: { viaLocal: false, user: 'root', session: { sidHash: 'self' } }, query: '?others=1', dropList: [{ user: 'root' }, { user: 'alice' }] });
  ok(t.run() === 'json' && t.calls.sent[0][1].count === 2 && t.calls.dropContent.length === 2, 'others: 回 count 并撤销全部受影响账号内容会话');
  ok(t.calls.dropContent.some((x) => x[0] === 'root' && x[1] === 'kicked-batch') && t.calls.dropContent.some((x) => x[0] === 'alice' && x[1] === 'kicked-batch'), '批量撤销 reason=kicked-batch');
  ok(t.calls.audit[0].target === 'others+2' && t.calls.logs[0] === '已下线 2 个远程会话', '审计 target=others+2, 日志条数一致');
  ok(t.calls.dropPred && t.calls.dropPred({ user: 'root' }) === true && t.calls.dropPred({ user: 'bob' }) === false, 'dropAdminSessions 谓词: 远程默认只含自己名下 (无 kickBatch)');

  t = mk({ who: { viaLocal: false, user: 'root', session: { sidHash: 'self' } }, query: '?user=alice', perms: { kickOthers: true } });
  ok(t.run() === 'json' && t.calls.dropUser[0].join(',') === 'alice,kicked-by-remote-admin' && t.calls.logs[0] === '远程管理员已踢掉 alice 的会话', '远程带 kickOthers 踢指定账号');
  ok(t.calls.audit[0].target === 'alice' && t.calls.sent[0][1].ok === true, '远程踢他人审计 target=账号, 回 200');

  t = mk({ who: { viaLocal: false, user: 'root', session: { sidHash: 'self' } }, query: '?user=alice' });
  ok(t.run() === 'err' && t.calls.err[0][0] === 403 && t.calls.dropUser.length === 0, '远程无 kickOthers 踢他人 -> 403');

  t = mk({ who: { viaLocal: false, user: 'root', session: { sidHash: 'self' } }, query: '' });
  ok(t.run() === 'json' && t.calls.removed.join(',') === 'self' && t.calls.dropContent[0].join(',') === 'root,kicked-self', '远程不带参数: 删除自身会话与自身内容会话');
  ok(t.calls.audit[0].target === 'self' && t.calls.sent[0][1].ok === true, '远程踢自己审计 target=self');

  t = mk({ who: { viaLocal: true, user: null, session: null }, query: '?user=alice' });
  ok(t.run() === 'json' && t.calls.dropUser[0].join(',') === 'alice,kicked-by-local' && t.calls.logs[0] === '已踢掉 alice 的远程管理员会话', '本地带 user: 踢账号远程会话');
  ok(t.calls.audit.length === 0 && t.calls.sent[0][1].ok === true, '本地分支不写管理员审计 (与原行为一致)');

  t = mk({ who: { viaLocal: true, user: null, session: null }, query: '' });
  ok(t.run() === 'err' && t.calls.err[0][0] === 400 && t.calls.err[0][1] === '需要 ?user=<名字>', '本地无 user -> 400');
}

/* ---------- 3d. /api/stats route metadata, handler and snapshot builder ---------- */
{
  ok(statsRoute.path === '/api/stats', 'stats 路径为 /api/stats');
  ok(statsRoute.methods.join(',') === 'GET,HEAD', 'stats 只允许 GET/HEAD');
  ok(statsRoute.onMethodMismatch === '405', 'stats 声明 onMethodMismatch=405');
  ok(statsRoute.auth === 'admin' && statsRoute.perm === null, 'stats auth=admin, 无单项权限');
  const table = createRouteTable([statsRoute]);
  ok(table.match('/api/stats', 'GET') === statsRoute && table.match('/api/stats', 'HEAD') === statsRoute, 'stats 表内 GET/HEAD 命中');
  ok(table.resolve('/api/stats', 'POST') === statsRoute, 'resolve: POST /api/stats 仍交 handler 发 405');
  ok(table.resolve('/api/other', 'GET') === null, 'resolve: 其他路径不消费');

  function mkStats(method, adminOk) {
    const calls = { denied: [], mna: [], json: [], snap: 0 };
    const ctx = {
      req: { method }, res: {},
      requireAdmin: () => (adminOk ? { ok: true } : { ok: false, reason: 'denied' }),
      sendAdminDenied: (res, adm) => { calls.denied.push(adm.reason || 'denied'); return 'denied'; },
      sendMethodNotAllowed: (res, allow) => { calls.mna.push(allow); return 'mna'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      snapshot: () => { calls.snap++; return { uptime: 1, reqTotal: 2 }; },
    };
    return { calls, run: () => statsRoute.handler(ctx) };
  }
  let s = mkStats('GET', false);
  ok(s.run() === 'denied' && s.calls.denied.length === 1 && s.calls.snap === 0 && s.calls.json.length === 0, '未通过 requireAdmin -> sendAdminDenied, 不构建快照');
  s = mkStats('GET', true);
  ok(s.run() === 'json' && s.calls.snap === 1 && s.calls.json[0][0] === 200 && s.calls.json[0][1].reqTotal === 2, 'GET 通过 -> 200 + snapshot() 结果');
  s = mkStats('HEAD', true);
  ok(s.run() === 'json' && s.calls.json[0][0] === 200 && s.calls.mna.length === 0, 'HEAD 通过 -> 200');
  s = mkStats('POST', true);
  ok(s.run() === 'mna' && s.calls.mna[0].join(',') === 'GET,HEAD' && s.calls.snap === 0, 'POST -> 405 + Allow: GET, HEAD, 不构建快照');

  const map = (...n) => new Map(Array.from({ length: n }, (_, i) => [i, i]));
  let waitN = 3, activeN = 1, bytes = 1234, skip = 5, hits = 6, misses = 7, reqT = 9;
  let loaded = true, idxN = 0;
  const idxMap = { get size() { return idxN; } };
  const snap = createStatsSnapshot({
    memoryStats: () => ({ rssMB: 12.3 }), eventLoopStats: () => ({ p95Ms: 0.5 }),
    reqStatsSnapshot: () => ({ '/api/stats': 2 }), auditHealthInfo: () => ({ ok: true }),
    cacheFreeBytes: () => 999, reqTotal: () => reqT,
    listCache: () => map(1), coverCache: () => map(2), coverInFlight: () => map(3), staticCache: () => map(4),
    derivedDocs: () => map(5), realRootCache: () => map(6), dimCache: () => map(7), metaCache: () => map(8),
    fpCache: () => map(9), durCache: () => map(10), videoDimsCache: () => map(11), extSubCache: () => map(12),
    probeCache: () => map(13), trackCache: () => map(14), mkvCache: () => map(15), subInfoCache: () => map(16),
    audioInfoCache: () => map(17), playJobs: () => map(18), playProg: () => map(19), inFlight: () => map(20),
    thumbFailed: () => map(21),
    listCacheBytes: () => bytes, listCacheMaxBytes: 32, listCacheEntryMaxBytes: 4, listCacheMaxEntries: 200,
    listCacheSkipped: () => skip, listCacheHits: () => hits, listCacheMisses: () => misses,
    searchIdxLoaded: () => loaded, searchIdx: () => idxMap, searchScan: () => ({ hitLimit: false, limitUsed: 0 }),
    syncClients: () => map(2),
    getPlayWaiting: () => waitN, getPlayActive: () => activeN,
  });
  idxN = 77;
  const out = snap();
  ok(typeof out.uptime === 'number' && typeof out.rss === 'number', 'snapshot: uptime/rss 为数字');
  ok(out.memory.rssMB === 12.3 && out.eventLoop.p95Ms === 0.5 && out.reqTotal === 9 && out.audit.ok === true, 'snapshot: memory/eventLoop/reqTotal/audit 来自注入函数');
  ok(out.requestsPerMin['/api/stats'] === 2, 'snapshot: requestsPerMin 透传');
  ok(out.caches.listCache === 1 && out.caches.coverCache === 2 && out.caches.derivedDoc === 5 && out.caches.playJobs === 18 && out.caches.inFlight === 20 && out.caches.thumbFailed === 21, 'snapshot: caches 各 Map size 映射正确', JSON.stringify(out.caches));
  ok(Object.keys(out.caches).length === 21, 'snapshot: caches 保持 21 个字段');
  ok(out.cacheBytes.listCache === 1234 && out.cacheBytes.listCacheMax === 32 && out.cacheBytes.listCacheEntryMax === 4 && out.cacheBytes.listCacheSkipped === 5 && out.cacheBytes.listCacheHits === 6 && out.cacheBytes.listCacheMisses === 7, 'snapshot: cacheBytes 字段与 getter 一致');
  ok(out.search.loaded === true && out.search.entries === 77 && out.search.hitLimit === false && out.search.scanLimit === 0, 'snapshot: search 字段正确');
  ok(out.limits.listCacheEntries === 200 && out.limits.listCacheBytes === 32 && out.limits.listCacheEntryBytes === 4, 'snapshot: limits 字段正确');
  ok(out.syncClients === 2 && out.playQueue.queued === 3 && out.playQueue.active === 1 && out.diskFree === 999, 'snapshot: syncClients/playQueue/diskFree 正确');
  bytes = 4321; hits = 8; reqT = 10; waitN = 0; loaded = false;
  const out2 = snap();
  ok(out2.cacheBytes.listCache === 4321 && out2.cacheBytes.listCacheHits === 8 && out2.reqTotal === 10 && out2.playQueue.queued === 0 && out2.search.loaded === false, 'snapshot: 每次调用重新读取可变状态 (getter 生效)');
}

/* ---------- 3e. /api/admin/audit DELETE (clear) route metadata and behavior ---------- */
{
  ok(auditClearRoute.path === '/api/admin/audit', 'audit clear 路径为 /api/admin/audit');
  ok(auditClearRoute.methods.join(',') === 'DELETE', 'audit clear 只声明 DELETE');
  ok(auditClearRoute.auth === 'admin' && auditClearRoute.perm === 'auditDel', 'audit clear auth=admin, perm=auditDel');
  ok(auditClearRoute.onMethodMismatch === undefined, 'audit clear 未声明 onMethodMismatch: GET 不消费, 仍走原内联分支');
  const getAudit = { path: '/api/admin/audit', methods: ['GET', 'HEAD'], handler() {} };
  const table = createRouteTable([auditClearRoute, getAudit]);
  ok(table.match('/api/admin/audit', 'DELETE') === auditClearRoute, '同路径多方法: DELETE 命中 audit clear');
  ok(table.match('/api/admin/audit', 'GET') === getAudit && table.match('/api/admin/audit', 'HEAD') === getAudit, '同路径多方法: GET/HEAD 继续匹配后续条目');
  ok(table.match('/api/admin/audit', 'POST') === null, '同路径多方法: 未声明方法返回 null');
  const only = createRouteTable([auditClearRoute]);
  ok(only.resolve('/api/admin/audit', 'DELETE') === auditClearRoute && only.resolve('/api/admin/audit', 'GET') === null, 'resolve: 仅 DELETE 命中, GET 保持下落');

  function mkAudit(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], logs: [], diags: [], audits: [], trunc: [] };
    const health = { writeFails: 0, lastError: '', lastFailAt: 0 };
    const ctx = {
      req: {}, res: {}, who: o.who || { viaLocal: false, user: 'root' },
      admPerm: (req, k) => { calls.perm = k; return !!o.perm; },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      log: (...a) => calls.logs.push(a.join(' ')),
      diag: (...a) => calls.diags.push(a.join(' ')),
      fsp: { truncate: async (file, len) => { calls.trunc.push([file, len]); if (o.truncErr) throw o.truncErr; } },
      ADMIN_AUDIT_FILE: 'X:\\audit.log',
      auditHealth: health,
      cleanLogText: (v, max) => String(v).slice(0, max || 1000),
      clientIp: () => '10.0.0.7',
      adminAuditStrict: (r) => { calls.audits.push(r); return o.strictOk !== false; },
    };
    return { ctx, calls, health, run: () => auditClearRoute.handler(ctx) };
  }

  let t = mkAudit({ perm: false, who: { viaLocal: false, user: 'root' } });
  ok(await t.run() === 'err' && t.calls.err[0][0] === 403 && t.calls.err[0][1] === '删除审计未开放(需要[管理审计]删除权限)' && t.calls.trunc.length === 0, '远程无 auditDel -> 403 文案与原行为一致');
  ok(t.calls.perm === 'auditDel', '权限按 auditDel 查询');
  t = mkAudit({ perm: false, who: { viaLocal: true, user: null } });
  ok(await t.run() === 'err' && t.calls.err[0][0] === 403 && t.calls.err[0][1] === '删除审计失败', '本地无 auditDel -> 403 文案 删除审计失败');

  t = mkAudit({ perm: true });
  ok(await t.run() === 'json' && t.calls.trunc[0][0] === 'X:\\audit.log' && t.calls.trunc[0][1] === 0, '有权限: truncate 审计文件到 0');
  ok(t.calls.audits.length === 1 && t.calls.audits[0].ip === '10.0.0.7' && t.calls.audits[0].user === 'root' && t.calls.audits[0].via === 'remote' && t.calls.audits[0].action === 'admin.audit.clear' && t.calls.audits[0].ok === true, '严格审计记录 admin.audit.clear (ip/user/via/action/ok)');
  ok(t.calls.logs[0] === '管理审计已清空(留一条删除记录)' && t.calls.json[0][0] === 200 && t.calls.json[0][1].ok === true, '成功日志与 200 { ok: true }');
  ok(t.health.writeFails === 0, '成功不累计失败计数');

  const enoent = Object.assign(new Error('no file'), { code: 'ENOENT' });
  t = mkAudit({ perm: true, truncErr: enoent });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 200 && t.health.writeFails === 0 && t.calls.err.length === 0, 'ENOENT 视为幂等成功, 不累计失败');

  const eacces = Object.assign(new Error('denied'), { code: 'EACCES' });
  t = mkAudit({ perm: true, truncErr: eacces });
  ok(await t.run() === 'err' && t.calls.err[0][0] === 500 && t.calls.err[0][1] === '删除审计失败: denied', '非 ENOENT 截断失败 -> 500 删除审计失败: <msg>');
  ok(t.health.writeFails === 1 && t.health.lastError === 'denied' && t.health.lastFailAt > 0, '截断失败累计 writeFails/lastError/lastFailAt');
  ok(t.calls.diags[0] === 'audit truncate failed errno=EACCES', '截断失败写 diag errno');
  ok(t.calls.audits.length === 0, '截断失败不写 admin.audit.clear 审计');

  t = mkAudit({ perm: true, strictOk: false });
  ok(await t.run() === 'err' && t.calls.err[0][0] === 500 && t.calls.err[0][1] === '删除审计后写入删除记录失败: 未知错误', '严格审计写失败 -> 500 (lastError 为空时用 未知错误)');
  ok(t.calls.logs.length === 0, '严格审计失败不写成功日志');
}

/* ---------- 3f. public SCRAM routes: /api/admin/challenge and /api/admin/login ---------- */
{
  ok(challengeRoute.path === '/api/admin/challenge' && challengeRoute.methods.join(',') === 'POST' && challengeRoute.auth === 'public' && challengeRoute.perm === null, 'challenge 元数据: POST, auth public, 无 perm');
  ok(loginRoute.path === '/api/admin/login' && loginRoute.methods.join(',') === 'POST' && loginRoute.auth === 'public' && loginRoute.perm === null, 'login 元数据: POST, auth public, 无 perm');
  ok(challengeRoute.onMethodMismatch === undefined && loginRoute.onMethodMismatch === undefined, '公开两步未声明 onMethodMismatch (非 POST 保持下落)');
  const table = createRouteTable([challengeRoute, loginRoute]);
  ok(table.match('/api/admin/challenge', 'POST') === challengeRoute && table.match('/api/admin/login', 'POST') === loginRoute, '公开表: POST 分别命中');
  ok(table.match('/api/admin/challenge', 'GET') === null && table.resolve('/api/admin/login', 'GET') === null, '公开表: GET 不消费');

  function mkCh(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], denied: [], audits: [], challenge: [], headers: {}, waits: [] };
    const ctx = {
      req: {}, res: { setHeader: (k, v) => { calls.headers[k] = v; } },
      readJsonBody: async () => { if (o.bodyErr) throw new Error(o.bodyErr); return o.body || { user: 'alice' }; },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendAdminDenied: (res, why) => { calls.denied.push(why); return 'denied'; },
      evaluateSource: () => o.src || { hostAllowed: true, explicitCrossSite: false },
      isTrustedLocalSource: () => !!o.local,
      normAdminName: (v) => String(v == null ? '' : v).trim(),
      ADMIN_NAME_MAX: 64,
      adminWaitMs: (req, user) => { calls.waits.push(user); return o.wait || 0; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      getAdminCfg: () => ({ remoteEnabled: o.remoteEnabled !== false }),
      adminChallenge: (user, req) => { calls.challenge.push(user); return o.result || { status: 200, body: { nonce: 'n1', salt: 's1' } }; },
      adminAudit: (r) => { calls.audits.push(r); },
      clientIp: () => '10.0.0.3',
    };
    return { ctx, calls, run: () => challengeRoute.handler(ctx) };
  }
  let t = mkCh({ bodyErr: 'bad json' });
  ok(await t.run() === 'err' && t.calls.err[0].join(',') === '400,bad json', 'challenge: 解析 body 失败 -> 400 <message>');
  t = mkCh({ src: { hostAllowed: true, explicitCrossSite: true } });
  ok(await t.run() === 'denied' && t.calls.denied[0].reason === 'denied' && t.calls.challenge.length === 0, 'challenge: 跨站 -> denied, 不发起挑战');
  t = mkCh({ wait: 2500 });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 429 && t.calls.json[0][1].code === 'wait' && t.calls.json[0][1].error === '尝试过于频繁,请等 3 秒', 'challenge: 等待中 -> 429 wait 文案向上取整秒');
  t = mkCh({ remoteEnabled: false, local: false });
  ok(await t.run() === 'denied' && t.calls.denied[0].reason === 'remote-off' && t.calls.challenge.length === 0, 'challenge: 远程关闭且非本机 -> denied remote-off');
  t = mkCh({ remoteEnabled: false, local: true });
  ok(await t.run() === 'json' && t.calls.challenge[0] === 'alice' && t.calls.json[0][0] === 200 && t.calls.json[0][1].nonce === 'n1', 'challenge: 本机可信即使远程关闭也放行并回挑战');
  const ca = t.calls.audits[0];
  ok(ca && ca.ip === '10.0.0.3' && ca.user === 'alice' && ca.via === 'local' && ca.action === 'admin.challenge' && ca.ok === true, 'challenge: 审计 admin.challenge (via local, ok true)');
  t = mkCh({ result: { status: 429, body: { error: 'busy' } } });
  ok(await t.run() === 'json' && t.calls.headers['Retry-After'] === '60' && t.calls.json[0][0] === 429 && t.calls.audits[0].ok === false, 'challenge: 429 结果设置 Retry-After: 60 并审计 ok false');
  t = mkCh({ body: { user: '  alice  ' } });
  ok(await t.run() === 'json' && t.calls.waits[0] === 'alice' && t.calls.challenge[0] === 'alice' && t.calls.audits[0].user === 'alice',
    'challenge: 用户名 trim 后传给限速/挑战/审计', JSON.stringify({ wait: t.calls.waits[0], ch: t.calls.challenge[0], audit: t.calls.audits[0].user }));
  const overCh = 'a'.repeat(80);
  t = mkCh({ body: { user: '  ' + overCh + '  ' }, result: { status: 400, body: { error: '用户名过长' } } });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 400 && t.calls.challenge[0] === overCh && t.calls.audits[0].user === 'a'.repeat(64) && t.calls.audits[0].ok === false,
    'challenge: 超长用户名原样交给 adminChallenge 判定, 审计 user 截断到 64', JSON.stringify(t.calls.audits[0]));

  function mkLg(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], denied: [], audits: [], notes: [], clears: [], sessions: [], logs: [], waits: [], verifyUsers: [] };
    const ctx = {
      req: {}, res: {},
      readJsonBody: async () => o.body || { user: 'root' },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendAdminDenied: (res, why) => { calls.denied.push(why); return 'denied'; },
      evaluateSource: () => o.src || { hostAllowed: true, explicitCrossSite: false },
      isTrustedLocalSource: () => !!o.local,
      normAdminName: (v) => String(v == null ? '' : v).trim(),
      ADMIN_NAME_MAX: 64,
      adminWaitMs: (req, user) => { calls.waits.push(user); return o.wait || 0; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      getAdminCfg: () => ({ remoteEnabled: o.remoteEnabled !== false }),
      adminLoginVerify: (b) => { calls.verifyUsers.push(b && b.user); return o.verify || { ok: false, code: 'bad-proof' }; },
      noteAdminFail: (req, user) => { calls.notes.push(user); return o.noteResult; },
      clearAdminFail: (req, user) => { calls.clears.push(user); },
      adminAudit: (r) => { calls.audits.push(r); },
      createAdminSession: (rec, req) => {
        calls.sessions.push(rec && rec.name);
        const idleMs = o.idleMs === undefined ? 1800000 : o.idleMs;
        const maxMs = o.maxMs === undefined ? 36000000 : o.maxMs;
        return { sid: 'sid-1', s: { user: 'root', role: 'admin', ip: '10.0.0.3', ua: 'UA/1', created: 1000, idleMs, maxMs } };
      },
      log: (...a) => calls.logs.push(a.join(' ')),
      clientIp: () => '10.0.0.3',
    };
    return { ctx, calls, run: () => loginRoute.handler(ctx) };
  }
  t = mkLg({ src: { hostAllowed: false, explicitCrossSite: false } });
  ok(await t.run() === 'denied' && t.calls.denied[0].reason === 'denied' && t.calls.sessions.length === 0, 'login: 非法 Host -> denied');
  t = mkLg({ wait: 1000 });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 429 && t.calls.json[0][1].code === 'wait', 'login: 等待中 -> 429 wait');
  t = mkLg({ remoteEnabled: false, local: false });
  ok(await t.run() === 'denied' && t.calls.denied[0].reason === 'remote-off', 'login: 远程关闭且非本机 -> remote-off');
  t = mkLg({ verify: { ok: false, code: 'bad-proof' } });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 401 && t.calls.json[0][1].code === 'login-failed' && t.calls.json[0][1].error === '用户名或密码不正确,或这个账号不是管理员', 'login: 校验失败 -> 401 统一文案');
  ok(t.calls.notes.join(',') === 'root' && t.calls.clears.length === 0 && t.calls.sessions.length === 0, 'login: 失败记 noteAdminFail, 不清失败计数, 不建会话');
  ok(t.calls.audits[0].ok === false && t.calls.audits[0].reason === 'bad-proof' && t.calls.audits[0].action === 'admin.login', 'login: 失败审计 ok false + reason');
  t = mkLg({ verify: { ok: false, code: 'bad-proof' }, noteResult: false });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 429 && t.calls.json[0][1].code === 'wait' && t.calls.audits.length === 1 && t.calls.audits[0].ok === false && t.calls.sessions.length === 0, 'login (A-09): 退避表满 noteAdminFail 返回 false -> 429 wait 且仍写失败审计, 不建会话', JSON.stringify(t.calls.json));
  t = mkLg({ verify: { ok: false, code: 'bad-proof' }, noteResult: true });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 401 && t.calls.json[0][1].code === 'login-failed', 'login (A-09): noteAdminFail 返回 true -> 保持 401 统一文案');
  t = mkLg({ body: { user: '  root  ' } });
  ok(await t.run() === 'json' && t.calls.waits[0] === 'root' && t.calls.verifyUsers[0] === 'root' && t.calls.notes.join(',') === 'root' && t.calls.audits[0].user === 'root',
    'login: 用户名 trim 后传给限速/校验/noteAdminFail/审计', JSON.stringify({ wait: t.calls.waits[0], verify: t.calls.verifyUsers[0], notes: t.calls.notes, audit: t.calls.audits[0].user }));
  t = mkLg({ body: { user: '   ' }, verify: { ok: false, code: 'bad-request' } });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 401 && t.calls.notes.length === 1 && t.calls.notes[0] === '' && t.calls.audits[0].user === '',
    'login: 空名 bad-request 仍调用 noteAdminFail (空串) 并回 401 通用失败');
  const overLg = 'b'.repeat(80);
  t = mkLg({ body: { user: '  ' + overLg + '  ' }, verify: { ok: false, code: 'bad-request' } });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 401 && t.calls.json[0][1].code === 'login-failed' && t.calls.notes.length === 0,
    'login: 超长用户名 bad-request -> 401 通用失败且不调 noteAdminFail');
  ok(t.calls.audits[0].user === 'b'.repeat(64) && t.calls.audits[0].reason === 'bad-request' && t.calls.audits[0].ok === false,
    'login: 超长用户名审计 user 截断到 64, reason/ok 保留', JSON.stringify(t.calls.audits[0]));

  t = mkLg({ verify: { ok: true, rec: { name: 'root' }, serverSig: 'sig-1' } });
  ok(await t.run() === 'json' && t.calls.clears.join(',') === 'root' && t.calls.sessions.join(',') === 'root', 'login: 成功清失败计数并创建会话');
  ok(t.calls.audits[0].ok === true && t.calls.audits[0].target === 'UA/1' && t.calls.audits[0].ip === '10.0.0.3', 'login: 成功审计 ok true target=ua');
  const lj = t.calls.json[0][1];
  ok(t.calls.json[0][0] === 200 && lj.sid === 'sid-1' && lj.serverSig === 'sig-1' && lj.user === 'root' && lj.role === 'admin' && lj.idleMinutes === 30 && lj.maxMinutes === 600 && lj.expiresAt === 36001000, 'login: 200 回包字段齐全 (idle/max/expiresAt)', JSON.stringify(lj));
  ok(t.calls.logs[0] === '远程管理员已登录:root(来源 10.0.0.3, 空闲 30 分钟 / 绝对 600 分钟)', 'login: 日志含来源/空闲/绝对时长', t.calls.logs[0]);
  t = mkLg({ verify: { ok: true, rec: { name: 'root' }, serverSig: 'sig-2' }, idleMs: Infinity, maxMs: Infinity });
  const lj2 = (await t.run(), t.calls.json[0][1]);
  ok(lj2.idleMinutes === null && lj2.maxMinutes === null && lj2.expiresAt === null, 'login: Infinity 时限回 null 而非 Infinity', JSON.stringify(lj2));
  ok(t.calls.logs[0].indexOf('不限') >= 0 && t.calls.logs[0].indexOf('Infinity') < 0 && t.calls.logs[0].indexOf('NaN') < 0, 'login: Infinity 时限日志写 不限', t.calls.logs[0]);
}

/* ---------- 3g. /api/admin/audit GET/HEAD (incremental reader) route ---------- */
{
  ok(auditReadRoute.path === '/api/admin/audit' && auditReadRoute.methods.join(',') === 'GET,HEAD', 'audit read: 路径与 GET/HEAD 方法');
  ok(auditReadRoute.onMethodMismatch === '405' && auditReadRoute.auth === 'admin' && auditReadRoute.perm === 'audit', 'audit read: opt-in 405, auth admin, perm audit');
  const table = createRouteTable([auditClearRoute, auditReadRoute]);
  ok(table.resolve('/api/admin/audit', 'DELETE') === auditClearRoute, '同路径组合: DELETE 命中 audit clear');
  ok(table.resolve('/api/admin/audit', 'GET') === auditReadRoute && table.resolve('/api/admin/audit', 'HEAD') === auditReadRoute, '同路径组合: GET/HEAD 命中 audit read');
  ok(table.resolve('/api/admin/audit', 'POST') === auditReadRoute && table.match('/api/admin/audit', 'POST') === null, '同路径组合: POST 由 opt-in 的 read 路由处理 (发 405)');

  function mkRead(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], mna: [], opened: [] };
    const content = o.content === undefined ? '' : o.content;
    const srcBuf = Buffer.from(content, 'utf8');
    const ctx = {
      req: {}, res: {}, method: o.method || 'GET',
      u: new URL('http://x/api/admin/audit' + (o.query || '')),
      admPerm: (req, k) => { calls.perm = k; return o.perm !== false; },
      sendMethodNotAllowed: (res, allow) => { calls.mna.push(allow); return 'mna'; },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      fsp: {
        stat: async () => { if (o.statErr) throw o.statErr; return { size: o.size !== undefined ? o.size : srcBuf.length }; },
        open: async (file) => {
          calls.opened.push(file);
          return {
            read: async (buf, off, len, pos) => { const n = Math.max(0, Math.min(len, srcBuf.length - pos)); srcBuf.copy(buf, off, pos, pos + n); return { bytesRead: n }; },
            close: async () => {},
          };
        },
      },
      ADMIN_AUDIT_FILE: 'X:\\audit.log',
      auditHealthInfo: () => ({ ok: true }),
      clampInt: (v, min, max, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), min), max) : dflt; },
      auditFmt: (ob) => 'LINE:' + ob.id,
      redactLogSecrets: (s) => s,
      cleanLogText: (s, m) => String(s).slice(0, m || 1000),
    };
    return { calls, run: () => auditReadRoute.handler(ctx) };
  }

  let t = mkRead({ method: 'POST' });
  ok(await t.run() === 'mna' && t.calls.mna[0].join(',') === 'GET,HEAD,DELETE' && t.calls.opened.length === 0, 'audit read: 非 GET -> 405 + Allow: GET, HEAD, DELETE');
  t = mkRead({ perm: false });
  ok(await t.run() === 'err' && t.calls.err[0][0] === 403 && t.calls.err[0][1] === '未开放[管理审计]查看权限' && t.calls.perm === 'audit' && t.calls.json.length === 0, 'audit read: 无 audit 权限 -> 403 且不读文件状态');

  t = mkRead({ statErr: Object.assign(new Error('missing'), { code: 'ENOENT' }) });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 200 && t.calls.json[0][1].missing === true && t.calls.json[0][1].size === 0 && t.calls.json[0][1].text === '' && t.calls.json[0][1].audit.ok === true, 'audit read: 文件不存在 -> 200 missing:true');

  const two = '{"id":1}\n{"id":2}\n';
  t = mkRead({ content: two });
  let j = (await t.run(), t.calls.json[0][1]);
  ok(t.calls.opened[0] === 'X:\\audit.log' && j.size === Buffer.byteLength(two) && j.off === 0 && j.next === j.size && j.text === 'LINE:1\nLINE:2\n' && j.rotated === false && j.more === false, 'audit read: 全量读取两行 JSONL -> auditFmt 结果 + next=size + more false', JSON.stringify(j));

  const partial = '{"id":1}\n{"id":2';
  t = mkRead({ content: partial });
  j = (await t.run(), t.calls.json[0][1]);
  ok(j.text === 'LINE:1\n' && j.next === Buffer.byteLength('{"id":1}\n') && j.more === true && j.next < j.size, 'audit read: 末尾半行不消费, next 停在完整行尾, more true', JSON.stringify(j));

  t = mkRead({ content: two, query: '?off=4' });
  j = (await t.run(), t.calls.json[0][1]);
  ok(j.text === 'LINE:2\n' && j.off === 9 && j.next === j.size && j.more === false, 'audit read: off 落在行中间 -> 丢弃半行并推进 off 到下一行首', JSON.stringify(j));

  t = mkRead({ content: two, query: '?off=9999' });
  j = (await t.run(), t.calls.json[0][1]);
  ok(j.rotated === true && j.off === 0 && j.text === 'LINE:1\nLINE:2\n' && j.next === j.size, 'audit read: off > size -> rotated 从头给一段', JSON.stringify(j));

  t = mkRead({ content: two, query: '?off=' + Buffer.byteLength(two) });
  j = (await t.run(), t.calls.json[0][1]);
  ok(j.text === '' && j.next === j.size && j.off === j.size && j.rotated === false && j.more === undefined, 'audit read: off=size -> 空增量 200 (与原分支一致无 more 键)', JSON.stringify(j));
}

/* ---------- 3h. logout + play jobs/done routes and wildcard method support ---------- */
{
  const wild = { path: '/api/wild', methods: ['*'], auth: 'content', perm: null, handler() {} };
  const wt = createRouteTable([wild]);
  ok(['GET', 'POST', 'DELETE', 'PATCH', 'HEAD'].every((m) => wt.match('/api/wild', m) === wild), 'methods [*] 通配: 任意方法命中');
  ok(wt.resolve('/api/wild', 'POST') === wild && wt.list()[0].methods.join(',') === '*', 'methods [*] 通配: resolve 与元数据一致');

  ok(contentLogoutRoute.path === '/api/logout' && contentLogoutRoute.methods.join(',') === 'POST' && contentLogoutRoute.auth === 'public' && contentLogoutRoute.perm === null, 'logout 元数据: POST, auth public, 无 perm');
  ok(contentLogoutRoute.onMethodMismatch === undefined, 'logout 未声明 onMethodMismatch: 非 POST 保持下落');
  const lt = createRouteTable([contentLogoutRoute]);
  ok(lt.match('/api/logout', 'POST') === contentLogoutRoute && lt.resolve('/api/logout', 'GET') === null, 'logout 表: 仅 POST 命中, GET 不消费');
  function mkLgOut(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], dropped: [], headers: {}, audits: [], order: [] };
    const ctx = {
      req: {}, res: { setHeader: (k, v) => { calls.headers[k] = v; } },
      evaluateSource: () => ({ hostAllowed: o.hostAllowed !== false, explicitCrossSite: !!o.crossSite }),
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      contentSessionFrom: (req) => {
        calls.order.push('session');
        return o.session === undefined ? { user: 'alice' } : o.session;
      },
      dropContentSession: (req) => { calls.dropped.push(1); calls.order.push('drop'); },
      adminAudit: (r) => { calls.audits.push(r); calls.order.push('audit'); },
      clientIp: () => '10.0.0.8',
      CONTENT_COOKIE: 'fb-sid',
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
    };
    return { calls, run: () => contentLogoutRoute.handler(ctx) };
  }
  let l = mkLgOut({ hostAllowed: false });
  ok(l.run() === 'err' && l.calls.err[0][0] === 403 && l.calls.err[0][1] === '请求来源不受信任' && l.calls.dropped.length === 0 && l.calls.audits.length === 0, 'logout: 非法 Host -> 403 请求来源不受信任, 不删会话不写审计');
  l = mkLgOut({ crossSite: true });
  ok(l.run() === 'err' && l.calls.err[0][0] === 403 && l.calls.dropped.length === 0 && l.calls.audits.length === 0, 'logout: 跨站 -> 403, 不删会话不写审计');
  l = mkLgOut({});
  ok(l.run() === 'json' && l.calls.dropped.length === 1 && l.calls.headers['Set-Cookie'] === 'fb-sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' && l.calls.json[0][0] === 200 && l.calls.json[0][1].ok === true, 'logout: 同源 -> 删内容会话, 清 fb-sid cookie, 200 { ok: true }', JSON.stringify(l.calls));
  const lo = l.calls.audits[0];
  ok(l.calls.audits.length === 1 && lo && lo.action === 'logout' && lo.target === 'alice' && lo.user === 'alice' && lo.via === 'content' && lo.ok === true && lo.status === 200 && lo.ip === '10.0.0.8', 'logout: 成功写 adminAudit logout target=<当前内容会话 user>, ok/status/ip/via 正确', JSON.stringify(lo));
  ok(l.calls.order.join(',') === 'session,drop,audit', 'logout: 先读取内容会话 user 再 dropContentSession, 最后写审计', l.calls.order.join(','));
  l = mkLgOut({ session: null });
  const lo2 = (l.run() === 'json', l.calls.audits[0]);
  ok(l.calls.dropped.length === 1 && l.calls.audits.length === 1 && lo2 && lo2.action === 'logout' && lo2.target === '' && lo2.user === '' && lo2.ok === true, 'logout: 无内容会话也写一条 logout 审计, target/user 为空串', JSON.stringify(lo2));

  ok(playJobsRoute.path === '/api/play/jobs' && playJobsRoute.methods.join(',') === '*' && playJobsRoute.auth === 'content' && playJobsRoute.perm === null, 'play/jobs 元数据: 任意方法, auth content');
  ok(playDoneRoute.path === '/api/play/done' && playDoneRoute.methods.join(',') === 'GET,HEAD,POST' && playDoneRoute.auth === 'content' && playDoneRoute.perm === null, 'play/done 元数据 (A-10): GET/HEAD/POST, auth content');
  const pjt = createRouteTable([playJobsRoute, playDoneRoute]);
  ok(pjt.match('/api/play/jobs', 'POST') === playJobsRoute && pjt.match('/api/play/done', 'GET') === playDoneRoute && pjt.match('/api/play/done', 'POST') === playDoneRoute && pjt.match('/api/play/done', 'DELETE') === null, 'play 表: done 仅 GET/HEAD/POST 命中, DELETE 不命中');

  const jcalls = { json: [] };
  const jr = playJobsRoute.handler({ res: {}, sendJson: (res, st, obj) => { jcalls.json.push([st, obj]); return 'json'; }, playJobsSnapshot: () => ({ jobs: [{ rel: 'a' }], queue: 0, active: 1, max: 20 }) });
  ok(jr === 'json' && jcalls.json[0][0] === 200 && jcalls.json[0][1].jobs.length === 1 && jcalls.json[0][1].active === 1 && typeof jcalls.json[0][1].now === 'number', 'play/jobs: 200 + playJobsSnapshot 展开 + now 数字', JSON.stringify(jcalls.json));

  const CID = '0123456789abcdef0123456789abcdef';
  const CID_B = 'fedcba9876543210fedcba9876543210';
  function runJobs(opt) {
    const o = opt || {};
    const calls = { json: [], filters: [] };
    const all = { jobs: o.jobs || [{ rel: 'a.mkv' }, { rel: 'b.mkv' }], queue: 1, active: 2, max: 4 };
    const ctx = {
      res: {}, u: new URL('http://x/api/play/jobs' + (o.query || '')), user: o.user === undefined ? null : o.user,
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      playJobsSnapshot: (filter) => {
        calls.filters.push(typeof filter === 'function');
        if (typeof filter !== 'function') return all;
        const jobs = all.jobs.filter(filter);
        return { jobs, queue: 0, active: jobs.length, max: all.max };
      },
    };
    if (o.req) ctx.req = o.req;
    if (o.requireAdmin) ctx.requireAdmin = o.requireAdmin;
    if (o.canAccess) ctx.canAccess = o.canAccess;
    if (o.taskRegistry) ctx.taskRegistry = o.taskRegistry;
    return { calls, run: () => playJobsRoute.handler(ctx) };
  }
  let x = runJobs({ query: '', req: {}, requireAdmin: () => ({ ok: false }) });
  let xo = (await x.run(), x.calls.json[0][1]);
  ok(xo.jobs.length === 0 && xo.queue === 0 && xo.active === 0 && xo.max === 0 && x.calls.filters.length === 0, 'play/jobs: 无 cid 且非管理员 -> 空列表, 不泄露全局任务');
  x = runJobs({ query: '', req: {}, requireAdmin: () => ({ ok: true }) });
  xo = (await x.run(), x.calls.json[0][1]);
  ok(xo.jobs.length === 2 && xo.active === 2 && xo.max === 4 && x.calls.filters.length === 1, 'play/jobs: 无 cid 且管理员 -> 全局任务快照 (设置页)');
  const ownerA = JSON.stringify([CID, '']);
  const recs = [
    { rel: 'a.mkv', tier: 0, pct: 10, stage: '复制音轨', owner: ownerA },
    { rel: 'b.mkv', tier: 1, pct: 20, stage: '音轨转 AAC', owner: 'other-owner' },
  ];
  const regStub = { playJobsSnapshot: (filter) => {
    const list = recs.filter((r) => !filter || filter(r));
    return { jobs: list.map((r) => ({ rel: r.rel, tier: r.tier, pct: r.pct, stage: r.stage })), queue: 0, active: list.length, max: 4 };
  } };
  x = runJobs({ query: '?cid=' + CID, taskRegistry: regStub, user: null });
  xo = (await x.run(), x.calls.json[0][1]);
  const mineA = xo.jobs.find((jj) => jj.rel === 'a.mkv'), mineB = xo.jobs.find((jj) => jj.rel === 'b.mkv');
  ok(xo.jobs.length === 2 && mineA && mineA.mine === true && mineB && mineB.mine === false && xo.active === 1 && xo.max === 4 && !('owner' in mineA), 'play/jobs: 带 cid -> 全局可见任务标 mine, 顶层计数只算本人');
  x = runJobs({ query: '?cid=' + CID, taskRegistry: regStub, user: 'alice' });
  xo = (await x.run(), x.calls.json[0][1]);
  ok(xo.jobs.every((jj) => jj.mine === false) && xo.active === 0, 'play/jobs: 同 cid 但登录用户不同 -> 不属于本人 (归属键含用户)');
  x = runJobs({ query: '?cid=' + CID, taskRegistry: regStub, canAccess: (rel) => rel === 'a.mkv' });
  xo = (await x.run(), x.calls.json[0][1]);
  ok(xo.jobs.length === 1 && xo.jobs[0].rel === 'a.mkv' && xo.jobs[0].mine === true && xo.active === 1, 'play/jobs: jobs 按 canAccess 过滤, 无权文件夹的任务不下发');
  x = runJobs({ query: '?cid=not-a-valid-cid', taskRegistry: regStub });
  xo = (await x.run(), x.calls.json[0][1]);
  ok(xo.jobs.length === 2 && xo.jobs.every((jj) => jj.mine === false) && xo.active === 0, 'play/jobs: 无效 cid -> 只读可见但无归属任务');

  /* T-20261229-05: 同文件多任务按 taskKey 标 mine, 不再按 rel 连带误标. */
  const recs2 = [
    { rel: 'same.mkv', taskKey: 'tk-plain', tier: 0, owner: ownerA },
    { rel: 'same.mkv', taskKey: 'tk-force', tier: 2, owner: 'other-owner' },
    { rel: 'other.mkv', taskKey: 'tk-other', tier: 1, owner: ownerA },
  ];
  const regStub2 = { playJobsSnapshot: (filter) => {
    const list = recs2.filter((r) => !filter || filter(r));
    return { jobs: list.map((r) => ({ rel: r.rel, taskKey: r.taskKey, tier: r.tier, kind: 'remux' })), queue: 0, active: list.length, max: 4 };
  } };
  x = runJobs({ query: '?cid=' + CID, taskRegistry: regStub2, user: null });
  xo = (await x.run(), x.calls.json[0][1]);
  const plainJob = xo.jobs.find((jj) => jj.taskKey === 'tk-plain');
  const forceJob = xo.jobs.find((jj) => jj.taskKey === 'tk-force');
  ok(xo.jobs.length === 3 && plainJob && plainJob.mine === true && forceJob && forceJob.mine === false, 'play/jobs: 同 rel 普通任务 mine:true, 他人强制任务 mine:false (按 taskKey 而非 rel)', JSON.stringify(xo.jobs));
  ok(xo.active === 2 && xo.jobs.length === 3, 'play/jobs: 顶层 active 只算本人任务 (2 条), 全局列表仍 3 条');

  function runDone(query, user, method) {
    const calls = { json: [], err: [], ack: [], forOwner: [] };
    const list = [{ rel: 'a', at: 50 }, { rel: 'b', at: 150 }, { rel: 'c', at: 100 }];
    const facade = {
      forOwner: (owner, since) => { calls.forOwner.push([owner, since]); return list.filter((e) => e.at > since).map((e) => Object.assign({}, e)); },
      ack: (owner, rel, taskKey) => {
        calls.ack.push([owner, rel, taskKey || '']);
        const n = list.length;
        for (let i = list.length - 1; i >= 0; i--) {
          const hit = taskKey ? ((list[i].taskKey || list[i].rel) === taskKey) : (list[i].rel === rel);
          if (hit) list.splice(i, 1);
        }
        return n - list.length;
      },
    };
    const r = playDoneRoute.handler({ res: {}, req: { method: method || 'GET' }, u: new URL('http://x/api/play/done' + query), user: user === undefined ? null : user,
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendMethodNotAllowed: (res, allow) => { calls.err.push([405, allow.join(',')]); return 'allow'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; }, playDone: facade });
    return { r, calls, list };
  }
  let d = runDone('?since=100&cid=' + CID);
  ok(d.r === 'json' && d.calls.json[0][0] === 200 && d.calls.json[0][1].events.length === 1 && d.calls.json[0][1].events[0].rel === 'b' && typeof d.calls.json[0][1].now === 'number', 'play/done: since 严格大于过滤 (at>since), 回 events + now', JSON.stringify(d.calls.json));
  d = runDone('?since=100&cid=' + CID);
  ok(d.calls.json[0][1].events[0] !== d.list[1], 'play/done: 事件对象是浅拷贝, 不暴露内部引用');
  d = runDone('?cid=' + CID);
  ok(d.calls.json[0][1].events.length === 3 && d.calls.forOwner[0][0] === ownerA, 'play/done: 无 since -> since=0, 返回全部 at>0 事件; owner = [cid, user]');
  d = runDone('?since=0');
  ok(d.calls.json[0][1].events.length === 0 && d.calls.forOwner.length === 0, 'play/done: 无 cid 不返回任何完成事件');
  d = runDone('?since=0&cid=' + CID, 'alice');
  ok(d.calls.forOwner[0][0] === JSON.stringify([CID, 'alice']), 'play/done: 归属键带当前登录用户');
  d = runDone('?ack=1&cid=' + CID, undefined, 'POST');
  ok(d.r === 'err' && d.calls.err[0][0] === 400 && d.calls.ack.length === 0 && d.list.length === 3 && d.calls.json.length === 0, 'play/done: ack=1 缺 rel -> 400, 不调用 ack, 事件保持');
  d = runDone('?ack=1&rel=a&cid=' + CID, undefined, 'POST');
  ok(d.r === 'json' && d.calls.json[0][0] === 200 && d.calls.json[0][1].ok === true && d.calls.json[0][1].removed === 1 && d.calls.ack[0][0] === ownerA && d.calls.ack[0][1] === 'a' && d.list.length === 2 && d.calls.forOwner.length === 0, 'play/done: ack=1&rel -> 只清本人指定 rel 并回 removed');
  d = runDone('?ack=1&rel=a', undefined, 'POST');
  ok(d.r === 'json' && d.calls.json[0][1].removed === 0 && d.calls.ack.length === 0 && d.list.length === 3, 'play/done: ack 无 cid -> removed 0, 不清任何事件');
  d = runDone('?ack=1&rel=a&cid=' + CID, 'alice', 'POST');
  ok(d.calls.ack[0][0] === JSON.stringify([CID, 'alice']) && d.calls.json[0][1].removed === 1, 'play/done: ack 归属键带登录用户');
  d = runDone('?ack=1&rel=a&cid=' + CID_B, undefined, 'POST');
  ok(d.calls.ack[0][0] === JSON.stringify([CID_B, '']) && d.calls.ack[0][0] !== ownerA, 'play/done: 另一 cid 的 ack 归属键不同');
  d = runDone('?ack=1&taskKey=tk-force&rel=a&cid=' + CID, undefined, 'POST');
  ok(d.r === 'json' && d.calls.ack[0][0] === ownerA && d.calls.ack[0][2] === 'tk-force', 'play/done: ack 带 taskKey 时把任务键传给 ack (优先按任务键确认)');
  d = runDone('?ack=1&taskKey=tk-force&cid=' + CID, undefined, 'POST');
  ok(d.r === 'json' && d.calls.ack[0][2] === 'tk-force' && d.calls.json[0][1].ok === true, 'play/done: 只带 taskKey 也可确认 (rel 可选)');
  d = runDone('?ack=1&rel=a&cid=' + CID);
  ok(d.r === 'allow' && d.calls.err.length === 1 && d.calls.err[0][0] === 405 && d.calls.err[0][1] === 'GET,HEAD,POST' && d.calls.ack.length === 0 && d.calls.json.length === 0 && d.list.length === 3, 'play/done (A-10): GET ack=1 -> 405 Allow: GET, HEAD, POST, 不调用 ack 不改状态');
  d = runDone('?ack=1&rel=a&cid=' + CID, undefined, 'PUT');
  ok(d.r === 'allow' && d.calls.err[0][1] === 'GET,HEAD,POST' && d.calls.ack.length === 0, 'play/done (A-10): PUT ack=1 -> 405, 不调用 ack');
}

/* ---------- 3i. /api/browseopts and /api/play/ack routes ---------- */
{
  ok(browseoptsRoute.path === '/api/browseopts' && browseoptsRoute.methods.join(',') === 'GET,HEAD,POST' && browseoptsRoute.auth === 'admin', 'browseopts 元数据 (A-10): GET/HEAD/POST, auth admin');
  const bt = createRouteTable([browseoptsRoute]);
  ok(bt.resolve('/api/browseopts', 'GET') === browseoptsRoute && bt.resolve('/api/browseopts', 'HEAD') === browseoptsRoute && bt.resolve('/api/browseopts', 'POST') === browseoptsRoute && bt.resolve('/api/browseopts', 'DELETE') === null, 'browseopts: GET/HEAD/POST 命中, DELETE 不命中');
  function mkBrowse(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], mut: null, updated: 0 };
    const ctx = {
      req: { method: o.method || 'GET' }, res: {},
      requireAdmin: () => ({ ok: o.adminOk !== false }),
      sendMethodNotAllowed: (res, allow) => { calls.err.push([405, allow.join(',')]); return 'allow'; },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      admPerm: (req, k) => { calls.perm = k; return o.perm !== false; },
      readJsonBody: async () => { if (o.bodyErr) throw new Error(o.bodyErr); return o.body === undefined ? {} : o.body; },
      updateBrowseOpts: async (mut) => { calls.updated++; const d = { hideSystem: false }; mut(d); calls.mut = d; if (o.saveErr) throw o.saveErr; return { next: d }; },
      sendCfgSaveError: (res, e) => { calls.saveErr = e; return 'saveerr'; },
      getBrowseOpts: () => ({ hideSystem: true }),
    };
    return { calls, run: () => browseoptsRoute.handler(ctx) };
  }
  let b = mkBrowse({ adminOk: false });
  ok(await b.run() === 'err' && b.calls.err[0][0] === 403 && b.calls.err[0][1] === '需要管理员', 'browseopts: 非管理员 -> 403 需要管理员');
  b = mkBrowse({ method: 'GET' });
  ok(await b.run() === 'json' && b.calls.json[0][0] === 200 && b.calls.json[0][1].hideSystem === true && b.calls.updated === 0, 'browseopts: GET -> 200 getBrowseOpts()');
  b = mkBrowse({ method: 'HEAD' });
  ok(await b.run() === 'json' && b.calls.json[0][0] === 200 && b.calls.updated === 0, 'browseopts (A-10): HEAD -> 200 只读');
  b = mkBrowse({ method: 'PUT' });
  ok(await b.run() === 'allow' && b.calls.err.length === 1 && b.calls.err[0][0] === 405 && b.calls.err[0][1] === 'GET,HEAD,POST' && b.calls.updated === 0 && b.calls.json.length === 0, 'browseopts (A-10): PUT 直调 handler -> 405 Allow: GET, HEAD, POST, 不读不写');
  b = mkBrowse({ method: 'DELETE' });
  ok(await b.run() === 'allow' && b.calls.err[0][0] === 405 && b.calls.updated === 0, 'browseopts (A-10): DELETE 直调 handler -> 405, 不读不写');
  b = mkBrowse({ method: 'POST', perm: false });
  ok(await b.run() === 'err' && b.calls.err[0][0] === 403 && b.calls.err[0][1] === '当前账号没有[隐藏系统文件夹]操作权限, 请联系管理员开放' && b.calls.perm === 'browseopts' && b.calls.updated === 0, 'browseopts: POST 无 browseopts 权限 -> 403 指定文案');
  b = mkBrowse({ method: 'POST', bodyErr: 'bad json' });
  ok(await b.run() === 'err' && b.calls.err[0][0] === 400 && b.calls.err[0][1] === 'bad json', 'browseopts: POST body 解析失败 -> 400 原 message');
  b = mkBrowse({ method: 'POST', body: { hideSystem: true } });
  ok(await b.run() === 'json' && b.calls.updated === 1 && b.calls.mut.hideSystem === true && b.calls.json[0][1].hideSystem === true, 'browseopts: POST hideSystem:true -> 字段级更新并回 upd.next');
  b = mkBrowse({ method: 'POST', body: { hideSystem: 'yes' } });
  ok(await b.run() === 'json' && b.calls.mut.hideSystem === false, 'browseopts: POST 非布尔 hideSystem 不写入');
  b = mkBrowse({ method: 'POST', body: {}, saveErr: Object.assign(new Error('disk'), { httpStatus: 500 }) });
  ok(await b.run() === 'saveerr' && b.calls.saveErr && b.calls.saveErr.httpStatus === 500, 'browseopts: 保存异常经 sendCfgSaveError 处理');

  ok(playAckRoute.path === '/api/play/ack' && playAckRoute.methods.join(',') === 'POST' && playAckRoute.auth === 'content' && playAckRoute.perm === null, 'play/ack 元数据: POST, auth content');
  ok(playAckRoute.onMethodMismatch === undefined, 'play/ack 未声明 onMethodMismatch: 非 POST 保持下落');
  const at = createRouteTable([playAckRoute]);
  ok(at.match('/api/play/ack', 'POST') === playAckRoute && at.resolve('/api/play/ack', 'GET') === null, 'play/ack 表: 仅 POST 命中');
  function mkAck(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], logs: [], deleted: [], findArgs: [], resolve: [], audits: [] };
    const req = o.req || {};
    const map = new Map([['K', { cancelled: 'x' }]]);
    const ctx = {
      req, res: {}, u: new URL('http://x/api/play/ack' + (o.query || '')),
      user: o.user === undefined ? null : o.user,
      resolvePath: (rel, user) => { calls.resolve = [rel, user]; return o.abs === undefined ? 'X:\\media\\v.mp4' : o.abs; },
      fsp: { stat: async () => { if (o.statErr) throw new Error('gone'); return o.st || { isFile: () => true }; } },
      kindOf: () => o.kind || 'video',
      findPlayJob: (abs, st, audioIdx, force) => { calls.findArgs = [abs, audioIdx, force]; return { t: { key: 'K' }, rec: o.rec === undefined ? null : o.rec }; },
      playJobs: map,
      pathBasename: (p) => String(p).split(/[\\/]/).pop(),
      log: (...a) => calls.logs.push(a.join(' ')),
      adminAudit: (r) => { calls.audits.push(r); },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
    };
    return { calls, map, req, run: () => playAckRoute.handler(ctx) };
  }
  let a = mkAck({ abs: null, query: '?rel=dir%2Fv.mp4' });
  ok(await a.run() === 'err' && a.calls.err[0][0] === 404 && a.calls.err[0][1] === '这个文件不在列表里,或路径越界' && a.calls.resolve[0] === 'dir/v.mp4', 'play/ack: resolvePath 失败 -> 404');
  a = mkAck({ statErr: true });
  ok(await a.run() === 'err' && a.calls.err[0][0] === 404 && a.calls.err[0][1] === '文件不存在', 'play/ack: stat 失败 -> 404 文件不存在');
  a = mkAck({ st: { isFile: () => false } });
  ok(await a.run() === 'err' && a.calls.err[0][0] === 400 && a.calls.err[0][1] === '这不是文件', 'play/ack: 非文件 -> 400 这不是文件');
  a = mkAck({ kind: 'image' });
  ok(await a.run() === 'err' && a.calls.err[0][0] === 400 && a.calls.err[0][1] === '这不是视频', 'play/ack: 非视频 -> 400 这不是视频');
  a = mkAck({ query: '?rel=dir%2Fv.mp4&audio=2&force=1', rec: { cancelled: '你在网页取消了这次的转封装' } });
  ok(await a.run() === 'json' && a.calls.findArgs[1] === 2 && a.calls.findArgs[2] === true, 'play/ack: audio 与 force 参数传入 findPlayJob');
  ok(!a.map.has('K') && a.calls.json[0][0] === 200 && a.calls.json[0][1].cleared === true && a.calls.json[0][1].rel === 'dir/v.mp4' && a.calls.json[0][1].audioIdx === 2 && a.calls.audits.length === 0 && a.req.__auditDetail === undefined, 'play/ack: 已取消记录被删除并回 cleared:true, 不调用 adminAudit 不置 __auditDetail');
  ok(a.calls.logs[0] === '已确认取消:v.mp4(你在网页取消了这次的转封装)', 'play/ack: 删除日志 已确认取消:<basename>(<cancelled>)', a.calls.logs[0]);
  a = mkAck({ rec: { cancelled: '' } });
  ok(await a.run() === 'json' && a.map.has('K') && a.calls.json[0][1].cleared === false && a.calls.logs.length === 0 && a.calls.audits.length === 0, 'play/ack: 运行中记录不删除, cleared:false, 无审计');
  a = mkAck({ rec: null });
  ok(await a.run() === 'json' && a.map.has('K') && a.calls.json[0][1].cleared === false && a.calls.audits.length === 0, 'play/ack: 无记录 -> cleared:false, 无审计');
  const ackSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'play-ack.js'), 'utf8');
  ok(!/adminAudit|__auditDetail|__auditAction|__auditTarget|requireAdmin/.test(ackSrc), 'play/ack 路由源码不引用审计/管理员钩子 (ack 不审计)');
}

/* ---------- 3j. /api/covers and /api/play/cancel routes ---------- */
{
  ok(coversRoute.path === '/api/covers' && coversRoute.methods.join(',') === '*' && coversRoute.auth === 'admin', 'covers 元数据: 任意方法, auth admin');
  const ct = createRouteTable([coversRoute]);
  ok(ct.resolve('/api/covers', 'GET') === coversRoute && ct.resolve('/api/covers', 'POST') === coversRoute, 'covers: GET/POST 均命中');
  function mkCovers(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], logs: [], mut: null, updated: 0 };
    const ctx = {
      req: { method: o.method || 'GET' }, res: {},
      requireAdmin: () => ({ ok: o.adminOk !== false }),
      sendMethodNotAllowed: (res, allow) => { calls.err.push([405, '只支持 ' + allow.join(' / ')]); calls.allow = allow.join(','); return 'err'; },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      getCovers: () => ({ list: ['1'], auto: true }),
      admPerm: (req, k) => { calls.perm = k; return o.perm !== false; },
      readJsonBody: async () => { if (o.bodyErr) throw new Error(o.bodyErr); return o.body === undefined ? {} : o.body; },
      updateCovers: async (mut) => { calls.updated++; const d = { list: [], auto: false }; mut(d); calls.mut = d; if (o.saveErr) throw o.saveErr; return { next: d }; },
      sendCfgSaveError: (res, e) => { calls.saveErr = e; return 'saveerr'; },
      log: (...a) => calls.logs.push(a.join(' ')),
    };
    return { calls, run: () => coversRoute.handler(ctx) };
  }
  let v = mkCovers({ adminOk: false });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 403 && v.calls.err[0][1] === '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)', 'covers: 非管理员 -> 403 原文案');
  v = mkCovers({ method: 'GET' });
  ok(await v.run() === 'json' && v.calls.json[0][0] === 200 && v.calls.json[0][1].covers[0] === '1' && v.calls.json[0][1].auto === true, 'covers: GET -> 200 { covers, auto }');
  v = mkCovers({ method: 'PUT' });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 405 && v.calls.err[0][1] === '只支持 GET / POST' && v.calls.allow === 'GET,POST', 'covers (A-10): 非 GET/POST -> sendMethodNotAllowed 405 只支持 GET / POST + Allow: GET, POST');
  v = mkCovers({ method: 'POST', perm: false });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 403 && v.calls.err[0][1] === '未开放[封面图]操作权限' && v.calls.perm === 'look' && v.calls.updated === 0, 'covers: POST 无 look 权限 -> 403 未开放[封面图]操作权限');
  v = mkCovers({ method: 'POST', bodyErr: 'bad json' });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 400 && v.calls.err[0][1] === 'bad json', 'covers: POST body 解析失败 -> 400 原 message');
  v = mkCovers({ method: 'POST', body: { covers: 'nope' } });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 400 && v.calls.err[0][1] === '需要 { covers: ["1","01"], auto: true }', 'covers: covers 非数组 -> 400 指定文案');
  v = mkCovers({ method: 'POST', body: ['a', 'b'] });
  ok(await v.run() === 'json' && v.calls.mut.list.join(',') === 'a,b' && v.calls.mut.auto === false && v.calls.json[0][1].covers.join(',') === 'a,b', 'covers: 数组 body 直接作为 list, auto 未传保持原值');
  ok(v.calls.logs[0] === '文件夹缩略图名单已更新:a,b | 不自动找图', 'covers: 更新日志 (list + 不自动找图)', v.calls.logs[0]);
  v = mkCovers({ method: 'POST', body: { covers: [], auto: true } });
  ok(await v.run() === 'json' && v.calls.mut.auto === true && v.calls.json[0][1].auto === true && v.calls.logs[0] === '文件夹缩略图名单已更新:(空) | 名单没命中时自动用文件夹里第一张图片', 'covers: 空名单+auto:true 回包与日志', v.calls.logs[0]);
  v = mkCovers({ method: 'POST', body: [], saveErr: Object.assign(new Error('disk'), { httpStatus: 500 }) });
  ok(await v.run() === 'saveerr' && v.calls.saveErr.httpStatus === 500, 'covers: 保存异常经 sendCfgSaveError');

  ok(playCancelRoute.path === '/api/play/cancel' && playCancelRoute.methods.join(',') === 'POST' && playCancelRoute.auth === 'content' && playCancelRoute.perm === null, 'play/cancel 元数据: POST, auth content');
  ok(playCancelRoute.onMethodMismatch === undefined, 'play/cancel 未声明 onMethodMismatch: 非 POST 保持下落');
  const pct = createRouteTable([playCancelRoute]);
  ok(pct.match('/api/play/cancel', 'POST') === playCancelRoute && pct.resolve('/api/play/cancel', 'GET') === null, 'play/cancel 表: 仅 POST 命中');
  function mkCancel(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], clamp: null, cancel: null, status: null, targetKeys: [], audits: [] };
    const req = o.req || {};
    const ctx = {
      req, res: {}, u: new URL('http://x/api/play/cancel' + (o.query || '')),
      user: o.user === undefined ? null : o.user,
      resolvePath: (rel, user) => (o.abs === undefined ? 'X:\\media\\v.mp4' : o.abs),
      fsp: { stat: async () => { if (o.statErr) throw new Error('gone'); return o.st || { isFile: () => true }; } },
      kindOf: () => o.kind || 'video',
      clampAudioIdx: (a, audios) => { calls.clamp = [a, audios]; return o.audioIdx === undefined ? 0 : o.audioIdx; },
      probeAudioInfo: async () => o.audios || [{ idx: 0 }],
      playProg: new Map(o.progEntries || []),
      playTarget: (abs, st, audioIdx, force) => { const key = 'K' + (force ? 'f' : 'n'); calls.targetKeys.push(key); return { key }; },
      findPlayJob: () => ({ rec: o.rec === undefined ? null : o.rec }),
      requireAdmin: () => ({ ok: o.adminOk === true }),
      admPerm: () => o.adminPerm !== false,
      cancelPlayJob: (abs, st, audioIdx, why, force, from) => { calls.cancel = [abs, st, audioIdx, why, force, from]; return o.stopped === undefined ? true : o.stopped; },
      playStatus: (abs, st, audioIdx, opts) => { calls.status = [audioIdx, opts]; return { ready: false, converting: false }; },
      adminAudit: (r) => { calls.audits.push(r); },
      clientIp: () => '10.0.0.6',
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
    };
    return { calls, req, run: () => playCancelRoute.handler(ctx) };
  }
  let x = mkCancel({ abs: null, query: '?rel=a%2Fv.mp4' });
  ok(await x.run() === 'err' && x.calls.err[0][0] === 404 && x.calls.err[0][1] === '这个文件不在列表里,或路径越界' && x.calls.audits.length === 0 && x.req.__auditDetail === undefined, 'play/cancel: resolvePath 失败 -> 404, 不新增审计');
  x = mkCancel({ statErr: true });
  ok(await x.run() === 'err' && x.calls.err[0][0] === 404 && x.calls.err[0][1] === '文件不存在', 'play/cancel: stat 失败 -> 404');
  x = mkCancel({ st: { isFile: () => false } });
  ok(await x.run() === 'err' && x.calls.err[0][0] === 400 && x.calls.err[0][1] === '这不是文件', 'play/cancel: 非文件 -> 400');
  x = mkCancel({ kind: 'audio' });
  ok(await x.run() === 'err' && x.calls.err[0][0] === 400 && x.calls.err[0][1] === '这不是视频', 'play/cancel: 非视频 -> 400');
  x = mkCancel({ query: '?rel=a%2Fv.mp4&audio=1', audioIdx: 1, audios: [{ idx: 0 }, { idx: 1 }], progEntries: [['Kn', { tier: 2 }]] });
  ok(await x.run() === 'json' && x.calls.clamp[0] === '1' && x.calls.clamp[1].length === 2, 'play/cancel: audio 参数与 probeAudioInfo 结果传入 clampAudioIdx');
  ok(x.calls.cancel[2] === 1 && x.calls.cancel[3] === '你在设置页取消了这次的转码' && x.calls.cancel[4] === false && x.calls.cancel[5] === 'sp', 'play/cancel: 默认 from=sp, tier>=2 用 转码 文案', JSON.stringify(x.calls.cancel));
  ok(x.calls.json[0][1].stopped === true && x.calls.json[0][1].cancelled === true && x.calls.json[0][1].rel === 'a/v.mp4' && x.calls.json[0][1].audioIdx === 1 && x.calls.status[1].start === false && x.calls.status[1].force === false, 'play/cancel: 回包 stopped/cancelled + 只读 playStatus (start:false)', JSON.stringify(x.calls.json[0][1]));
  const cAudit = x.calls.audits[0];
  ok(x.calls.audits.length === 1 && cAudit && cAudit.action === 'play/cancel' && cAudit.target === 'a/v.mp4' && cAudit.user === null && cAudit.via === 'content' && cAudit.ok === true && cAudit.status === 200 && cAudit.ip === '10.0.0.6' && cAudit.reason === 'stopped:transcode' && x.req.__auditDetail === true, 'play/cancel: 200 写一条显式 play/cancel 审计 (target=rel, ok:true, reason=stopped:<kind>) 并置 __auditDetail', JSON.stringify(cAudit));
  x = mkCancel({ query: '?from=page&force=1', audioIdx: 0 });
  ok(await x.run() === 'json' && x.calls.cancel[3] === '你在网页取消了这次的转码' && x.calls.cancel[4] === true && x.calls.cancel[5] === 'page' && x.calls.status[1].force === true, 'play/cancel: from=page + force=1 -> 转码文案, force 传 cancelPlayJob 与 playStatus');
  x = mkCancel({ query: '?from=nav', audioIdx: 0 });
  ok(await x.run() === 'json' && x.calls.cancel[3] === '离开播放页时自动取消(这次没按过后台)', 'play/cancel: from=nav 专用文案');
  x = mkCancel({ query: '?from=chip', audioIdx: 0 });
  ok(await x.run() === 'json' && x.calls.cancel[3] === '你在网页取消了这次的转封装', 'play/cancel: from=chip 无 tier/force 用 转封装 文案');
  x = mkCancel({ query: '', audioIdx: 0, stopped: false, user: 'alice' });
  ok(await x.run() === 'json' && x.calls.json[0][1].stopped === false && x.calls.json[0][1].cancelled === false, 'play/cancel: 无任务也回 200 stopped:false/cancelled:false');
  ok(x.calls.audits.length === 1 && x.calls.audits[0].ok === true && x.calls.audits[0].status === 200 && x.calls.audits[0].reason === 'no-task:remux' && x.calls.audits[0].target === '' && x.calls.audits[0].user === 'alice' && x.req.__auditDetail === true, 'play/cancel: 无任务 stopped:false 也写一条 ok:true 审计 (reason=no-task:<kind>)', JSON.stringify(x.calls.audits[0]));
  const CID_A = '0123456789abcdef0123456789abcdef';
  const CID_B = 'fedcba9876543210fedcba9876543210';
  const ownerA = JSON.stringify([CID_A, '']);
  x = mkCancel({ query: '?rel=a%2Fv.mp4&cid=' + CID_B, rec: { owner: ownerA }, adminOk: false });
  ok(await x.run() === 'err' && x.calls.err[0][0] === 403 && x.calls.cancel === null && x.calls.audits.length === 0 && x.req.__auditDetail === undefined, 'play/cancel: 非发起客户端且非管理员 -> 403 且不调用取消不写审计');
  x = mkCancel({ query: '?rel=a%2Fv.mp4&cid=' + CID_A, rec: { owner: ownerA }, adminOk: false });
  ok(await x.run() === 'json' && x.calls.json[0][1].stopped === true && x.calls.cancel !== null, 'play/cancel: 发起客户端可取消自己的任务');
  x = mkCancel({ query: '?rel=a%2Fv.mp4&cid=' + CID_B, rec: { owner: ownerA }, adminOk: true, adminPerm: true });
  ok(await x.run() === 'json' && x.calls.json[0][1].stopped === true && x.calls.cancel !== null, 'play/cancel: 有 play 权限的管理员可取消其它客户端的任务');
  ok(x.calls.audits.length === 1 && x.calls.audits[0].action === 'play/cancel' && x.calls.audits[0].target === 'a/v.mp4' && x.calls.audits[0].ok === true && x.req.__auditDetail === true, 'play/cancel: 管理员越权取消路径仅一条显式 play/cancel 审计且置 __auditDetail 防通用钩子重复', JSON.stringify(x.calls.audits));
  x = mkCancel({ query: '?rel=a%2Fv.mp4&cid=' + CID_B, rec: { owner: ownerA }, adminOk: true, adminPerm: false });
  ok(await x.run() === 'err' && x.calls.err[0][0] === 403 && x.calls.cancel === null && x.calls.audits.length === 0, 'play/cancel: 管理员无 play 权限仍被 403 拦住且不写审计');
}

/* ---------- 3k. /api/login, /api/sync/events (pre-auth) and /api/play/plan routes ---------- */
{
  ok(contentLoginRoute.path === '/api/login' && contentLoginRoute.methods.join(',') === 'POST' && contentLoginRoute.auth === 'public' && contentLoginRoute.perm === null, 'content login 元数据: POST, auth public, 无 perm');
  ok(contentLoginRoute.onMethodMismatch === undefined, 'content login 未声明 onMethodMismatch: 非 POST 保持下落');
  const lt = createRouteTable([contentLoginRoute]);
  ok(lt.match('/api/login', 'POST') === contentLoginRoute && lt.resolve('/api/login', 'GET') === null, 'content login 表: 仅 POST 命中');
  function mkLogin(opt) {
    const o = opt || {};
    const calls = { err: [], login: [] };
    const ctx = {
      req: { headers: {} }, res: {},
      evaluateSource: () => ({ hostAllowed: o.hostAllowed !== false, explicitCrossSite: !!o.crossSite }),
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      handleContentLogin: async (req, res) => { calls.login.push(req); },
    };
    return { calls, run: () => contentLoginRoute.handler(ctx) };
  }
  let cl = mkLogin({ hostAllowed: false });
  ok(await cl.run() === 'err' && cl.calls.err[0][0] === 403 && cl.calls.err[0][1] === '请求来源不受信任' && cl.calls.login.length === 0, 'content login: 非法 Host -> 403, 不进入登录处理');
  cl = mkLogin({ crossSite: true });
  ok(await cl.run() === 'err' && cl.calls.err[0][0] === 403 && cl.calls.login.length === 0, 'content login: 跨站 -> 403');
  cl = mkLogin({});
  ok(await cl.run() === undefined && cl.calls.login.length === 1 && cl.calls.err.length === 0, 'content login: 同源 -> 调用 handleContentLogin(req, res)');

  ok(syncEventsRoute.path === '/api/sync/events' && syncEventsRoute.methods.join(',') === 'GET' && syncEventsRoute.auth === 'public' && syncEventsRoute.perm === null, 'sync/events 元数据: GET, auth public');
  ok(syncEventsRoute.onMethodMismatch === undefined, 'sync/events 未声明 onMethodMismatch: 非 GET 保持下落');
  const stt = createRouteTable([syncEventsRoute]);
  ok(stt.match('/api/sync/events', 'GET') === syncEventsRoute && stt.resolve('/api/sync/events', 'POST') === null, 'sync/events 表: 仅 GET 命中');
  const seArgs = [];
  const seRet = syncEventsRoute.handler({ req: { headers: {} }, res: {}, handleSyncEvents: (req, res) => { seArgs.push([req, res]); return 'sse'; } });
  ok(seRet === 'sse' && seArgs.length === 1, 'sync/events: 直接转交 handleSyncEvents(req, res)');

  ok(playPlanRoute.path === '/api/play/plan' && playPlanRoute.methods.join(',') === 'GET,HEAD' && playPlanRoute.auth === 'content' && playPlanRoute.perm === null, 'play/plan 元数据: GET/HEAD, auth content');
  ok(playPlanRoute.onMethodMismatch === undefined, 'play/plan 未声明 onMethodMismatch: 非 GET/HEAD 落到全局方法闸 405 Allow GET, HEAD');
  const ppt = createRouteTable([playPlanRoute]);
  ok(ppt.resolve('/api/play/plan', 'GET') === playPlanRoute && ppt.resolve('/api/play/plan', 'HEAD') === playPlanRoute && ppt.resolve('/api/play/plan', 'POST') === null, 'play/plan 表: 仅 GET/HEAD 命中, POST 不消费 (由后续方法闸发 405)');
  function mkPlan(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], statusOpts: null, reason: null };
    const st = o.st || { isFile: () => true, size: 123 };
    const ctx = {
      res: {}, u: new URL('http://x/api/play/plan' + (o.query || '')),
      user: o.user === undefined ? null : o.user,
      resolvePath: (rel, user) => (o.abs === undefined ? 'X:\\media\\v.mp4' : o.abs),
      fsp: { stat: async () => { if (o.statErr) throw new Error('gone'); return st; } },
      kindOf: () => o.kind || 'video',
      probeAudioInfo: async () => o.audios || [{ idx: 0 }],
      clampAudioIdx: (a, audios) => { calls.clamp = [a, audios]; return o.audioIdx === undefined ? 0 : o.audioIdx; },
      rawPlayable: () => !!o.raw,
      playQueueInfo: () => ({ queue: 1, active: 0, max: 20 }),
      playReason: (abs2, st2, auds, ai) => { calls.reason = [abs2, st2, auds, ai]; return o.reason || { videoBad: false, containerBad: true }; },
      playStatus: (abs, st2, audioIdx, opts) => { calls.statusOpts = opts; return { ready: false, converting: false }; },
      sendError: (res, st2, msg) => { calls.err.push([st2, msg]); return 'err'; },
      sendJson: (res, st2, obj) => { calls.json.push([st2, obj]); return 'json'; },
    };
    return { calls, run: () => playPlanRoute.handler(ctx) };
  }
  let pl = mkPlan({ abs: null, query: '?rel=a%2Fv.mp4' });
  ok(await pl.run() === 'err' && pl.calls.err[0][0] === 404 && pl.calls.err[0][1] === '这个文件不在列表里,或路径越界', 'play/plan: resolvePath 失败 -> 404');
  pl = mkPlan({ statErr: true });
  ok(await pl.run() === 'err' && pl.calls.err[0][0] === 404 && pl.calls.err[0][1] === '文件不存在', 'play/plan: stat 失败 -> 404');
  pl = mkPlan({ st: { isFile: () => false, size: 1 } });
  ok(await pl.run() === 'err' && pl.calls.err[0][0] === 400 && pl.calls.err[0][1] === '这不是文件', 'play/plan: 非文件 -> 400');
  pl = mkPlan({ kind: 'audio' });
  ok(await pl.run() === 'err' && pl.calls.err[0][0] === 400 && pl.calls.err[0][1] === '这不是视频', 'play/plan: 非视频 -> 400');
  pl = mkPlan({ query: '?audio=1', audioIdx: 1, audios: [{ idx: 0 }, { idx: 1 }], raw: true,
    reason: { video: 'hvc1', videoLabel: 'H.265', videoWidth: 1920, videoHeight: 832 } });
  let j = (await pl.run(), pl.calls.json[0][1]);
  ok(pl.calls.clamp[0] === '1' && pl.calls.clamp[1].length === 2 && j.audioIdx === 1 && j.audios.length === 2 && j.size === 123, 'play/plan: audio 参数与 probeAudioInfo 传给 clampAudioIdx, 回 audioIdx/audios/size');
  ok(j.ready === true && j.converting === false && j.native === true && j.queue === 1 && j.active === 0 && j.max === 20 && pl.calls.statusOpts === null, 'play/plan: 可直出且非 force -> native:true + playQueueInfo, 不调 playStatus', JSON.stringify(j));
  ok(j.video === 'hvc1' && j.videoLabel === 'H.265' && j.videoWidth === 1920 && j.videoHeight === 832
    && pl.calls.reason && pl.calls.reason[3] === 1,
    'play/plan: T-20261226-02 native 回包带 source video/videoLabel/videoWidth/videoHeight 供 HEVC 能力预检', JSON.stringify(j));
  pl = mkPlan({ query: '?force=1', raw: true, reason: { videoBad: false, containerBad: true } });
  j = (await pl.run(), pl.calls.json[0][1]);
  ok(j.native === undefined && j.plan === 'video' && j.lossy === true && j.lossKind === 'video' && j.forced === true && j.kind === 'transcode' && j.videoBad === false, 'play/plan: force=1 -> reason 强制 video/lossy/forced 且 kind=transcode', JSON.stringify(j));
  ok(pl.calls.statusOpts.start === false && pl.calls.statusOpts.force === true, 'play/plan: playStatus 以只读 start:false + force 调用');
  pl = mkPlan({ reason: { videoBad: false, containerBad: true } });
  j = (await pl.run(), pl.calls.json[0][1]);
  ok(j.kind === 'remux' && j.ready === false && j.converting === false && j.queue === 1, 'play/plan: 仅容器坏 -> kind=remux + 只读状态 + 队列信息', JSON.stringify(j));
  pl = mkPlan({ reason: { videoBad: true } });
  j = (await pl.run(), pl.calls.json[0][1]);
  ok(j.kind === 'transcode', 'play/plan: videoBad -> kind=transcode');
}

/* ---------- 3l. /api/cover and /api/dims routes ---------- */
{
  ok(coverRoute.path === '/api/cover' && coverRoute.methods.join(',') === 'GET,HEAD' && coverRoute.auth === 'content' && coverRoute.perm === null, 'cover 元数据: GET/HEAD, auth content');
  ok(coverRoute.onMethodMismatch === undefined, 'cover 未声明 onMethodMismatch: 非 GET/HEAD 落到全局方法闸 405');
  ok(dimsRoute.path === '/api/dims' && dimsRoute.methods.join(',') === 'GET,HEAD' && dimsRoute.auth === 'content' && dimsRoute.perm === null, 'dims 元数据: GET/HEAD, auth content');
  ok(dimsRoute.onMethodMismatch === undefined, 'dims 未声明 onMethodMismatch: 非 GET/HEAD 落到全局方法闸 405');
  const ct = createRouteTable([coverRoute, dimsRoute]);
  ok(ct.resolve('/api/cover', 'GET') === coverRoute && ct.resolve('/api/cover', 'HEAD') === coverRoute && ct.resolve('/api/cover', 'POST') === null, 'cover 表: 仅 GET/HEAD 命中');
  ok(ct.resolve('/api/dims', 'GET') === dimsRoute && ct.resolve('/api/dims', 'POST') === null, 'dims 表: 仅 GET/HEAD 命中');

  function mkCover(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], cover: null };
    const ctx = {
      res: {}, u: new URL('http://x/api/cover' + (o.query || '')),
      user: null,
      resolvePath: () => (o.abs === undefined ? 'X:\\dir' : o.abs),
      fsp: { stat: async () => { if (o.statErr) throw new Error('gone'); return o.st || { isDirectory: () => true }; } },
      coverCached: async (abs, fresh) => { calls.cover = [abs, fresh]; return o.cover === undefined ? 'c.png' : o.cover; },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
    };
    return { calls, run: () => coverRoute.handler(ctx) };
  }
  let v = mkCover({ abs: null, query: '?rel=dir' });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 404 && v.calls.err[0][1] === '这个文件夹不在列表里,或路径越界', 'cover: resolvePath 失败 -> 404 原文件夹文案');
  v = mkCover({ statErr: true });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 404 && v.calls.err[0][1] === '文件夹不存在', 'cover: stat 失败 -> 404 文件夹不存在');
  v = mkCover({ st: { isDirectory: () => false } });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 400 && v.calls.err[0][1] === '这不是文件夹', 'cover: 非目录 -> 400 这不是文件夹');
  v = mkCover({ query: '?rel=dir' });
  ok(await v.run() === 'json' && v.calls.cover[0] === 'X:\\dir' && v.calls.cover[1] === false && v.calls.json[0][0] === 200 && v.calls.json[0][1].rel === 'dir' && v.calls.json[0][1].cover === 'c.png', 'cover: 默认 fresh=false, 回 { rel, cover }');
  v = mkCover({ query: '?rel=dir&fresh=1' });
  ok(await v.run() === 'json' && v.calls.cover[1] === true, 'cover: fresh=1 传入 coverCached');
  v = mkCover({ query: '?rel=dir', cover: '' });
  ok(await v.run() === 'json' && v.calls.json[0][1].cover === null, 'cover: 空 cover 归一为 null');

  function mkDims(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], read: null };
    const ctx = {
      res: {}, u: new URL('http://x/api/dims' + (o.query || '')),
      user: null,
      resolvePath: () => (o.abs === undefined ? 'X:\\a.jpg' : o.abs),
      kindOf: () => o.kind || 'image',
      readImageSizeCached: async (abs) => { calls.read = abs; return o.dim === undefined ? { width: 640, height: 480 } : o.dim; },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
    };
    return { calls, run: () => dimsRoute.handler(ctx) };
  }
  let d = mkDims({ abs: null });
  ok(await d.run() === 'err' && d.calls.err[0][0] === 404 && d.calls.err[0][1] === '这个文件不在列表里,或路径越界', 'dims: resolvePath 失败 -> 404');
  d = mkDims({ kind: 'video' });
  ok(await d.run() === 'err' && d.calls.err[0][0] === 415 && d.calls.err[0][1] === '不是图片' && d.calls.read === null, 'dims: 非图片 -> 415 不是图片, 不读尺寸');
  d = mkDims({ dim: null });
  ok(await d.run() === 'err' && d.calls.err[0][0] === 415 && d.calls.err[0][1] === '读不出尺寸', 'dims: 读不出尺寸 -> 415');
  d = mkDims({});
  ok(await d.run() === 'json' && d.calls.read === 'X:\\a.jpg' && d.calls.json[0][0] === 200 && d.calls.json[0][1].width === 640 && d.calls.json[0][1].height === 480, 'dims: 成功回 { width, height }');
}

/* ---------- 3m. /api/probe and /api/fileinfo routes ---------- */
{
  ok(probeRoute.path === '/api/probe' && probeRoute.methods.join(',') === 'GET,HEAD' && probeRoute.auth === 'content' && probeRoute.perm === null, 'probe 元数据: GET/HEAD, auth content');
  ok(probeRoute.onMethodMismatch === undefined, 'probe 未声明 onMethodMismatch: 非 GET/HEAD 落到全局方法闸 405');
  ok(fileinfoRoute.path === '/api/fileinfo' && fileinfoRoute.methods.join(',') === 'GET,HEAD' && fileinfoRoute.auth === 'content' && fileinfoRoute.perm === null, 'fileinfo 元数据: GET/HEAD, auth content');
  ok(fileinfoRoute.onMethodMismatch === undefined, 'fileinfo 未声明 onMethodMismatch: 非 GET/HEAD 落到全局方法闸 405');
  const pt = createRouteTable([probeRoute, fileinfoRoute]);
  ok(pt.resolve('/api/probe', 'GET') === probeRoute && pt.resolve('/api/probe', 'POST') === null && pt.resolve('/api/fileinfo', 'HEAD') === fileinfoRoute && pt.resolve('/api/fileinfo', 'POST') === null, 'probe/fileinfo 表: 仅 GET/HEAD 命中');

  function mkProbe(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], tracks: 0, dims: 0, dur: 0, fp: 0, admin: 0 };
    const st = o.st || { isFile: () => true, size: 555 };
    const ctx = {
      req: {}, res: {}, u: new URL('http://x/api/probe' + (o.query || '')),
      user: null,
      requireAdmin: () => { calls.admin++; return { ok: o.admin === undefined ? true : !!o.admin }; },
      resolvePath: () => (o.abs === undefined ? 'X:\\media\\v.mp4' : o.abs),
      fsp: { stat: async () => { if (o.statErr) throw new Error('gone'); return st; } },
      probeFile: () => Object.assign({ container: 'mp4', width: 0, height: 0, durationSec: 0 }, o.base || {}),
      ffmpegPath: () => (o.ff === undefined ? 'ff' : o.ff),
      kindOf: () => o.kind || 'video',
      mediaTracks: () => { calls.tracks++; return o.tracks === undefined ? { audio: 'aac', vprofile: 'High' } : o.tracks; },
      ffprobePath: () => { calls.fp++; return o.fp === undefined ? 'fp' : o.fp; },
      probeVideoDims: async () => { calls.dims++; return o.vdims || { width: 1920, height: 1080 }; },
      probeDurationSec: async () => { calls.dur++; return o.dur === undefined ? 12.5 : o.dur; },
      AUDIO_LABELS: { alac: 'ALAC' },
      MP4_NATIVE_AUDIO: new Set(['aac']),
      badAvcProfile: (p) => p === 'High 10',
      sendError: (res, st2, msg) => { calls.err.push([st2, msg]); return 'err'; },
      sendJson: (res, st2, obj) => { calls.json.push([st2, obj]); return 'json'; },
    };
    return { calls, run: () => probeRoute.handler(ctx) };
  }
  let v = mkProbe({ abs: null });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 404 && v.calls.err[0][1] === '这个文件不在列表里,或路径越界', 'probe: resolvePath 失败 -> 404');
  v = mkProbe({ statErr: true });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 404 && v.calls.err[0][1] === '文件不存在', 'probe: stat 失败 -> 404');
  v = mkProbe({ st: { isFile: () => false, size: 1 } });
  ok(await v.run() === 'err' && v.calls.err[0][0] === 400 && v.calls.err[0][1] === '这不是文件', 'probe: 非文件 -> 400');
  v = mkProbe({ base: { width: 640, height: 480, durationSec: 10 } });
  let j = (await v.run(), v.calls.json[0][1]);
  ok(v.calls.fp === 0 && j.width === 640 && j.height === 480 && j.durationSec === 10 && j.remux === true && j.ffmpeg === 'ff' && j.size === 555, 'probe: MP4 已含宽高与时长 -> 不调 ffprobe, 回包保留 base 字段', JSON.stringify(j));
  ok(j.audioCodec === null && j.audioLabel === '' && j.audioBad === false && j.videoProfileBad === false, 'probe: 视频无音频提示字段; High profile 不标坏');
  v = mkProbe({ tracks: { width: 0, height: 0 } });
  j = (await v.run(), v.calls.json[0][1]);
  ok(v.calls.fp === 1 && v.calls.dims === 1 && v.calls.dur === 1 && j.width === 1920 && j.height === 1080 && j.durationSec === 12.5, 'probe: 缺宽高/时长且 ffprobe 可用 -> 调 probeVideoDims 与 probeDurationSec', JSON.stringify({ fp: v.calls.fp, dims: v.calls.dims, dur: v.calls.dur, j }));
  v = mkProbe({ tracks: { width: 0, height: 0 }, fp: '' });
  j = (await v.run(), v.calls.json[0][1]);
  ok(v.calls.fp === 1 && v.calls.dims === 0 && j.width === 0 && j.durationSec === null, 'probe: ffprobe 不可用 -> 不探测, 宽高 0/时长 null');
  v = mkProbe({ kind: 'audio', tracks: { audio: 'alac', vprofile: 'High 10' }, base: { durationSec: 5 } });
  j = (await v.run(), v.calls.json[0][1]);
  ok(j.audioCodec === 'alac' && j.audioLabel === 'ALAC' && j.audioBad === true && j.videoProfileBad === false, 'probe: 音频 alac -> audioCodec/Label/Bad 正确, videoProfileBad 恒 false', JSON.stringify(j));
  v = mkProbe({ kind: 'audio', tracks: { audio: 'aac' }, base: { durationSec: 5 } });
  j = (await v.run(), v.calls.json[0][1]);
  ok(j.audioCodec === 'aac' && j.audioLabel === 'AAC' && j.audioBad === false, 'probe: 音频 aac 原生 -> audioBad false, 无标签回落大写');
  v = mkProbe({ tracks: { width: 640, height: 360, vprofile: 'High 10' }, base: { width: 640, height: 360, durationSec: 9 }, ff: '' });
  j = (await v.run(), v.calls.json[0][1]);
  ok(j.videoProfileBad === true && j.remux === false && j.ffmpeg === '', 'probe: High 10 标 videoProfileBad; 无 ffmpeg 时 remux false');
  v = mkProbe({ kind: 'audio', tracks: { audio: 'alac' }, base: { durationSec: 5 }, ff: 'C:\\ffmpeg\\bin\\ffmpeg.exe' });
  j = (await v.run(), v.calls.json[0][1]);
  ok(v.calls.tracks === 1 && j.audioCodec === 'alac' && j.audioLabel === 'ALAC' && j.audioBad === true, 'probe (D-22): 音频分支 mediaTracks 只调用一次 (codec/label/bad 共用结果)');
  v = mkProbe({ tracks: { width: 0, height: 0, vprofile: 'High 10' }, base: { width: 640, height: 360, durationSec: 9 } });
  j = (await v.run(), v.calls.json[0][1]);
  ok(v.calls.tracks === 1 && j.videoProfileBad === true, 'probe (D-22): 视频分支 mediaTracks 只调用一次');
  v = mkProbe({ admin: false, base: { width: 640, height: 480, durationSec: 10 }, ff: 'C:\\ffmpeg\\bin\\ffmpeg.exe' });
  j = (await v.run(), v.calls.json[0][1]);
  ok(v.calls.admin === 1 && j.ffmpeg === '' && j.remux === true && j.width === 640, 'probe (D-23): 非管理员隐去 ffmpeg 绝对路径 (空串), remux 能力位保留');
  v = mkProbe({ admin: true, base: { width: 640, height: 480, durationSec: 10 }, ff: 'C:\\ffmpeg\\bin\\ffmpeg.exe' });
  j = (await v.run(), v.calls.json[0][1]);
  ok(j.ffmpeg === 'C:\\ffmpeg\\bin\\ffmpeg.exe' && j.remux === true, 'probe (D-23): 管理员仍获得 ffmpeg 绝对路径');

  function mkInfo(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], audioProbe: 0, ext: [], token: null };
    const st = o.st || { isFile: () => true, size: 888 };
    const ctx = {
      res: {}, u: new URL('http://x/api/fileinfo' + (o.query || '')),
      user: null,
      resolvePath: () => (o.abs === undefined ? 'X:\\media\\v.mp4' : o.abs),
      fsp: { stat: async () => { if (o.statErr) throw new Error('gone'); return st; } },
      kindOf: () => o.kind || 'video',
      probeAudioInfo: async () => { calls.audioProbe++; return o.audios === undefined ? [{ codec: 'aac' }] : o.audios; },
      clampAudioIdx: () => (o.audioIdx === undefined ? 0 : o.audioIdx),
      playPlan: () => o.plan || { code: 'transcode', lossy: true, lossKind: 'both' },
      playTarget: () => ({ out: 'O', key: 'K' }),
      playCacheHit: () => o.cached || null,
      playLoss: new Map(o.lossEntries || []),
      playReason: () => o.reason || { videoBad: false, audio: 'aac', audioIdx: 99, containerBad: true },
      probeSubInfo: async () => o.sub || { subCount: 1, subs: [{ track: 0 }] },
      probeExtSubs: async (abs, which) => { calls.ext.push(which || 'main'); return which === 'other' ? (o.others || [{ name: 'x.sup', kind: 'sup', why: 'nope' }]) : (o.exts || [{ name: 'a.srt' }]); },
      pathBasename: (p) => String(p).split(/[\\/]/).pop(),
      fileToken: (rel, st2, user) => { calls.token = [rel, st2, user]; return 'TOK'; },
      sendError: (res, st2, msg) => { calls.err.push([st2, msg]); return 'err'; },
      sendJson: (res, st2, obj) => { calls.json.push([st2, obj]); return 'json'; },
    };
    return { calls, run: () => fileinfoRoute.handler(ctx) };
  }
  let f = mkInfo({ abs: null });
  ok(await f.run() === 'err' && f.calls.err[0][0] === 404 && f.calls.err[0][1] === '这个文件不在列表里,或路径越界', 'fileinfo: resolvePath 失败 -> 404');
  f = mkInfo({ statErr: true });
  ok(await f.run() === 'err' && f.calls.err[0][0] === 404 && f.calls.err[0][1] === '文件不存在', 'fileinfo: stat 失败 -> 404');
  f = mkInfo({ st: { isFile: () => false, size: 1 } });
  ok(await f.run() === 'err' && f.calls.err[0][0] === 400 && f.calls.err[0][1] === '这不是文件', 'fileinfo: 非文件 -> 400');
  f = mkInfo({ kind: 'image' });
  j = (await f.run(), f.calls.json[0][1]);
  ok(f.calls.audioProbe === 0 && f.calls.ext.length === 0 && j.extSubs.length === 0 && j.extSubsOther.length === 0 && j.audioIdx === 0, 'fileinfo: 非视频不探音轨/外挂字幕, 回空清单');
  f = mkInfo({ query: '?rel=dir%2Fv.mp4' });
  j = (await f.run(), f.calls.json[0][1]);
  ok(f.calls.audioProbe === 1 && f.calls.ext.join(',') === 'main,other' && f.calls.token[0] === 'dir/v.mp4' && f.calls.token[2] === null, 'fileinfo: 视频探音轨, probeExtSubs 调默认与 other 两次, fileToken(rel,st,user)');
  ok(j.rel === 'dir/v.mp4' && j.name === 'v.mp4' && j.size === 888 && j.direct === '/file?rel=dir%2Fv.mp4&k=TOK', 'fileinfo: rel/name/size/direct 正确', JSON.stringify({ rel: j.rel, name: j.name, direct: j.direct }));
  ok(j.plan === 'transcode' && j.lossy === true && j.lossKind === 'both' && j.tier === null && j.stage === '', 'fileinfo: 未命中缓存 -> 用 playPlan 预测');
  ok(j.audioIdx === 0 && j.audio === 'aac', 'fileinfo: 显式 audioIdx/audio 覆盖 playReason 中的值', JSON.stringify({ audioIdx: j.audioIdx, audio: j.audio }));
  ok(j.subCount === 1 && j.subs.length === 1 && j.extSubs.length === 1 && j.extSubsOther.length === 1 && j.extSubsOther[0].name === 'x.sup', 'fileinfo: 字幕/外挂/不支持清单透传');
  f = mkInfo({ cached: 'O', lossEntries: [['O', { lossy: false, lossKind: '', tier: 1, stage: 'remux' }]], plan: { code: 'transcode', lossy: true, lossKind: 'both' } });
  j = (await f.run(), f.calls.json[0][1]);
  ok(j.plan === 'transcode' && j.lossy === false && j.lossKind === '' && j.tier === 1 && j.stage === 'remux', 'fileinfo: 命中缓存产物 -> lossy/lossKind/tier/stage 以 actual 为准; plan 因预测有损仍为 code', JSON.stringify({ plan: j.plan, lossy: j.lossy, lossKind: j.lossKind, tier: j.tier, stage: j.stage }));
  f = mkInfo({ cached: 'O', lossEntries: [['O', { lossy: false, lossKind: '', tier: 0, stage: 'copy' }]], plan: { code: 'remux', lossy: false, lossKind: '' } });
  j = (await f.run(), f.calls.json[0][1]);
  ok(j.plan === 'remux' && j.lossy === false && j.tier === 0 && j.stage === 'copy', 'fileinfo: 预测与产物均无损 -> plan=remux');
}

/* ---------- 3n. /api/thumb route ---------- */
{
  ok(thumbRoute.path === '/api/thumb' && thumbRoute.methods.join(',') === 'GET,HEAD' && thumbRoute.auth === 'content' &&
    thumbRoute.onMethodMismatch === undefined, 'thumb: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 落到全局方法闸 405)');
  const tt = createRouteTable([thumbRoute]);
  ok(tt.resolve('/api/thumb', 'GET') === thumbRoute && tt.resolve('/api/thumb', 'HEAD') === thumbRoute && tt.resolve('/api/thumb', 'POST') === null, 'thumb: 表中 GET/HEAD 命中, POST 无命中');

  const ABS = 'X:\\media\\a.jpg';
  function mkThumb(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], log: [], serve: [], ensure: [], webp: [], failed: [], cancel: [], on: 0, removed: 0 };
    const headers = {};
    const listeners = {};
    const res = {
      writableFinished: false,
      setHeader: (k, v) => { headers[k] = v; },
    };
    if (o.events) {
      res.on = (ev, fn) => { calls.on++; (listeners[ev] = listeners[ev] || []).push(fn); return res; };
      res.removeListener = (ev, fn) => { calls.removed++; const a = listeners[ev] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); if (!a.length) delete listeners[ev]; return res; };
    }
    const emit = (ev) => { for (const fn of (listeners[ev] || []).slice()) fn(); };
    const api = { calls, headers, res, emit };
    api.run = () => thumbRoute.handler(ctx);
    const ctx = {
      req: o.req || { headers: {} },
      res,
      u: new URL('http://x/api/thumb' + (o.query || '')),
      user: o.user === undefined ? { name: 'bob' } : o.user,
      THUMB_SIZE: 480,
      VIDEO_THUMB_SIZE: 320,
      resolvePath: (rel, usr) => { calls.resolveRel = rel; calls.resolveUser = usr; return o.abs === undefined ? ABS : o.abs; },
      kindOf: () => o.kind || 'image',
      getThumbCfg: () => ({ videoSecond: o.videoSecond === undefined ? 3 : o.videoSecond }),
      thumbFailed: o.thumbFailed || new Map(),
      thumbFailReason: o.thumbFailReason || new Map(),
      fsp: { stat: async () => (o.statErr ? Promise.reject(new Error('gone')) : (o.srcStat || { size: 5, mtimeMs: 1000 })) },

      ensureThumb: async (rel, abs, kind, size, webpOk, token) => {
        calls.ensure.push([rel, abs, kind, size, webpOk, token]);
        if (o.onEnsure) await o.onEnsure(token, api);
        if (o.throws) throw o.throws;
        return o.got || { out: 'O', engine: 'sharp', requested: 'sharp', format: 'jpg' };
      },
      cancelQueuedThumb: (token, reason) => { calls.cancel.push([token, reason]); return o.cancelRet === undefined ? true : o.cancelRet; },
      clientWantsWebp: (req, u) => { calls.webp.push([req, u]); return Boolean(o.webp); },
      getSharpFailed: () => Boolean(o.sharpFailed),
      imageEngineFor: (ext) => { calls.ext = ext; return o.engineFor || 'sharp'; },
      imageEngine: () => o.engine || 'sharp',
      path,
      evictOldest: (map, n) => { calls.failed.push([map.size, n]); },
      THUMB_FAIL_TTL_MS: 600000,
      MIME_BY_THUMB_FMT: { jpg: 'image/jpeg', webp: 'image/webp' },
      serveStatic: (...a) => { calls.serve.push(a); return 'served'; },
      log: (...a) => { calls.log.push(a); },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
    };
    return api;
  }
  let t = mkThumb({ abs: null });
  ok(await t.run() === 'err' && t.calls.err[0][0] === 404 && t.calls.err[0][1] === '这个文件夹不在列表里,或路径越界' && t.calls.ensure.length === 0, 'thumb: resolvePath 失败 -> 404 且不生成');

  t = mkThumb({ query: '?rel=dir/a.jpg&w=96' });
  ok(await t.run() === 'served' && t.calls.resolveRel === 'dir/a.jpg' && t.calls.resolveUser.name === 'bob' && t.calls.ensure[0][0] === 'dir/a.jpg' && t.calls.ensure[0][1] === ABS && t.calls.ensure[0][3] === 96, 'thumb: 图片保留请求宽度 96, ensureThumb 收到 rel/abs/kind/size');
  t = mkThumb({ query: '?rel=dir/a.jpg&w=99999' });
  await t.run();
  ok(t.calls.ensure[0][3] === 1600, 'thumb: w 上限 1600');
  t = mkThumb({ query: '?rel=dir/a.jpg&w=1' });
  await t.run();
  ok(t.calls.ensure[0][3] === 64, 'thumb: w 下限 64');
  t = mkThumb({ query: '?rel=dir/v.mp4&w=96', kind: 'video', webp: true });
  await t.run();
  ok(t.calls.ensure[0][2] === 'video' && t.calls.ensure[0][3] === 320 && t.calls.ensure[0][4] === true && t.calls.webp.length === 1, 'thumb: 视频宽度钳到 VIDEO_THUMB_SIZE, webp 走 clientWantsWebp');

  const STAMP = '5|1000';
  const key = `${ABS}|96|image|${STAMP}`;
  const neg = new Map([[key, Date.now() + 60000]]);
  t = mkThumb({ query: '?rel=a.jpg&w=96', thumbFailed: neg });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 415 && t.calls.json[0][1].error === '这个文件生成缩略图失败过,稍后再试' && t.calls.json[0][1].fallback === 'client' && t.calls.ensure.length === 0, 'thumb: 负缓存未过期 -> 415 fallback client 且不调用 ensureThumb');
  const vkey = `${ABS}|320|video|${STAMP}|7`;
  t = mkThumb({ query: '?rel=a.mp4', kind: 'video', videoSecond: 7, thumbFailed: new Map([[vkey, Date.now() + 60000]]) });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 415, 'thumb: 视频负缓存键含 videoSecond');
  t = mkThumb({ query: '?rel=a.jpg&w=96', thumbFailed: new Map([[key, Date.now() - 1]]) });
  ok(await t.run() === 'served', 'thumb: 负缓存已过期 -> 正常生成');
  t = mkThumb({ query: '?rel=a.jpg&w=480', kind: 'image', thumbFailed: new Map([[key, Date.now() + 60000]]) });
  ok(await t.run() === 'served', 'thumb: 宽度不同不命中负缓存键');

  t = mkThumb({ got: { out: 'OUT.webp', engine: 'sharp', requested: 'legacy', format: 'webp' } });
  ok(await t.run() === 'served' && t.headers['X-Thumb-Engine'] === 'sharp' && t.headers['X-Thumb-Requested'] === 'legacy' && t.headers['X-Thumb-Format'] === 'webp', 'thumb: 成功响应头 X-Thumb-Engine/Requested/Format(webp)');
  const sv = t.calls.serve[0];
  ok(sv[0] === t.calls.serve[0][0] && sv[1] === 'OUT.webp' && sv[2] === 'image/webp' && sv[3] === 'private, max-age=300' && sv[4] && typeof sv[4].headers === 'object', 'thumb: serveStatic 收到 MIME image/webp 与 private, max-age=300');
  t = mkThumb({ got: { out: 'OUT.jpg', format: 'png' } });
  ok(await t.run() === 'served' && t.headers['X-Thumb-Engine'] === undefined && t.headers['X-Thumb-Requested'] === undefined && t.headers['X-Thumb-Format'] === 'jpg' && t.calls.serve[0][2] === 'image/jpeg', 'thumb: 未给 engine/requested 不设头, 未知 format 回落 jpg');

  t = mkThumb({ throws: Object.assign(new Error('no engine'), { status: 501 }) });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 501 && t.calls.json[0][1].error === 'no engine' && t.calls.json[0][1].fallback === 'client' && t.calls.log.length === 0, 'thumb: status 501 -> 501 fallback client, 不记日志不写负缓存');
  t = mkThumb({ throws: Object.assign(new Error('bad'), { status: 415 }) });
  ok(await t.run() === 'json' && t.calls.json[0][0] === 415 && t.calls.json[0][1].error === 'bad' && t.calls.json[0][1].fallback === 'icon' && t.calls.log.length === 0, 'thumb: status 415 -> 415 fallback icon, 不记日志不写负缓存');

  const fm = new Map(), rm = new Map();
  t = mkThumb({ throws: new Error('boom\r\nline2'), thumbFailed: fm, thumbFailReason: rm });
  const before = Date.now();
  ok(await t.run() === 'err' && t.calls.err[0][0] === 500 && t.calls.err[0][1] === '缩略图生成失败' && t.calls.log.length === 1 && t.calls.log[0][0] === 'thumb failed [sharp]:' && t.calls.log[0][1] === '' && t.calls.log[0][2] === 'boom  line2', 'thumb: 一般异常 -> log thumb failed [引擎] + 500 缩略图生成失败, 原因单行化');
  const fv = fm.get(`${ABS}|480|image|${STAMP}`);
  const rv = rm.get(`${ABS}|480|image|${STAMP}`);
  ok(typeof fv === 'number' && fv >= before + 600000 && fv <= Date.now() + 600000, 'thumb: 负缓存写入 failKey -> now + THUMB_FAIL_TTL_MS');
  ok(rv && rv.engine === 'sharp' && rv.reason === 'boom  line2' && rv.rel === '' && rv.at >= before, 'thumb: thumbFailReason 记录 engine/reason/rel/at');

  const fm2 = new Map(), rm2 = new Map();
  t = mkThumb({ throws: Object.assign(new Error('gone'), { status: 404 }), thumbFailed: fm2, thumbFailReason: rm2 });
  ok(await t.run() === 'err' && t.calls.err[0][0] === 404 && t.calls.err[0][1] === '缩略图生成失败' && t.calls.log.length === 1 && fm2.size === 0 && rm2.size === 0, 'thumb: status 404 -> 404 缩略图生成失败, 不写负缓存');

  const many = new Map(); const manyR = new Map();
  t = mkThumb({ throws: new Error('x'), thumbFailed: many, thumbFailReason: manyR, sharpFailed: true });
  await t.run();
  ok(t.calls.log[0][0] === 'thumb failed [sharp+legacy]:' && t.calls.failed.length === 0, 'thumb: sharpFailed -> engineTried sharp+legacy, 未超上限不 evict');
  const many2 = new Map(); const manyR2 = new Map();
  for (let i = 0; i < 2002; i++) many2.set('k' + i, 1);
  for (let i = 0; i < 202; i++) manyR2.set('k' + i, {});
  t = mkThumb({ throws: new Error('x'), thumbFailed: many2, thumbFailReason: manyR2, query: '?rel=z.heic', abs: 'X:\\\\media\\\\z.heic', engineFor: 'legacy' });
  await t.run();
  ok(t.calls.ext === 'heic' && t.calls.log[0][0] === 'thumb failed [legacy]:' && t.calls.failed.length === 2 && t.calls.failed[0][1] === 2000 && t.calls.failed[1][1] === 200, 'thumb: 未用 sharp 且 legacy 扩展名 -> engineTried legacy; 两张表超上限分别 evictOldest 2000/200');
  t = mkThumb({ throws: new Error('x'), engineFor: 'sharp' });
  await t.run();
  ok(t.calls.log[0][0] === 'thumb failed [sharp]:', 'thumb: sharp 可用且该扩展名本来走 sharp -> engineTried sharp');

  /* Q-05: 请求 close 取消仍在排队的缩略图任务 (token 经 ensureThumb 第六参传入). */
  t = mkThumb({ events: true, query: '?rel=dir/a.jpg&w=96' });
  ok(await t.run() === 'served' && t.calls.on === 1 && t.calls.removed === 1 && t.calls.ensure[0][5] && t.calls.ensure[0][5].cancelled === false && t.calls.cancel.length === 0, 'thumb: 成功路径注册 close 监听并传 cancelToken 第六参, 完成后移除监听');
  t.emit('close');
  ok(t.calls.cancel.length === 0, 'thumb: 完成后遗留 close 不再触发取消');
  t = mkThumb({ events: true, onEnsure: async (token, api) => {
    api.res.writableFinished = true;
    api.emit('close');
    return null;
  } });
  ok(await t.run() === 'served' && t.calls.cancel.length === 0 && t.calls.ensure[0][5].cancelled === false && t.calls.removed === 1, 'thumb: writableFinished 为真时 close 不取消 token');
  const tfm = new Map(), trm = new Map();
  t = mkThumb({ events: true, thumbFailed: tfm, thumbFailReason: trm, onEnsure: async (token, api) => {
    api.emit('close');
    const e = new Error('缩略图请求已取消');
    e.cancelled = true;
    throw e;
  } });
  ok(await t.run() === 'err' && t.calls.ensure[0][5].cancelled === true && t.calls.ensure[0][5].reason === '缩略图请求已取消' && t.calls.cancel.length === 1 && t.calls.cancel[0][0] === t.calls.ensure[0][5] && t.calls.cancel[0][1] === '缩略图请求已取消' && t.calls.err[0][0] === 499 && t.calls.err[0][1] === '缩略图请求已取消' && t.calls.log.length === 0 && tfm.size === 0 && trm.size === 0 && t.calls.removed === 1, 'thumb: 排队期间 close -> token.cancelled 置真并调 cancelQueuedThumb(token,原因); cancelled 错误回 499, 不记失败日志不写负缓存, finally 移除监听');
}

/* ---------- 3o. /api/log route ---------- */
{
  ok(logRoute.path === '/api/log' && logRoute.methods.join(',') === 'GET,HEAD' && logRoute.auth === 'content' &&
    logRoute.onMethodMismatch === undefined, 'log: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 落到全局方法闸 405)');
  const lt = createRouteTable([logRoute]);
  ok(lt.resolve('/api/log', 'GET') === logRoute && lt.resolve('/api/log', 'HEAD') === logRoute && lt.resolve('/api/log', 'POST') === null, 'log: 表中 GET/HEAD 命中, POST 无命中');

  function mkLog(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], perm: [], opened: 0, closed: 0, reads: [] };
    const state = { src: o.src === undefined ? Buffer.from('') : Buffer.from(o.src), mtimeMs: o.mtimeMs === undefined ? 111 : o.mtimeMs };
    const fsp = {
      stat: async (file) => {
        if (o.statThrows) throw new Error('gone');
        return { size: state.src.length, mtimeMs: state.mtimeMs, file };
      },
      open: async (file, mode) => {
        calls.opened++; calls.mode = mode;
        if (o.openThrows) throw new Error(o.openThrows);
        return {
          read: async (buf, off, len, pos) => {
            calls.reads.push([off, len, pos]);
            if (o.readThrows) throw new Error(o.readThrows);
            const n = Math.max(0, Math.min(len, state.src.length - pos));
            state.src.copy(buf, off, pos, pos + n);
            return { bytesRead: n };
          },
          close: async () => { calls.closed++; if (o.closeThrows) throw new Error('close'); },
        };
      },
    };
    const ctx = {
      req: o.req || { headers: {} },
      res: {},
      u: new URL('http://x/api/log' + (o.query || '')),
      requireAdmin: (req) => { calls.adminReq = req; return o.adm || { ok: true, viaLocal: true }; },
      admPerm: (req, key) => { calls.perm.push(key); return o.perms ? Boolean(o.perms[key]) : false; },
      adminRedactLog: (t) => t.replace(/USER/g, '<user>'),
      redactLogSecrets: (t) => t.replace(/SECRET/g, '***'),
      LOG_FILES: { out: 'server.out.log', err: 'server.err.log' },
      LOG_DIR: 'C:\\logs',
      path,
      fsp,
      clampInt: (v, min, max, d) => {
        if (v === null || v === undefined || v === '') return d;
        const n = Math.trunc(Number(v));
        if (!Number.isFinite(n)) return d;
        return Math.min(Math.max(n, min), max);
      },
      sendError: (res, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (res, st, obj) => { calls.json.push([st, obj]); return 'json'; },
    };
    const res = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, res, run: () => logRoute.handler(ctx) };
  }

  let g = mkLog({ adm: { ok: false } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '需要管理员才能查看运行日志' && g.calls.perm.length === 0 && g.calls.opened === 0, 'log: requireAdmin 失败 -> 403 需要管理员才能查看运行日志, 不查权限不读文件');
  g = mkLog({ adm: { ok: true, viaLocal: false }, perms: {} });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '未开放[运行日志]查看权限' && g.calls.perm.join(',') === 'log' && g.calls.opened === 0, 'log: 远程无 log 权限 -> 403 未开放[运行日志]查看权限');
  g = mkLog({ adm: { ok: true, viaLocal: true }, query: '?src=bad' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'src 只能是 out / err' && g.calls.opened === 0, 'log: 非法 src -> 400 src 只能是 out / err');

  g = mkLog({ query: '?src=err', statThrows: true });
  let j = (await g.run(), g.res());
  ok(g.calls.json[0][0] === 200 && j.src === 'err' && j.file === path.join('C:\\logs', 'server.err.log') && j.size === 0 && j.off === 0 && j.next === 0 && j.text === '' && j.rotated === false && j.missing === true && j.mtime === undefined, 'log: 本地 stat 失败 -> 200 missing 空段, file 给出完整路径');
  g = mkLog({ adm: { ok: true, viaLocal: false }, perms: { log: true }, statThrows: true });
  j = (await g.run(), g.res());
  ok(g.calls.json[0][0] === 200 && j.missing === true && j.file === undefined && 'file' in j && g.calls.perm.join(',') === 'log,logRaw', 'log: 远程 stat 失败 -> 200 missing, file undefined');

  g = mkLog({ src: 'line1\nline2\n', query: '?off=0&maxKB=8', mtimeMs: 222 });
  j = (await g.run(), g.res());
  ok(j && j.src === 'out' && j.file === path.join('C:\\logs', 'server.out.log') && j.size === 12 && j.off === 0 && j.next === 12 && j.text === 'line1\nline2\n' && j.rotated === false && j.mtime === 222 && j.more === false && j.redacted === false, 'log: 本地 off=0 -> 200 全文, 原始文本, redacted false, 带 file/mtime/more');
  ok(g.calls.opened === 1 && g.calls.closed === 1 && g.calls.mode === 'r' && g.calls.reads[0].join(',') === '0,12,0', 'log: 打开 r, off=0 不多读前字节, 读完关闭句柄');

  g = mkLog({ src: 'hdr USER SECRET\n', query: '?off=0' });
  j = (await g.run(), g.res());
  ok(j.text === 'hdr USER ***\n' && j.redacted === false, 'log: 本地管理员 seeRaw=true -> 仅 redactLogSecrets, 不 adminRedactLog');
  g = mkLog({ src: 'hdr USER SECRET\n', query: '?off=0', adm: { ok: true, viaLocal: false }, perms: { log: true } });
  j = (await g.run(), g.res());
  ok(j.text === 'hdr <user> ***\n' && j.redacted === true && j.file === undefined && 'file' in j && g.calls.perm.join(',') === 'log,logRaw', 'log: 远程无 logRaw -> adminRedactLog 后 redactLogSecrets, redacted true, file undefined');
  g = mkLog({ src: 'hdr USER SECRET\n', query: '?off=0', adm: { ok: true, viaLocal: false }, perms: { log: true, logRaw: true } });
  j = (await g.run(), g.res());
  ok(j.text === 'hdr USER ***\n' && j.redacted === true, 'log: 远程有 logRaw -> 跳过 adminRedactLog, 仍 redactLogSecrets');

  g = mkLog({ src: 'bb\ncc\n', query: '?off=1' });
  j = (await g.run(), g.res());
  ok(j.off === 3 && j.next === 6 && j.text === 'cc\n' && j.size === 6 && j.more === false && g.calls.reads[0].join(',') === '0,6,0', 'log: off 落在行中 (前字节非换行) -> 丢掉半行, off 推进到下一行行首, 只读原文计偏移');
  g = mkLog({ src: 'bb\ncc\n', query: '?off=3' });
  j = (await g.run(), g.res());
  ok(j.off === 3 && j.next === 6 && j.text === 'cc\n' && g.calls.reads[0].join(',') === '0,4,2', 'log: off 正好在行首 (前字节为换行) -> 完整保留首行');
  g = mkLog({ src: 'abcdef', query: '?off=2' });
  j = (await g.run(), g.res());
  ok(j.off === 2 && j.next === 6 && j.text === 'cdef' && j.more === false, 'log: 半行且无后续换行 -> 不丢内容, next 按剩余字节推进');

  g = mkLog({ src: 'abcde', query: '?off=5', adm: { ok: true, viaLocal: false }, perms: { log: true } });
  j = (await g.run(), g.res());
  ok(g.calls.json[0][0] === 200 && j.src === 'out' && j.file === path.join('C:\\logs', 'server.out.log') && j.size === 5 && j.off === 5 && j.next === 5 && j.text === '' && j.rotated === false && j.mtime === 111 && g.calls.opened === 0, 'log: off === size -> 200 空段 (file 始终给出, 即使远程), 不打开文件');
  g = mkLog({ src: 'abcde', query: '?off=0&maxKB=8' });
  j = (await g.run(), g.res());
  ok(j.text === 'abcde' && j.more === false && j.rotated === false, 'log: 小文件全读, more false');

  const big = Buffer.from('h\n' + 'x'.repeat(9999));
  g = mkLog({ src: big, query: '?off=0&maxKB=8' });
  j = (await g.run(), g.res());
  ok(j.size === 10001 && j.off === 0 && j.next === 8192 && j.text.length === 8192 && j.more === true && g.calls.reads[0].join(',') === '0,8192,0', 'log: maxKB=8 -> 只读 8192 字节, more true');
  g = mkLog({ src: big, query: '?off=0&maxKB=1' });
  j = (await g.run(), g.res());
  ok(j.next === 8192 && g.calls.reads[0][1] === 8192, 'log: maxKB 低于下限 8 被夹到 8KB');
  g = mkLog({ src: big, query: '?off=0&maxKB=99999' });
  j = (await g.run(), g.res());
  ok(j.next === 10001 && g.calls.reads[0][1] === 10001 && j.more === false, 'log: maxKB 高于上限 2048 被夹到 2048KB, 小文件全读');
  g = mkLog({ src: big, query: '?off=-5' });
  j = (await g.run(), g.res());
  ok(j.off === 0 && j.next === 10001 && g.calls.reads[0][2] === 0, 'log: 负 off 被夹到 0');

  g = mkLog({ src: 'abcde', query: '?maxKB=8' });
  j = (await g.run(), g.res());
  ok(j.off === 0 && j.text === 'abcde' && j.rotated === false && g.calls.reads[0].join(',') === '0,5,0', 'log: 未给 off -> 默认从 max(0, size - max) 开始, 小文件 off 0');
  const big2 = Buffer.alloc(10000, 'y');
  big2[1807] = 0x0a;
  g = mkLog({ src: big2, query: '?maxKB=8' });
  j = (await g.run(), g.res());
  ok(j.size === 10000 && j.off === 1808 && j.next === 10000 && j.rotated === false && j.text.length === 8192 && g.calls.reads[0].join(',') === '0,8193,1807', 'log: 未给 off 的大文件 -> off = size - 8KB, 多读前 1 字节用于行首判断 (前字节为换行则保留首行)');
  g = mkLog({ src: big2, query: '?off=99999&maxKB=8' });
  j = (await g.run(), g.res());
  ok(j.rotated === true && j.off === 1808 && j.text.length === 8192 && j.next === 10000 && j.more === false, 'log: off > size (轮转) -> 回到 size-max 重读, rotated true');

  g = mkLog({ src: 'ok\\n', query: '?off=0', openThrows: 'locked' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 500 && g.calls.err[0][1] === '读日志失败:locked' && g.calls.closed === 0, 'log: open 失败 -> 500 读日志失败:<msg>');
  g = mkLog({ src: 'ok\\n', query: '?off=0', readThrows: 'io' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 500 && g.calls.err[0][1] === '读日志失败:io' && g.calls.closed === 1, 'log: read 失败 -> 500 且 finally 仍关闭句柄');
  g = mkLog({ src: 'ok\n', query: '?off=0', closeThrows: true });
  j = (await g.run(), g.res());
  ok(j && j.text === 'ok\n' && g.calls.closed === 1, 'log: close 抛错被吞, 不影响已读结果');
}

/* ---------- 3p. /api/playcfg POST route ---------- */
{
  ok(playcfgRoute.path === '/api/playcfg' && playcfgRoute.methods.join(',') === 'POST' && playcfgRoute.auth === 'content' &&
    playcfgRoute.onMethodMismatch === undefined, 'playcfg: 仅 POST, auth content, 未声明 onMethodMismatch (其他方法保持原流向)');
  const pt = createRouteTable([playcfgRoute]);
  ok(pt.resolve('/api/playcfg', 'POST') === playcfgRoute && pt.resolve('/api/playcfg', 'GET') === null && pt.resolve('/api/playcfg', 'DELETE') === null && pt.resolve('/api/playcfg', 'PUT') === null, 'playcfg: 表中仅 POST 命中, GET/DELETE/PUT 不下落消费');

  function mkPc(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], perm: [], audit: [], log: [], hwProbe: [], read: 0, update: 0, reset: 0, hwClear: 0, ffCalls: 0, inspect: null, verify: null, draft: null, checkReq: null, cfgErr: null };
    const req = o.req || { headers: {} };
    const res = {};
    const cfg = o.cfg || { transcoder: 'auto', ffmpeg: '', videoSecond: 3 };
    const ctx = {
      req, res,
      requireAdmin: (r) => { calls.checkReq = r; return o.adm || { ok: true }; },
      admPerm: (r, key) => { calls.perm.push(key); return o.perms ? Boolean(o.perms[key]) : false; },
      readJsonBody: async () => { calls.read++; if (o.bodyErr) throw new Error(o.bodyErr); return o.body === undefined ? {} : o.body; },
      auditToolPath: (...a) => { calls.audit.push(a); },
      getThumbCfg: () => cfg,
      TRANSCODERS: new Set(['auto', 'software', 'hardware']),
      updateThumbCfg: async (fn) => {
        calls.update++;
        if (o.updateErr) throw new Error('disk');
        const draft = Object.assign({}, cfg);
        fn(draft);
        calls.draft = draft;
      },
      hwProbe: { clear: () => { calls.hwClear++; } },
      log: (...a) => { calls.log.push(a); },
      sendJson: (r, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      sendError: (r, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      ffmpegEncoderStatus: () => o.hwStatus || [{ codec: 'libx264', ok: true }],
      ffmpegPath: () => {
        calls.ffCalls++;
        if (o.ffmpegSeq) return o.ffmpegSeq[Math.min(calls.ffCalls - 1, o.ffmpegSeq.length - 1)];
        return o.ff === undefined ? 'C:\\ffmpeg\\ffmpeg.exe' : o.ff;
      },
      HW_ENCODERS: o.hwEncoders || [{ codec: 'h264_nvenc', label: 'NVENC' }, { codec: 'h264_qsv', label: 'QSV' }, { codec: 'h264_amf', label: 'AMF' }],
      hwProbeEncoder: async (ff, he) => {
        calls.hwProbe.push([ff, he.codec]);
        if (o.hwResults && o.hwResults[he.codec]) return o.hwResults[he.codec];
        return { ok: he.codec !== 'h264_qsv', err: he.codec === 'h264_qsv' ? 'no qsv' : '' };
      },
      inspectFfmpegCandidate: (raw, source) => { calls.inspect = [raw, source]; return o.ins || { ok: true, canonical: 'C:\\bin\\ffmpeg.exe' }; },
      verifyFfmpegExe: (p) => { calls.verify = p; return o.vr || { ok: true }; },
      resetFfmpeg: () => { calls.reset++; },
      sendCfgSaveError: (r, e) => { calls.cfgErr = e && e.message; return 'cfgErr'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, req, run: () => playcfgRoute.handler(ctx) };
  }

  let g = mkPc({ adm: { ok: false } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)' && g.calls.perm.length === 0 && g.calls.read === 0 && g.calls.update === 0, 'playcfg: requireAdmin 失败 -> 403 原文案, 不查权限不读 body');
  g = mkPc({ perms: {} });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[视频播放]操作权限, 请联系管理员开放' && g.calls.perm.join(',') === 'play,ffmpegPath' && g.calls.read === 0 && g.calls.audit.length === 0, 'playcfg: play 与 ffmpegPath 都无权限 -> 403 视频播放文案, 拒绝时连 body 都不读');
  g = mkPc({ perms: { play: true }, bodyErr: 'bad json' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'bad json' && g.calls.read === 1 && g.calls.update === 0, 'playcfg: 有权限后 readJsonBody 失败 -> 400 e.message');

  g = mkPc({ perms: { play: true }, body: { action: 'ffmpeg', path: 'C:\\x.exe' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[FFmpeg 路径]操作权限, 请联系管理员开放' && g.calls.audit.length === 1 && g.calls.audit[0][0] === g.req && g.calls.audit[0][1] === 'ffmpeg.path' && g.calls.audit[0][2] === 'C:\\x.exe' && g.calls.audit[0][3] === false && g.calls.audit[0][4] === 403 && g.calls.audit[0][5] === 'perm-denied' && g.calls.update === 0 && g.calls.inspect === null, 'playcfg: action=ffmpeg 但无 ffmpegPath 权限 -> 审计 perm-denied + 403 原文案, 不写配置不探测');
  g = mkPc({ perms: { play: true }, body: { action: 'ffmpeg' } });
  ok(await g.run() === 'err' && g.calls.audit[0][2] === '', 'playcfg: ffmpeg 权限拒绝审计的 path 取 body.path 或空串');
  g = mkPc({ perms: { ffmpegPath: true }, body: { action: 'transcoder', transcoder: 'software' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[视频播放]操作权限, 请联系管理员开放' && g.calls.update === 0 && g.calls.audit.length === 0, 'playcfg: 仅有 ffmpegPath 权限时非 ffmpeg action -> 403 视频播放文案');
  g = mkPc({ perms: { ffmpegPath: true }, body: { action: 'nope' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.audit.length === 0, 'playcfg: 仅 ffmpegPath 权限且 action 未知 -> 仍先 403 视频播放文案 (不泄露 action 校验)');

  g = mkPc({ perms: { play: true }, body: { action: 'nope' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'action 只能是 transcoder / probe / ffmpeg' && g.calls.update === 0 && g.calls.log.length === 0, 'playcfg: 未知 action -> 400 action 只能是 transcoder / probe / ffmpeg');
  g = mkPc({ perms: { play: true }, body: {} });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'action 只能是 transcoder / probe / ffmpeg', 'playcfg: 空 action -> 400 同上');
  g = mkPc({ perms: { play: true }, body: { action: 'transcoder', transcoder: 'bogus' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'transcoder 只能是 auto / software / hardware' && g.calls.update === 0 && g.calls.hwClear === 0 && g.calls.log.length === 0, 'playcfg: transcoder 非法 -> 400 原文案, 不写配置不清缓存');

  const hw = [{ codec: 'libx264', ok: true }];
  g = mkPc({ perms: { play: true }, cfg: { transcoder: 'auto' }, hwStatus: hw, body: { action: 'transcoder', transcoder: 'auto' } });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.transcoder === 'auto' && j.changed === false && j.hardware === hw && g.calls.update === 1 && g.calls.draft.transcoder === 'auto' && g.calls.hwClear === 0 && g.calls.log.length === 0, 'playcfg: transcoder 未变化 -> 200 {transcoder, changed:false, hardware}, 不清缓存不写日志');
  g = mkPc({ perms: { play: true }, cfg: { transcoder: 'auto' }, hwStatus: hw, body: { action: 'transcoder', transcoder: 'software' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.transcoder === 'software' && j.changed === true && j.hardware === hw && g.calls.draft.transcoder === 'software' && g.calls.hwClear === 1 && g.calls.log[0][0] === '转码器档位已改为:软件编码(libx264)', 'playcfg: transcoder -> software 变化 -> changed true, 清 hwProbe 并写日志 软件编码(libx264)');
  g = mkPc({ perms: { play: true }, cfg: { transcoder: 'auto' }, body: { action: 'transcoder', transcoder: '  hardware  ' } });
  j = (await g.run(), g.out());
  ok(j.transcoder === 'hardware' && j.changed === true && g.calls.draft.transcoder === 'hardware' && g.calls.log[0][0] === '转码器档位已改为:只用硬件编码', 'playcfg: transcoder 值先 trim, hardware 日志为 只用硬件编码');
  g = mkPc({ perms: { play: true }, cfg: { transcoder: 'software' }, body: { action: 'transcoder', transcoder: 'auto' } });
  j = (await g.run(), g.out());
  ok(j.transcoder === 'auto' && j.changed === true && g.calls.draft.transcoder === 'auto' && g.calls.hwClear === 1 && g.calls.log[0][0] === '转码器档位已改为:自动(优先硬件)', 'playcfg: software -> auto 变化 -> changed true, 日志为 自动(优先硬件)');

  g = mkPc({ perms: { play: true }, ff: '', body: { action: 'probe' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && Array.isArray(j.items) && j.items.length === 0 && j.probed === 0 && j.ok === 0 && j.hardware && g.calls.hwClear === 0 && g.calls.hwProbe.length === 0 && g.calls.log.length === 0, 'playcfg: probe 无 ffmpeg -> 200 {probed:0, ok:0, items:[], hardware}, 不清缓存不探测');
  g = mkPc({ perms: { play: true }, ff: 'C:\\ff.exe', hwStatus: hw, body: { action: 'probe' },
    hwResults: { h264_nvenc: { ok: true, err: '' }, h264_qsv: { ok: false, err: 'no qsv' }, h264_amf: { ok: true, err: '' } } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.probed === 3 && j.ok === 2 && j.hardware === hw && j.items.length === 3 && j.items[0].name === 'h264_nvenc' && j.items[0].label === 'NVENC' && j.items[0].ok === true && j.items[0].err === '' && j.items[1].name === 'h264_qsv' && j.items[1].ok === false && j.items[1].err === 'no qsv' && j.items[2].name === 'h264_amf' && j.items[2].label === 'AMF' && j.items[2].ok === true, 'playcfg: probe 逐个探测 -> items {name,label,ok,err} 与 probed/ok/hardware 正确');
  ok(g.calls.hwClear === 1 && g.calls.hwProbe.join('|') === 'C:\\ff.exe,h264_nvenc|C:\\ff.exe,h264_qsv|C:\\ff.exe,h264_amf' && g.calls.log[0][0] === '转码器预检完成:硬件编码可用 2/3(NVENC,AMF)' && g.calls.log[0].length === 1, 'playcfg: probe 先清 hwProbe, 顺序探测 HW_ENCODERS, 日志列出可用标签');
  g = mkPc({ perms: { play: true }, ff: 'ff', body: { action: 'probe' }, hwResults: { h264_nvenc: { ok: false, err: 'a' }, h264_qsv: { ok: false, err: 'b' }, h264_amf: { ok: false, err: 'c' } } });
  j = (await g.run(), g.out());
  ok(j.ok === 0 && g.calls.log[0][0] === '转码器预检完成:硬件编码可用 0/3(无)' && j.probed === 3, 'playcfg: probe 全部失败 -> ok 0 且日志括号写 无');

  g = mkPc({ perms: { ffmpegPath: true }, cfg: { transcoder: 'auto', ffmpeg: 'old' }, ff: 'C:\\auto\\ff.exe', body: { action: 'ffmpeg', path: '   ' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ffmpeg === '' && j.active === 'C:\\auto\\ff.exe' && j.auto === true && g.calls.draft.ffmpeg === '' && g.calls.reset === 1 && g.calls.inspect === null && g.calls.log[0][0] === 'ffmpeg 路径已清空,自动探测结果:C:\\auto\\ff.exe', 'playcfg: action=ffmpeg 空 path -> 清空 d.ffmpeg, resetFfmpeg, 自动探测 active, 200 {ffmpeg:"", active:auto, auto:true}');
  ok(g.calls.audit.length === 1 && g.calls.audit[0][1] === 'ffmpeg.path' && g.calls.audit[0][2] === '(auto)' && g.calls.audit[0][3] === true && g.calls.audit[0][4] === 200 && g.calls.audit[0][5] === '', 'playcfg: 清空路径审计 target (auto), ok true, 200');
  g = mkPc({ perms: { ffmpegPath: true }, cfg: { transcoder: 'auto', ffmpeg: 'old' }, ff: '', body: { action: 'ffmpeg', path: '' } });
  j = (await g.run(), g.out());
  ok(j.active === '' && j.auto === true && g.calls.log[0][0] === 'ffmpeg 路径已清空,自动探测结果:没找到', 'playcfg: 清空后自动探测未找到 -> active 空串, 日志写 没找到');

  g = mkPc({ perms: { ffmpegPath: true }, body: { action: 'ffmpeg', path: ' C:\\bad.exe ' }, ins: { ok: false, reason: 'not a file' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个路径用不了:not a file' && g.calls.inspect.join('|') === 'C:\\bad.exe|manual' && g.calls.audit.length === 1 && g.calls.audit[0][2] === 'C:\\bad.exe' && g.calls.audit[0][3] === false && g.calls.audit[0][4] === 400 && g.calls.audit[0][5] === 'not a file' && g.calls.update === 0 && g.calls.reset === 0 && g.calls.verify === null, 'playcfg: ffmpeg inspect 失败 -> 审计 400 reason + 400 这个路径用不了:<reason>, 不写配置不 reset');
  g = mkPc({ perms: { ffmpegPath: true }, body: { action: 'ffmpeg', path: 'C:\\raw.exe' }, ins: { ok: true, canonical: 'C:\\bin\\ffmpeg.exe' }, vr: { ok: false, reason: 'exit 1' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个 ffmpeg 跑不起来:exit 1' && g.calls.verify === 'C:\\bin\\ffmpeg.exe' && g.calls.audit[0][2] === 'C:\\bin\\ffmpeg.exe' && g.calls.audit[0][3] === false && g.calls.audit[0][4] === 400 && g.calls.audit[0][5] === 'exit 1' && g.calls.update === 0 && g.calls.reset === 0, 'playcfg: verifyFfmpegExe 失败 -> 审计 canonical 400 reason + 400 这个 ffmpeg 跑不起来:<reason>, 不写配置');

  g = mkPc({ perms: { ffmpegPath: true }, body: { action: 'ffmpeg', path: 'C:\\raw.exe' }, ffmpegSeq: ['C:\\detected\\ffmpeg.exe'], ins: { ok: true, canonical: 'C:\\bin\\ffmpeg.exe' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ffmpeg === 'C:\\bin\\ffmpeg.exe' && j.active === 'C:\\detected\\ffmpeg.exe' && j.auto === false && g.calls.draft.ffmpeg === 'C:\\bin\\ffmpeg.exe' && g.calls.reset === 1 && g.calls.verify === 'C:\\bin\\ffmpeg.exe' && g.calls.log[0][0] === 'ffmpeg 路径已设为:C:\\bin\\ffmpeg.exe', 'playcfg: ffmpeg 有效路径 -> 写 canonical 配置, resetFfmpeg, 200 {ffmpeg:p, active:探测结果||p, auto:false} + 日志');
  ok(g.calls.audit[0][1] === 'ffmpeg.path' && g.calls.audit[0][2] === 'C:\\bin\\ffmpeg.exe' && g.calls.audit[0][3] === true && g.calls.audit[0][4] === 200 && g.calls.audit[0][5] === '', 'playcfg: 有效路径审计 canonical ok true 200');
  g = mkPc({ perms: { ffmpegPath: true }, body: { action: 'ffmpeg', path: 'C:\\raw.exe' }, ffmpegSeq: [''], ins: { ok: true, canonical: 'C:\\bin\\ffmpeg.exe' } });
  j = (await g.run(), g.out());
  ok(j.active === 'C:\\bin\\ffmpeg.exe' && j.auto === false, 'playcfg: reset 后 ffmpegPath() 为空 -> active 回落 p');

  g = mkPc({ perms: { play: true }, cfg: { transcoder: 'auto' }, body: { action: 'transcoder', transcoder: 'software' }, updateErr: true });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr === 'disk' && g.calls.err.length === 0 && g.calls.json.length === 0 && g.calls.hwClear === 0 && g.calls.log.length === 0, 'playcfg: updateThumbCfg 抛错 -> 经 sendCfgSaveError 返回, 不清缓存不写日志不响应');
  g = mkPc({ perms: { ffmpegPath: true }, cfg: { transcoder: 'auto', ffmpeg: 'old' }, body: { action: 'ffmpeg', path: 'C:\\raw.exe' }, updateErr: true, ins: { ok: true, canonical: 'C:\\bin\\ffmpeg.exe' } });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr === 'disk' && g.calls.reset === 0 && g.calls.audit.length === 0, 'playcfg: ffmpeg 写配置失败 -> sendCfgSaveError, 不 reset 不写成功审计');
}

/* ---------- 3q. /api/searchcfg GET/HEAD route ---------- */
{
  ok(searchcfgRoute.path === '/api/searchcfg' && searchcfgRoute.methods.join(',') === 'GET,HEAD' && searchcfgRoute.auth === 'content' &&
    searchcfgRoute.onMethodMismatch === undefined, 'searchcfg: GET/HEAD, auth content, 未声明 onMethodMismatch (POST 由上方内联分支处理, 其他方法保持原流向)');
  const st = createRouteTable([searchcfgRoute]);
  ok(st.resolve('/api/searchcfg', 'GET') === searchcfgRoute && st.resolve('/api/searchcfg', 'HEAD') === searchcfgRoute && st.resolve('/api/searchcfg', 'POST') === null && st.resolve('/api/searchcfg', 'DELETE') === null, 'searchcfg: 表中 GET/HEAD 命中, POST/DELETE 不下落消费');

  function baseRt() {
    return {
      searchScan: { files: 10, dirs: 2, running: false, hitLimit: false, limitUsed: 5, error: '', dirsDone: 3, pendingDirs: 1, scanRoots: ['a', 'b'], scanMs: 77 },
      searchIdxLoaded: true, searchEngineApplied: 'auto',
      searchLast: { engine: 'auto', ms: 12, at: 1000, q: 'abc', err: '', fellBack: false, fails: 0 },
    };
  }
  // T-20261230-07 (A-01): mock rootsFor must filter exactly like server.js rootsFor(user):
  // null = local (all), ''/missing = none, string = users list match, omitted users = all.
  function filterRoots(all, user) {
    if (user === null) return all.slice();
    if (typeof user !== 'string' || user === '') return [];
    return all.filter((r) => {
      const us = r.users;
      if (us === undefined || us === null) return true;
      if (!us.length) return false;
      return us.some((x) => String(x).toLowerCase() === user.toLowerCase());
    });
  }
  const scRoots = [{ name: '电影', users: ['boss'] }, { name: 'music' }];
  function mkSc(opt) {
    const o = opt || {};
    const calls = { json: [], probe: 0, apply: [], rt: 0, roots: 0, rootsFor: 0, rootsArg: undefined, mode: 0, order: [], admin: 0, permKeys: [] };
    const req = o.req || { headers: {} };
    const rootsData = o.roots || scRoots;
    const ctx = {
      req, res: {}, u: new URL('http://x/api/searchcfg' + (o.query || '')),
      user: o.user === undefined ? null : o.user,
      requireAdmin: (rq) => {
        calls.admin++;
        calls.order.push('admin');
        const out = o.admin === false ? { ok: false, reason: 'denied' }
          : { ok: true, viaLocal: o.viaLocal !== false, user: o.viaLocal === false ? (o.user === undefined ? null : o.user) : null, role: 'admin' };
        rq.__adm = out;
        return out;
      },
      admPerm: (rq, key) => {
        calls.permKeys.push(key);
        calls.order.push('perm');
        // admPerm in server.js reads req.__adm; mock enforces requireAdmin ran first.
        if (!rq.__adm || rq.__adm.ok !== true) return false;
        return o.perm === undefined ? true : o.perm === true;
      },
      rootsFor: (user) => { calls.rootsFor++; calls.rootsArg = user; calls.order.push('rootsFor'); return filterRoots(rootsData, user); },
      evProbe: async () => { calls.probe++; calls.order.push('probe'); if (o.probeErr !== undefined) throw new Error(o.probeErr); return o.probeResult || { ok: true }; },
      evApplyProbe: (r) => { calls.apply.push(r); calls.order.push('apply'); },
      getSearchRuntime: () => { calls.rt++; calls.order.push('rt'); return o.rt || baseRt(); },
      getSearchCfg: () => o.cfg || { resultMax: 100, engine: 'auto' },
      SEARCH_CFG_DEFAULT: { resultMax: 100, engine: 'auto' },
      searchCfgEffective: () => o.effective || { resultMax: 100, engine: 'auto' },
      SEARCH_ENV: o.env || { FOO: 'bar' },
      SEARCH_CFG_FILE: 'C:\\cfg\\search.json',
      SEARCH_IDX_FILE: 'C:\\cfg\\search.idx',
      indexStat: () => ({ size: 123, mtime: 456 }),
      getRoots: () => { calls.roots++; calls.order.push('getRoots'); return rootsData; },
      searchReady: () => (o.ready === undefined ? true : o.ready),
      searchIdxFresh: () => (o.fresh === undefined ? true : o.fresh),
      searchEngineMode: () => { calls.mode++; return o.mode || 'auto'; },
      rootsCoveredByIndex: () => (o.covered === undefined ? true : o.covered),
      evStatus: () => o.ev || { ok: true, ver: '1.5' },
      sendJson: (r, status, obj) => { calls.json.push([status, obj]); return 'json'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, run: () => searchcfgRoute.handler(ctx) };
  }

  let g = mkSc();
  let j = (await g.run(), g.out());
  ok(g.calls.json.length === 1 && g.calls.json[0][0] === 200 && j && g.calls.probe === 0 && g.calls.apply.length === 0 && j.probed === false && g.calls.rt === 1, 'searchcfg: 无 probe -> 200, probed false, 不调 evProbe/evApplyProbe, 读一次运行时');
  const cfgDefault = { resultMax: 100, engine: 'auto' };
  g = mkSc({ cfg: cfgDefault, effective: { resultMax: 100, engine: 'auto', resultSkip: 4 }, env: { B: 1, A: 2 }, ev: { ok: true, ver: '1.5' } });
  j = (await g.run(), g.out());
  ok(j.cfg === cfgDefault && j.defaults && j.defaults.resultMax === 100 && j.effective.resultSkip === 4 && j.envLocked.join(',') === 'B,A' && j.envValues.B === 1 && j.envValues.A === 2 && j.file === 'C:\\cfg\\search.json' && j.probed === false, 'searchcfg: 顶层 cfg/defaults/effective/envLocked(Object.keys)/envValues/file/probed 保持');
  ok(j.status.indexFile === 'C:\\cfg\\search.idx' && j.status.size === 123 && j.status.mtime === 456 && j.status.rootCount === 2 && j.status.rootNames.join(',') === '电影,music' && g.calls.rootsFor === 1 && g.calls.rootsArg === null && g.calls.roots === 0,
    'searchcfg: status.indexFile 先于 indexStat() 展开, rootCount/rootNames 取 rootsFor(user) 一次 (本机 user null 全量), 不再调 getRoots()');
  ok(j.status.indexed === 10 && j.status.dirs === 2 && j.status.ready === true && j.status.scanning === false && j.status.stale === false && j.status.hitLimit === false && j.status.limitUsed === 5 && j.status.scanError === '' && j.status.indexLoaded === true, 'searchcfg: 索引计数/就绪/扫描/过期/触顶/加载态来自运行时对象与函数');
  ok(j.status.dirsDone === 3 && j.status.pendingDirs === 1 && j.status.indexRoots.join(',') === 'a,b' && j.status.indexScanMs === 77 && j.status.engine === 'auto' && j.status.indexMaintained === true && j.status.indexCoversRoots === true && j.status.engineApplied === 'auto' && j.status.enginePendingRestart === false, 'searchcfg: 扫描进度/索引覆盖/引擎与待重启状态保持');
  ok(j.status.lastQuery.engine === 'auto' && j.status.lastQuery.ms === 12 && j.status.lastQuery.at === 1000 && j.status.lastQuery.q === 'abc' && j.status.lastQuery.err === '' && j.status.lastQuery.fellBack === false && j.status.lastQuery.fails === 0 && j.status.everything.ver === '1.5', 'searchcfg: lastQuery 字段映射与 everything 透传保持');
  ok(g.calls.mode === 3, 'searchcfg: searchEngineMode() 在原三处各调用一次 (engine, indexMaintained, enginePendingRestart)');

  const pr = { ok: true, ver: '2.0' };
  g = mkSc({ query: '?probe=1', probeResult: pr });
  j = (await g.run(), g.out());
  ok(g.calls.probe === 1 && g.calls.apply.length === 1 && g.calls.apply[0] === pr && j.probed === true && g.calls.order.join(',') === 'admin,perm,probe,apply,rt,rootsFor' && j.status.everything.ver === '1.5',
    'searchcfg: ?probe=1 本机管理员先 requireAdmin, 再 admPerm(search), 再 evProbe(), evApplyProbe(结果), 之后读运行时并回包, probed true');
  g = mkSc({ query: '?probe=1&x=2', probeErr: 'boom' });
  j = (await g.run(), g.out());
  ok(g.calls.probe === 1 && g.calls.apply.length === 1 && g.calls.apply[0].ok === false && g.calls.apply[0].reason === '探活失败:boom' && j.probed === true && g.calls.json[0][0] === 200,
    'searchcfg: ?probe=1 授权路径探活抛错 -> apply {ok:false, reason:"探活失败:"+msg}, 仍 200 且 probed true');
  g = mkSc({ query: '?probe=0' });
  j = (await g.run(), g.out());
  ok(g.calls.probe === 0 && g.calls.apply.length === 0 && j.probed === false, 'searchcfg: probe 值不是 1 不探活');
  g = mkSc({ query: '?probe=true' });
  j = (await g.run(), g.out());
  ok(g.calls.probe === 0 && j.probed === false, 'searchcfg: probe=true 不触发探活 (严格等于 1)');

  g = mkSc({ ready: false, fresh: false, covered: false });
  j = (await g.run(), g.out());
  ok(j.status.ready === false && j.status.stale === true && j.status.indexCoversRoots === false, 'searchcfg: ready false / fresh false -> stale true / covered false 透传');
  g = mkSc({ mode: 'everything', rt: Object.assign(baseRt(), { searchEngineApplied: 'auto' }) });
  j = (await g.run(), g.out());
  ok(j.status.engine === 'everything' && j.status.indexMaintained === false && j.status.engineApplied === 'auto' && j.status.enginePendingRestart === true, 'searchcfg: 模式 everything -> indexMaintained false; 生效 auto 与当前不同 -> enginePendingRestart true');
  g = mkSc({ mode: 'everything', rt: Object.assign(baseRt(), { searchEngineApplied: '' }) });
  j = (await g.run(), g.out());
  ok(j.status.enginePendingRestart === false, 'searchcfg: engineApplied 为空 -> enginePendingRestart false');
  g = mkSc({ mode: 'index', rt: Object.assign(baseRt(), { searchEngineApplied: 'index' }) });
  j = (await g.run(), g.out());
  ok(j.status.indexMaintained === true && j.status.enginePendingRestart === false && j.status.engineApplied === 'index', 'searchcfg: 模式 index 与生效一致 -> indexMaintained true, 无待重启');

  const sparse = baseRt();
  sparse.searchScan = { files: 0, dirs: 0, running: true, error: 'disk full' };
  sparse.searchLast = { engine: 'auto', ms: 1, at: 2, q: 'q' };
  sparse.searchIdxLoaded = false;
  g = mkSc({ rt: sparse });
  j = (await g.run(), g.out());
  ok(j.status.scanning === true && j.status.scanError === 'disk full' && j.status.dirsDone === 0 && j.status.pendingDirs === 0 && j.status.indexRoots.length === 0 && j.status.indexScanMs === 0 && j.status.indexLoaded === false && j.status.lastQuery.err === '' && j.status.lastQuery.fellBack === false && j.status.lastQuery.fails === 0, 'searchcfg: 运行时字段缺省 -> error 原样/扫描进度归零/indexRoots 空数组/indexLoaded false/lastQuery 可选字段回落');

  const rtA = baseRt(); rtA.searchScan.files = 1;
  const rtB = baseRt(); rtB.searchScan.files = 2; rtB.searchIdxLoaded = false;
  g = mkSc({ rt: rtA });
  j = (await g.run(), g.out());
  const first = j.status.indexed;
  g = mkSc({ rt: rtB });
  j = (await g.run(), g.out());
  ok(first === 1 && j.status.indexed === 2 && j.status.indexLoaded === false, 'searchcfg: 运行时状态经 getter 每次取最新, 非捕获旧值');

  /* ---- T-20261230-07 (A-01): admin identity / roots / probe gating ---- */
  const adminRt = baseRt();
  adminRt.searchScan.scanRoots = ['电影', 'music', 'secret-root'];
  adminRt.searchScan.error = 'E:\\LanShelf\\data\\search.idx 写入失败';
  adminRt.searchLast = { engine: 'auto', ms: 7, at: 2000, q: 'admin-query', err: 'E:\\LanShelf\\err', fellBack: false, fails: 0 };

  // (a) remote admin session with search perm: full fields + probe allowed
  g = mkSc({ user: 'boss', viaLocal: false, admin: true, perm: true, query: '?probe=1', probeResult: pr, rt: adminRt });
  j = (await g.run(), g.out());
  ok(j.probed === true && g.calls.probe === 1 && g.calls.apply.length === 1 && g.calls.admin === 1 && g.calls.permKeys.join(',') === 'search' &&
    g.calls.order.join(',') === 'admin,perm,probe,apply,rt,rootsFor' && g.calls.rootsArg === 'boss',
    'searchcfg(A-01): 远程管理员+search 权限 -> 先 requireAdmin 再 admPerm(search), ?probe=1 探活并 probed true');
  ok(j.file === 'C:\\cfg\\search.json' && j.status.indexFile === 'C:\\cfg\\search.idx' &&
    j.status.rootCount === 2 && j.status.rootNames.join(',') === '电影,music' &&
    j.status.indexRoots.join(',') === '电影,music,secret-root' && j.status.scanError === 'E:\\LanShelf\\data\\search.idx 写入失败' &&
    j.status.lastQuery && j.status.lastQuery.q === 'admin-query' && j.status.lastQuery.err === 'E:\\LanShelf\\err',
    'searchcfg(A-01): 远程管理员保持完整 file/indexFile/rootNames/indexRoots/scanError/lastQuery');

  // (b) remote ordinary content user: visible roots only, sensitive fields hidden, probe denied
  const viewerRt = baseRt();
  viewerRt.searchScan.scanRoots = ['电影', 'music', 'secret-root'];
  viewerRt.searchScan.error = 'E:\\secret\\search.idx 写入失败';
  viewerRt.searchLast = { engine: 'auto', ms: 9, at: 3000, q: 'secret-query-word', err: 'E:\\secret\\query-err', fellBack: true, fails: 2 };
  g = mkSc({ user: 'viewer', viaLocal: false, admin: false, perm: true, query: '?probe=1', probeErr: 'boom', rt: viewerRt });
  j = (await g.run(), g.out());
  ok(g.calls.admin === 1 && g.calls.permKeys.length === 0 && g.calls.probe === 0 && g.calls.apply.length === 0 &&
    g.calls.json[0][0] === 200 && j.probed === false,
    'searchcfg(A-01): 远程普通内容用户 ?probe=1 -> 200, probed false, 不调 admPerm/evProbe/evApplyProbe');
  ok(j.status.rootCount === 1 && j.status.rootNames.join(',') === 'music' && j.status.indexRoots.join(',') === 'music' &&
    g.calls.rootsArg === 'viewer' && g.calls.roots === 0,
    'searchcfg(A-01): 内容用户 rootCount/rootNames/indexRoots 只含可见根 (不可见根名不出现)');
  ok(j.file === '' && j.status.indexFile === '' && j.status.scanError === '' && j.status.lastQuery === null,
    'searchcfg(A-01): 内容用户 file/indexFile/scanError 置空, lastQuery 置 null');
  const viewerJson = JSON.stringify(j);
  ok(viewerJson.indexOf('电影') < 0 && viewerJson.indexOf('secret-root') < 0 && viewerJson.indexOf('secret-query-word') < 0 &&
    viewerJson.indexOf('C:\\\\cfg') < 0 && viewerJson.indexOf('E:\\\\secret') < 0 && viewerJson.indexOf('query-err') < 0,
    'searchcfg(A-01): 内容用户响应 JSON 全文不含不可见根名/绝对路径/查询词/错误路径');

  // (c) admin session without search perm: full fields, probe denied
  g = mkSc({ user: 'boss', viaLocal: false, admin: true, perm: false, query: '?probe=1', rt: adminRt });
  j = (await g.run(), g.out());
  ok(g.calls.admin === 1 && g.calls.permKeys.join(',') === 'search' && g.calls.probe === 0 && g.calls.apply.length === 0 &&
    g.calls.json[0][0] === 200 && j.probed === false && g.calls.order.join(',') === 'admin,perm,rt,rootsFor',
    'searchcfg(A-01): 有管理会话但 search=false -> 不探活, probed false, 仍 200 缓存状态');
  ok(j.file === 'C:\\cfg\\search.json' && j.status.indexFile === 'C:\\cfg\\search.idx' &&
    j.status.scanError === 'E:\\LanShelf\\data\\search.idx 写入失败' && j.status.lastQuery && j.status.lastQuery.q === 'admin-query' &&
    j.status.rootNames.join(',') === '电影,music' && j.status.indexRoots.join(',') === '电影,music,secret-root',
    'searchcfg(A-01): isAdmin true 时字段完整 (即使 admPerm(search) 为 false)');

  // (d) authorized remote probe throwing still returns 200 + probed true
  g = mkSc({ user: 'boss', viaLocal: false, admin: true, perm: true, query: '?probe=1', probeErr: 'remote-boom' });
  j = (await g.run(), g.out());
  ok(g.calls.probe === 1 && g.calls.apply.length === 1 && g.calls.apply[0].ok === false &&
    g.calls.apply[0].reason === '探活失败:remote-boom' && j.probed === true && g.calls.json[0][0] === 200,
    'searchcfg(A-01): 授权远程管理员探活抛错 -> apply {ok:false, reason:"探活失败:"+msg}, 仍 200 且 probed true');
}

/* ---------- 3r. /api/searchcfg POST route ---------- */
{
  ok(searchcfgPostRoute.path === '/api/searchcfg' && searchcfgPostRoute.methods.join(',') === 'POST' && searchcfgPostRoute.auth === 'content' &&
    searchcfgPostRoute.onMethodMismatch === undefined, 'searchcfg-post: 仅 POST, auth content, 未声明 onMethodMismatch');
  const stab = createRouteTable([searchcfgRoute, searchcfgPostRoute]);
  ok(stab.resolve('/api/searchcfg', 'GET') === searchcfgRoute && stab.resolve('/api/searchcfg', 'HEAD') === searchcfgRoute && stab.resolve('/api/searchcfg', 'POST') === searchcfgPostRoute && stab.resolve('/api/searchcfg', 'DELETE') === null && stab.resolve('/api/searchcfg', 'PUT') === null, 'searchcfg-post: 同路径两条路由按方法分派, GET/HEAD -> searchcfg, POST -> searchcfg-post, 其他不下落');

  function mkSp(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], perm: [], log: [], bcast: [], applied: [], read: 0, update: 0, reindex: 0, del: 0, draft: null, cfgErr: null, checkReq: null };
    const req = o.req || { headers: {} };
    const defaults = o.defaults || { engine: 'auto', a: 1, b: 2 };
    const current = o.current || { engine: 'auto', a: 0, b: 0 };
    const ctx = {
      req, res: {},
      requireAdmin: (r) => { calls.checkReq = r; return o.adm || { ok: true }; },
      admPerm: (r, key) => { calls.perm.push(key); return o.perms === undefined ? true : Boolean(o.perms); },
      readJsonBody: async () => { calls.read++; if (o.bodyErr) throw new Error(o.bodyErr); return o.body === undefined ? {} : o.body; },
      reindexSearch: () => { calls.reindex++; return o.reindexResult || { had: true, freed: 2048 }; },
      deleteSearchIdx: () => { calls.del++; return o.delResult || { ok: true, had: true, freed: 1024 }; },
      log: (...a) => { calls.log.push(a); },
      fmtBytes: (n) => 'FMT(' + n + ')',
      broadcastInvalidate: (keys) => { calls.bcast.push(keys); },
      sendJson: (r, st, obj) => { calls.json.push([st, obj]); return 'json'; },
      indexStat: () => ({ size: 99, mtime: 123 }),
      SEARCH_CFG_DEFAULT: defaults,
      updateSearchCfg: async (fn) => {
        calls.update++;
        if (o.updateErr) throw new Error('disk');
        const before = Object.assign({}, current);
        const draft = Object.assign({}, current);
        fn(draft);
        calls.draft = draft;
        return { before, next: draft };
      },
      applySearchCfgChange: (b, n) => { calls.applied.push([b, n]); return o.info || { needReindex: true }; },
      searchCfgEffective: () => o.effective || { engine: 'auto', a: 1, b: 2 },
      SEARCH_ENV: o.env || { A: '1', B: '2' },
      sendCfgSaveError: (r, e) => { calls.cfgErr = e && e.message; return 'cfgErr'; },
      sendError: (r, st, msg) => { calls.err.push([st, msg]); return 'err'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, req, run: () => searchcfgPostRoute.handler(ctx) };
  }

  let g = mkSp({ adm: { ok: false } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)' && g.calls.perm.length === 0 && g.calls.read === 0, 'searchcfg-post: requireAdmin 失败 -> 403 原文案, 不查权限不读 body');
  g = mkSp({ perms: false });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '未开放[搜索与索引]操作权限' && g.calls.perm.join(',') === 'search' && g.calls.read === 0 && g.calls.update === 0, 'searchcfg-post: 无 search 权限 -> 403 未开放[搜索与索引]操作权限, 不读 body');
  g = mkSp({ bodyErr: 'bad json' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'bad json' && g.calls.read === 1 && g.calls.update === 0, 'searchcfg-post: readJsonBody 失败 -> 400 e.message');
  g = mkSp({ perms: false, bodyErr: 'bad json' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.read === 0, 'searchcfg-post: 权限拒绝发生在读 body 之前 (坏 body 也先 403)');

  const def = { engine: 'auto', a: 1, b: 2 };
  g = mkSp({ defaults: def, current: { engine: 'auto', a: 0, b: 0 }, effective: { engine: 'auto', a: 1, b: 2 }, env: { X: 'x', Y: 'y' }, body: {} });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.update === 1 && g.calls.draft.engine === 'auto' && g.calls.draft.a === 0 && g.calls.draft.b === 0 && g.calls.applied.length === 1 && g.calls.applied[0][0].a === 0 && g.calls.applied[0][1].a === 0, 'searchcfg-post: 缺 action 视为 set; body.cfg 缺失 -> incoming {} 不覆盖任何键');
  ok(j.cfg === g.calls.draft && j.defaults === def && j.effective.engine === 'auto' && j.envLocked.join(',') === 'X,Y' && j.needReindex === true && g.calls.log[0][0] === '搜索设置已更新:' + JSON.stringify(g.calls.draft) && g.calls.log[0].length === 1, 'searchcfg-post: set 成功 -> 200 {cfg:next, defaults, effective, envLocked, ...info}, 日志 搜索设置已更新:<JSON next>');

  g = mkSp({ defaults: def, current: { engine: 'auto', a: 0, b: 0 }, body: { action: 'set', cfg: { a: 5, z: 9, b: undefined, engine: 'index' } } });
  j = (await g.run(), g.out());
  ok(g.calls.draft.a === 5 && g.calls.draft.engine === 'index' && g.calls.draft.b === 0 && g.calls.draft.z === undefined && Object.keys(g.calls.draft).sort().join(',') === 'a,b,engine', 'searchcfg-post: set 仅复制 SEARCH_CFG_DEFAULT 的键且 incoming 值非 undefined 才写 (含 engine 键, 忽略未知键)');
  g = mkSp({ defaults: def, current: { engine: 'auto', a: 0, b: 0 }, body: { action: 'set', cfg: 'not-an-object' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.draft.a === 0 && g.calls.draft.b === 0 && g.calls.draft.engine === 'auto', 'searchcfg-post: set 时 body.cfg 非对象 -> incoming {} 不写任何键');
  g = mkSp({ defaults: def, current: { engine: 'auto', a: 0, b: 0 }, body: { action: 'set', cfg: { a: -1, b: 'x' } } });
  j = (await g.run(), g.out());
  ok(g.calls.draft.a === -1 && g.calls.draft.b === 'x' && j.cfg === g.calls.draft, 'searchcfg-post: set 不做值校验, 原样写入 default 键 (校验由配置层负责)');

  g = mkSp({ defaults: def, current: { engine: 'index', a: 0, b: 0 }, effective: { engine: 'index', a: 1, b: 2 }, env: { E: '1' }, body: { action: 'defaults' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.update === 1 && g.calls.draft.engine === 'index' && g.calls.draft.a === 1 && g.calls.draft.b === 2 && g.calls.applied.length === 1 && g.calls.log[0][0] === '搜索设置已恢复默认:' + JSON.stringify(g.calls.draft) && j.cfg === g.calls.draft && j.defaults === def && j.effective.engine === 'index' && j.envLocked.join(',') === 'E' && j.needReindex === true, 'searchcfg-post: defaults 恢复默认上限/节奏但不覆盖 engine, 写日志 搜索设置已恢复默认:<JSON next>, 200 字段完整');
  ok(Object.keys(g.calls.draft).join(',') === 'engine,a,b', 'searchcfg-post: defaults 写入后不残留 engine 默认以外的多余键, 默认表对象未被改动');

  g = mkSp({ body: { action: 'set', cfg: { a: 3 } }, updateErr: true });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr === 'disk' && g.calls.log.length === 0 && g.calls.json.length === 0 && g.calls.applied.length === 0, 'searchcfg-post: set 保存失败 -> sendCfgSaveError 返回, 不写日志不响应');
  g = mkSp({ body: { action: 'defaults' }, updateErr: true });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr === 'disk' && g.calls.log.length === 0 && g.calls.json.length === 0 && g.calls.applied.length === 0, 'searchcfg-post: defaults 保存失败 -> sendCfgSaveError 返回, 不写日志不响应');

  g = mkSp({ body: { action: 'reindex' }, reindexResult: { had: true, freed: 2048 } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.reindex === 1 && g.calls.del === 0 && g.calls.update === 0 && g.calls.bcast.length === 1 && g.calls.bcast[0].join(',') === 'sridx' && g.calls.log[0][0] === '搜索索引已重建:丢掉旧的 FMT(2048)' && j.removed === true && j.freed === 2048 && j.size === 99 && j.mtime === 123, 'searchcfg-post: reindex 成功 -> 重建日志/广播 sridx/200 {removed, freed, ...indexStat}');
  g = mkSp({ body: { action: 'reindex' }, reindexResult: { had: false, freed: 0 } });
  j = (await g.run(), g.out());
  ok(g.calls.log[0][0] === '搜索索引已重建:之前还没有索引' && j.removed === false && j.freed === 0 && g.calls.bcast[0].join(',') === 'sridx', 'searchcfg-post: reindex 无旧索引 -> 日志 之前还没有索引, 仍广播 sridx');

  g = mkSp({ body: { action: 'deleteidx' }, delResult: { ok: true, had: true, freed: 1024 } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.del === 1 && g.calls.reindex === 0 && g.calls.update === 0 && g.calls.bcast[0].join(',') === 'sridx' && g.calls.log[0][0] === '搜索索引已删除:腾出 FMT(1024)' && j.removed === true && j.freed === 1024 && j.size === 99 && j.mtime === 123, 'searchcfg-post: deleteidx 成功 -> 删除日志/广播 sridx/200 {removed, freed, ...indexStat}');
  g = mkSp({ body: { action: 'deleteidx' }, delResult: { ok: true, had: false, freed: 0 } });
  j = (await g.run(), g.out());
  ok(g.calls.log[0][0] === '搜索索引已删除:之前还没有索引' && j.removed === false && g.calls.bcast[0].join(',') === 'sridx', 'searchcfg-post: deleteidx 无旧索引 -> 日志 之前还没有索引, 仍广播 sridx');
  g = mkSp({ body: { action: 'deleteidx' }, delResult: { ok: false, reason: 'busy' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 409 && g.calls.err[0][1] === '正在扫描/重建索引,等它结束再删(不然扫完又会把文件写回来)' && g.calls.log.length === 0 && g.calls.bcast.length === 0 && g.calls.json.length === 0, 'searchcfg-post: deleteidx 正在扫描 -> 409 原文案, 不写日志不广播不响应');

  g = mkSp({ body: { action: 'unknown' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'action 只能是 set / defaults / reindex / deleteidx' && g.calls.update === 0 && g.calls.reindex === 0 && g.calls.del === 0 && g.calls.log.length === 0, 'searchcfg-post: 未知 action -> 400 action 只能是 set / defaults / reindex / deleteidx');
  g = mkSp({ body: { action: null } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.update === 1 && g.calls.log[0][0].startsWith('搜索设置已更新:'), 'searchcfg-post: action 为 null -> String(body.action || "set") 视为 set');
}

/* ---------- 3r1. memory-guard RSS 软阈值 ---------- */
{
  ok(DEFAULT_WARN_MB === 384 && DEFAULT_ACTION_MB === 512, 'memory-guard: 默认阈值 warn 384 MB / action 512 MB');
  const events = [];
  const g = createMemoryGuard({ warnMB: 100, actionMB: 200, onTransition: (next, prev, rss) => events.push([next, prev, rss]) });
  const MB = 1024 * 1024;
  let r = g.evaluate(50 * MB);
  ok(r.level === 'ok' && r.rssMB === 50 && r.warnMB === 100 && r.actionMB === 200 && g.transitions === 0 && events.length === 0, 'memory-guard: 低于 warn 为 ok 不触发回调');
  r = g.evaluate(120 * MB);
  ok(r.level === 'warn' && g.level === 'warn' && g.transitions === 1 && events[0].join(',') === 'warn,ok,120', 'memory-guard: 达到 warn 触发 warn,ok,120');
  r = g.evaluate(150 * MB);
  ok(r.level === 'warn' && g.transitions === 1 && events.length === 1, 'memory-guard: warn 区间内不重复回调');
  r = g.evaluate(250 * MB);
  ok(r.level === 'action' && g.transitions === 2 && events[1].join(',') === 'action,warn,250', 'memory-guard: 达到 action 触发 action,warn,250');
  r = g.evaluate(350 * MB);
  ok(r.level === 'action' && g.transitions === 2 && events.length === 2, 'memory-guard: action 区间内不重复回调');
  r = g.evaluate(80 * MB);
  ok(r.level === 'ok' && g.transitions === 3 && events[2].join(',') === 'ok,action,80', 'memory-guard: 降回 ok 触发 ok,action,80');
  const g2 = createMemoryGuard({ warnMB: 100, actionMB: 50, onTransition: () => { throw new Error('cb boom'); } });
  ok(g2.actionMB === 100 && g2.evaluate(120 * MB).level === 'action' && g2.evaluate(130 * MB).level === 'action' && g2.transitions === 1, 'memory-guard: actionMB 小于 warnMB 时夹到 warnMB, 回调抛错被吞且不重复计数');
  let badErr = null;
  try { createMemoryGuard({}).evaluate('not-a-number'); } catch (e) { badErr = e; }
  ok(badErr === null, 'memory-guard: 非数字 rss 视为 0 不抛错');
  const guardSrv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(guardSrv.includes("require('./src/memory-guard')") && guardSrv.includes('const memoryGuard = createMemoryGuard({') && guardSrv.includes('rssLevel: g.level, rssWarnMB: g.warnMB, rssActionMB: g.actionMB, rssTransitions: g.transitions,'), 'server 接入 memory-guard 并在 /api/stats memory 暴露软阈值字段');
  ok(guardSrv.includes('try { listCache.clear(); listCacheBytes = 0; } catch (_)') && guardSrv.includes('onTransition: (next, prev, rssMB) => {'), 'server action 级别清理非关键 listCache 并记软阈值迁移日志');
  ok(guardSrv.includes("if (memoryGuard.evaluate(process.memoryUsage().rss).level === 'action') {") && guardSrv.includes('listCacheSkipped++;\n      return etag;'), 'server listCachePut 在 RSS action 级别跳过非关键缓存写入, 累计 skipped 并仍返回 etag');
  /* Q-06 C3: startSearchScan 已提取到 src/search-service.js; RSS action 中止守卫在模块里. */
  const guardMod = fs.readFileSync(path.join(ROOT, 'src', 'search-service.js'), 'utf8');
  ok(guardMod.includes('const rssGuard = memoryGuard.evaluate(process.memoryUsage().rss);') && guardMod.includes("if (rssGuard.level === 'action') {") && guardMod.includes('abortSearchScan(`内存超过 action 阈值 (RSS ${rssGuard.rssMB} MB), 已中止本次索引扫描`);'), 'server 搜索索引扫描每片检查 RSS action, 达阈值中止本次扫描并记录日志');
}

/* ---------- 3r2. subtitle-job-waiters per-waiter 取消结果 ---------- */
{
  ok(typeof attachSubtitleWaiter === 'function', 'subtitle-job-waiters: attachSubtitleWaiter 导出');
  let res1 = null, rej1 = null;
  const job = { waiters: 0, abortCalls: [], abort(r) { this.abortCalls.push(r); } };
  job.promise = new Promise((resolve, reject) => { res1 = resolve; rej1 = reject; });
  let cancel1 = null, cancel2 = null;
  const w1 = attachSubtitleWaiter(job, (fn) => { cancel1 = fn; });
  const w2 = attachSubtitleWaiter(job, (fn) => { cancel2 = fn; });
  ok(job.waiters === 2 && typeof cancel1 === 'function' && typeof cancel2 === 'function', 'subtitle-waiters: 两个等待者各拿到独立 cancel 回调, waiters=2');
  cancel1('客户端A断开');
  let r1 = await w1;
  ok(r1.ready === false && r1.cancelled === '客户端A断开' && job.waiters === 1 && job.abortCalls.length === 0, 'subtitle-waiters: 单个等待者取消立刻得到 cancelled 结果, 仍有人等待不 abort');
  cancel1('再次调用');
  ok(job.waiters === 1 && job.abortCalls.length === 0, 'subtitle-waiters: 已取消等待者重复取消无副作用');
  res1({ ready: true, file: 'F', bytes: 9, cached: false });
  const r2 = await w2;
  ok(r2.ready === true && r2.file === 'F' && r2.bytes === 9 && job.waiters === 0 && job.abortCalls.length === 0, 'subtitle-waiters: 共享任务完成后剩余等待者得到正常结果并释放 waiters');
  cancel2('完成后再取消');
  ok(job.abortCalls.length === 0, 'subtitle-waiters: 任务已完成后 cancel 为 no-op');

  const job2 = { waiters: 0, abortCalls: [], abort(r) { this.abortCalls.push(r); } };
  let res2 = null;
  job2.promise = new Promise((resolve) => { res2 = resolve; });
  const w3 = attachSubtitleWaiter(job2, (fn) => { globalThis.__subCancel3 = fn; });
  globalThis.__subCancel3();
  const r3 = await w3;
  ok(r3.ready === false && r3.cancelled === '已取消字幕提取' && job2.waiters === 0 && job2.abortCalls.length === 1 && job2.abortCalls[0] === '已取消字幕提取', 'subtitle-waiters: 最后一个等待者取消 -> 默认取消文案并 abort 共享任务一次');
  delete globalThis.__subCancel3;
  res2({ ready: true });

  const job3 = { waiters: 0, abortCalls: [], abort(r) { this.abortCalls.push(r); } };
  job3.promise = Promise.reject(new Error('ffmpeg failed'));
  let rej3 = null;
  try { await attachSubtitleWaiter(job3, null); } catch (e) { rej3 = e; }
  ok(rej3 && rej3.message === 'ffmpeg failed' && job3.waiters === 0 && job3.abortCalls.length === 0, 'subtitle-waiters: 共享任务 reject 透传错误给等待者并释放计数');
}

/* ---------- 3s. /api/subtitle route ---------- */
{
  ok(subtitleRoute.path === '/api/subtitle' && subtitleRoute.methods.join(',') === 'GET,HEAD' && subtitleRoute.auth === 'content' &&
    subtitleRoute.onMethodMismatch === undefined, 'subtitle: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 落到全局方法闸 405)');
  const stt = createRouteTable([subtitleRoute]);
  ok(stt.resolve('/api/subtitle', 'GET') === subtitleRoute && stt.resolve('/api/subtitle', 'HEAD') === subtitleRoute && stt.resolve('/api/subtitle', 'POST') === null && stt.resolve('/api/subtitle/file', 'GET') === null, 'subtitle: 表中仅 /api/subtitle 的 GET/HEAD 命中, POST 与 /api/subtitle/file 不命中');

  const ABS = 'X:\\media\\v.mkv';
  function mkSub(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], log: [], forgot: [], subPaths: [], readMeta: [], on: [], removed: 0, abortArgs: [], extract: null, listeners: {} };
    const req = {};
    const res = {
      writableEnded: Boolean(o.ended),
      writableFinished: Boolean(o.finished),
      on: (ev, fn) => { calls.on.push(ev); (calls.listeners[ev] = calls.listeners[ev] || []).push(fn); },
      removeListener: (ev, fn) => {
        calls.removed++;
        const arr = calls.listeners[ev] || [];
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
        if (!arr.length) delete calls.listeners[ev];
        if (calls.onRemove) calls.onRemove(ev);
      },
    };
    let abortCb = null;
    const ctx = {
      req, res, u: new URL('http://x/api/subtitle' + (o.query || '')), user: o.user === undefined ? { name: 'u1' } : o.user,
      resolvePath: (rel, usr) => { calls.resolveRel = rel; calls.resolveUser = usr; return o.abs === undefined ? ABS : o.abs; },
      fsp: { stat: async () => {
        if (o.statDeferred) return new Promise((resolve) => { calls.resolveStat = resolve; });
        if (o.statErr) throw new Error('gone');
        return o.st || { isFile: () => true, size: 1000 };
      } },
      kindOf: () => (o.kind === undefined ? 'video' : o.kind),
      probeSubInfo: async (abs, st) => {
        calls.probe = [abs, st];
        if (o.probeDeferred) return new Promise((resolve) => { calls.resolveProbe = resolve; });
        return o.tr || { subCount: 2, subs: [{ codec: 'subrip' }, { codec: 'hdmv_pgs_subtitle' }] };
      },
      subToVtt: (codec) => { calls.codec = codec; return o.vtt || { ok: true }; },
      readSubCache: (meta) => { calls.readMeta.push(meta); return o.cached || null; },
      subCachePaths: (...a) => { calls.subPaths.push(a); return { meta: 'META' }; },
      ffmpegPath: () => (o.ff === undefined ? 'C:\\ff\\ffmpeg.exe' : o.ff),
      extractSubtitle: (ff, abs, st, track, codec, onJob) => {
        calls.extract = [ff, abs, st, track, codec];
        abortCb = onJob;
        if (o.jobAbort) onJob((tag) => { calls.abortArgs.push(tag === undefined ? 'called' : tag); });
        if (o.extractThrows !== undefined) return Promise.reject(o.extractThrows);
        if (o.deferred) return new Promise((resolve) => { calls.resolveExtract = resolve; });
        return Promise.resolve(o.result || { ready: true, bytes: 1234, cached: false });
      },
      forgetSubInfo: (...a) => { calls.forgot.push(a); },
      log: (...a) => { calls.log.push(a); },
      sendError: (res, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      sendJson: (res, status, obj) => { calls.json.push([status, obj]); return 'json'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return {
      calls, out, req, res,
      run: () => subtitleRoute.handler(ctx),
      emitClose: () => { for (const fn of (calls.listeners.close || []).slice()) fn(); },
      abortCb: () => abortCb,
    };
  }

  let g = mkSub({ abs: null });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这个文件不在列表里,或路径越界' && g.calls.resolveRel === '', 'subtitle: resolvePath 失败 -> 404 这个文件不在列表里,或路径越界');
  g = mkSub({ statErr: true });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '文件不存在' && g.calls.probe === undefined, 'subtitle: stat 失败 -> 404 文件不存在');
  g = mkSub({ st: { isFile: () => false, size: 1 } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这不是文件', 'subtitle: 非文件 -> 400 这不是文件');
  g = mkSub({ kind: 'image' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这不是视频' && g.calls.probe === undefined, 'subtitle: 非视频 -> 400 这不是视频');

  g = mkSub({ query: '?rel=dir%2Fv.mkv&track=1.9' });
  let j = (await g.run(), g.out());
  ok(g.calls.resolveRel === 'dir/v.mkv' && g.calls.resolveUser.name === 'u1' && g.calls.probe[0] === ABS && g.calls.probe[1].size === 1000 && g.calls.subPaths[0][2] === 1 && g.calls.codec === 'hdmv_pgs_subtitle', 'subtitle: rel/user 传 resolvePath, probeSubInfo 收 abs/st, track 小数向下取整');
  g = mkSub({ query: '?track=-5', tr: { subCount: 1, subs: [{ codec: 'subrip' }] }, cached: { bytes: 10 } });
  await g.run();
  ok(g.calls.subPaths[0][2] === 0 && g.calls.subPaths[0][3] === 'subrip', 'subtitle: 负 track 夹到 0, codec 取 tr.subs[track].codec');
  g = mkSub({ query: '?track=abc', tr: { subCount: 1, subs: [] }, cached: { bytes: 10 } });
  await g.run();
  ok(g.calls.subPaths[0][2] === 0 && g.calls.subPaths[0][3] === '', 'subtitle: 非数字 track -> 0; tr.subs[track] 缺失时 codec 回落空串');

  g = mkSub({ tr: { subCount: 0, subs: [] } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ready === false && j.noSub === true && j.message === '这个文件里没有能抽出来的字幕轨' && g.calls.subPaths.length === 0 && g.calls.codec === undefined, 'subtitle: 无字幕轨 -> 200 {ready:false, noSub:true, message}, 不查 subToVtt/缓存');
  g = mkSub({ query: '?track=2', tr: { subCount: 2, subs: [{ codec: 'subrip' }, { codec: 'subrip' }] } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个文件只有 2 条字幕轨' && g.calls.subPaths.length === 0 && g.calls.readMeta.length === 0, 'subtitle: track >= subCount -> 400 这个文件只有 N 条字幕轨');
  g = mkSub({ query: '?track=5', tr: { subCount: 1, subs: [{ codec: 'subrip' }] } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个文件只有 1 条字幕轨', 'subtitle: 越界 track 回实际条数');

  g = mkSub({ tr: { subCount: 1, subs: [{ codec: 'hdmv_pgs_subtitle' }] }, vtt: { ok: false } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ready === false && j.image === true && j.codec === 'hdmv_pgs_subtitle' && j.tracks === 1 && j.message === '图片字幕(PGS/VobSub)无法直接挂到网页播放器, 只能整片重编码烧进去. 本项目不做' && j.bytes === undefined && g.calls.subPaths.length === 0 && g.calls.extract === null, 'subtitle: 图片字幕 subToVtt 不支持 -> 200 {ready:false, image:true, codec, tracks, message}, 不读缓存不抽');

  g = mkSub({ vtt: { ok: true }, cached: { bytes: 4321 }, tr: { subCount: 2, subs: [{ codec: 'subrip' }, { codec: 'ass' }] }, query: '?track=1' });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ready === true && j.bytes === 4321 && j.cached === true && j.codec === 'ass' && j.track === undefined && g.calls.readMeta[0] === 'META' && g.calls.subPaths[0][0] === ABS && g.calls.subPaths[0][1].size === 1000 && g.calls.subPaths[0][2] === 1 && g.calls.subPaths[0][3] === 'ass' && g.calls.extract === null && g.calls.on.join(',') === 'close' && g.calls.removed === 1, 'subtitle: 缓存命中 -> 200 {ready:true, bytes, cached:true, codec}, 不碰 ffmpeg, 提前注册的 close 在 finally 移除');
  g = mkSub({ vtt: { ok: true }, cached: null, ff: '' });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ready === false && j.message === '未找到 ffmpeg, 无法提取字幕' && g.calls.readMeta.length === 1 && g.calls.extract === null && g.calls.on.join(',') === 'close' && g.calls.removed === 1, 'subtitle: 未缓存且无 ffmpeg -> 200 {ready:false, message:未找到 ffmpeg, 无法提取字幕}, finally 移除 close');

  g = mkSub({ query: '?track=0', result: { ready: true, bytes: 999, cached: false } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ready === true && j.bytes === 999 && j.cached === false && j.codec === 'subrip' && j.track === 1 && g.calls.extract[0] === 'C:\\ff\\ffmpeg.exe' && g.calls.extract[1] === ABS && g.calls.extract[3] === 0 && g.calls.extract[4] === 'subrip' && g.calls.on.join(',') === 'close' && g.calls.removed === 1 && !g.calls.listeners.close, 'subtitle: 抽取成功 -> 200 {ready:true, bytes, cached, codec, track:track+1}, close 监听已注册并在 finally 移除');
  g = mkSub({ result: { ready: true, bytes: 88, cached: true } });
  j = (await g.run(), g.out());
  ok(j.ready === true && j.bytes === 88 && j.cached === true && j.track === 1, 'subtitle: 抽取成功 cached true 透传');

  g = mkSub({ result: { ready: false } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ready === false && j.cancelled === '已取消' && j.message === undefined && g.calls.removed === 1, 'subtitle: 抽取未就绪且无 cancelled -> 200 {ready:false, cancelled:已取消}');
  g = mkSub({ result: { ready: false, cancelled: '用户切走' } });
  j = (await g.run(), g.out());
  ok(j.ready === false && j.cancelled === '用户切走' && g.calls.removed === 1, 'subtitle: 抽取未就绪 cancelled 原样透传');

  g = mkSub({ extractThrows: new Error('Stream map \'\' matches no streams') });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ready === false && j.nostream === true && j.message === '这条字幕轨 ffmpeg 读不出内容(多半是空轨), 已从字幕菜单移除; 刷新页面后不再显示这个按钮' && j.bytes === undefined && g.calls.forgot.length === 1 && g.calls.forgot[0][0] === ABS && g.calls.forgot[0][1].size === 1000 && g.calls.log[0][0] === '抽字幕失败:' && g.calls.log[0][1] === '' && g.calls.log[0][2] === 'Stream map \'\' matches no streams' && g.calls.removed === 1, 'subtitle: ffmpeg matches no streams -> forgetSubInfo + 200 nostream 文案 + 日志, finally 移除 close');
  g = mkSub({ extractThrows: new Error('codec does not support any stream') });
  j = (await g.run(), g.out());
  ok(j.nostream === true && g.calls.forgot.length === 1, 'subtitle: does not support any stream 同样 forgetSubInfo + nostream');
  g = mkSub({ query: '?rel=a%2Fb.mkv', extractThrows: new Error('boom') });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ready === false && j.nostream === undefined && j.message === '抽字幕失败:boom' && g.calls.forgot.length === 0 && g.calls.log[0][1] === 'a/b.mkv' && g.calls.log[0][2] === 'boom' && g.calls.removed === 1, 'subtitle: 一般异常 -> 200 {ready:false, message:抽字幕失败:<msg>}, 不 forgetSubInfo, 日志带 rel');
  g = mkSub({ extractThrows: 'raw-string' });
  j = (await g.run(), g.out());
  ok(j.ready === false && j.message === '抽字幕失败:未知错误' && g.calls.log[0][2] === '未知错误', 'subtitle: 非 Error 异常 -> msg 回落 未知错误');

  g = mkSub({ ended: true, jobAbort: true });
  const endedRet = await g.run();
  ok(endedRet === undefined && g.calls.json.length === 0 && g.calls.err.length === 0 && g.calls.extract === null && g.calls.removed === 0 && g.calls.on.length === 0 && !g.calls.listeners.close, 'subtitle: res.writableEnded 已真 -> 直接 return undefined 不抽取不响应也不注册 close 监听');
  g = mkSub({ finished: true });
  ok(await g.run() === undefined && g.calls.json.length === 0 && g.calls.extract === null && g.calls.on.length === 0, 'subtitle: res.writableFinished 已为真 -> 同样不抽取不挂监听');
  g = mkSub({ statDeferred: true });
  const earlyStat = g.run();
  for (let i = 0; i < 30 && !g.calls.resolveStat; i++) await new Promise((r) => setImmediate(r));
  ok(typeof g.calls.resolveStat === 'function' && g.calls.on.join(',') === 'close', 'subtitle: stat await 前已注册 res close');
  g.emitClose();
  g.calls.resolveStat({ isFile: () => true, size: 1000 });
  ok(await earlyStat === undefined && g.calls.probe === undefined && g.calls.extract === null && g.calls.json.length === 0 && g.calls.err.length === 0 && g.calls.removed === 1, 'subtitle: stat 等待期间客户端断开 -> clientGone 后直接返回, 不探测不抽取不响应并移除监听');
  g = mkSub({ probeDeferred: true });
  const earlyProbe = g.run();
  for (let i = 0; i < 30 && !g.calls.resolveProbe; i++) await new Promise((r) => setImmediate(r));
  ok(typeof g.calls.resolveProbe === 'function', 'subtitle: 进入 probeSubInfo await');
  g.emitClose();
  g.calls.resolveProbe({ subCount: 1, subs: [{ codec: 'subrip' }] });
  ok(await earlyProbe === undefined && g.calls.probe.length === 2 && g.calls.extract === null && g.calls.json.length === 0 && g.calls.err.length === 0 && g.calls.removed === 1 && !g.calls.listeners.close, 'subtitle: probeSubInfo 等待期间客户端断开 -> clientGone 后不抽取不响应并移除监听');

  g = mkSub({ deferred: true, jobAbort: true });
  const pending = g.run();
  for (let i = 0; i < 30 && !g.calls.resolveExtract; i++) await new Promise((r) => setImmediate(r));
  ok(Boolean(g.calls.resolveExtract) && g.calls.on.join(',') === 'close' && (g.calls.listeners.close || []).length === 1 && g.calls.removed === 0, 'subtitle: 抽取挂起时 close 监听仍在');
  g.emitClose();
  ok(g.calls.abortArgs.length === 1 && g.calls.abortArgs[0] === 'called' && typeof g.abortCb() === 'function', 'subtitle: 客户端断开触发 extractSubtitle 注册的 abort 回调 (onAbort 在抽取开始后被赋值)');
  g.calls.resolveExtract({ ready: false, cancelled: '用户关闭页面' });
  const pendRet = await pending;
  ok(pendRet === undefined && g.calls.json.length === 0 && g.calls.removed === 1 && !g.calls.listeners.close, 'subtitle: 断开后即使抽取返回未就绪也不再写响应 (clientGone), finally 移除 close 监听');

  g = mkSub({ deferred: true, jobAbort: true });
  const pending2 = g.run();
  for (let i = 0; i < 30 && !g.calls.resolveExtract; i++) await new Promise((r) => setImmediate(r));
  g.res.writableFinished = true;
  g.emitClose();
  ok(g.calls.abortArgs.length === 0 && g.calls.listeners.close.length === 1, 'subtitle: res.writableFinished 为真时 close 事件不触发 per-waiter 取消');
  g.calls.resolveExtract({ ready: true, bytes: 55, cached: false });
  j = (await pending2, g.out());
  ok(j.ready === true && j.bytes === 55 && g.calls.removed === 1 && !g.calls.listeners.close, 'subtitle: 正常完成后仍响应 ready:true 并移除监听');
  g = mkSub({ deferred: true, jobAbort: true });
  const pending3 = g.run();
  for (let i = 0; i < 30 && !g.calls.resolveExtract; i++) await new Promise((r) => setImmediate(r));
  g.calls.resolveExtract({ ready: false, cancelled: '共享任务被别处取消' });
  j = (await pending3, g.out());
  ok(j.ready === false && j.cancelled === '共享任务被别处取消' && g.calls.removed === 1, 'subtitle: 客户端未断开时抽取返回 cancelled -> 仍回 200 cancelled 透传');
}

/* ---------- 3t. /api/subtitle/ext route ---------- */
{
  ok(subtitleExtRoute.path === '/api/subtitle/ext' && subtitleExtRoute.methods.join(',') === 'GET,HEAD' && subtitleExtRoute.auth === 'content' &&
    subtitleExtRoute.onMethodMismatch === undefined, 'subtitle-ext: GET/HEAD, auth content, 未声明 onMethodMismatch');
  const et = createRouteTable([subtitleExtRoute]);
  ok(et.resolve('/api/subtitle/ext', 'GET') === subtitleExtRoute && et.resolve('/api/subtitle/ext', 'HEAD') === subtitleExtRoute && et.resolve('/api/subtitle/ext', 'POST') === null && et.resolve('/api/subtitle/ext/file', 'GET') === null, 'subtitle-ext: 仅 /api/subtitle/ext 的 GET/HEAD 命中');

  function mkExt(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], log: [], check: null, extract: null };
    const ctx = {
      req: { headers: {} }, res: {}, u: new URL('http://x/api/subtitle/ext' + (o.query || '')), user: o.user === undefined ? { name: 'u2' } : o.user,
      checkExtSub: async (rel, name, usr) => { calls.check = [rel, name, usr]; if (o.err) return { err: o.err }; return o.chk || { abs: 'ABS', st: { size: 1 }, subAbs: 'SUB', subSt: { size: 2 } }; },
      extractExtSubtitle: async (abs, st, subAbs, subSt, name) => {
        calls.extract = [abs, st, subAbs, subSt, name];
        if (o.throws !== undefined) throw o.throws;
        return o.result || { ready: true, file: 'subs/x.vtt' };
      },
      log: (...a) => { calls.log.push(a); },
      sendJson: (res, status, obj) => { calls.json.push([status, obj]); return 'json'; },
      sendError: (res, status, msg) => { calls.err.push([status, msg]); return 'err'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, run: () => subtitleExtRoute.handler(ctx) };
  }

  let g = mkExt({});
  let j = (await g.run(), g.out());
  ok(g.calls.check[0] === '' && g.calls.check[1] === '' && g.calls.check[2].name === 'u2' && g.calls.extract[0] === 'ABS' && g.calls.extract[1].size === 1 && g.calls.extract[2] === 'SUB' && g.calls.extract[4] === '' && g.calls.json[0][0] === 200 && j.ready === true && j.file === 'subs/x.vtt', 'subtitle-ext: 缺省 rel/name 为空串, checkExtSub(rel,name,user) 结果传给 extractExtSubtitle, 200 结果透传');
  g = mkExt({ query: '?rel=a%2Fb.mkv&name=c.ass', result: { ready: false, message: 'x' } });
  j = (await g.run(), g.out());
  ok(g.calls.check[0] === 'a/b.mkv' && g.calls.check[1] === 'c.ass' && g.calls.extract[4] === 'c.ass' && g.calls.json[0][0] === 200 && j.ready === false && j.message === 'x', 'subtitle-ext: rel/name URL 解码后原样传给 checkExtSub 与 extractExtSubtitle');
  g = mkExt({ err: [404, '外挂字幕不存在'] });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '外挂字幕不存在' && g.calls.extract === null && g.calls.log.length === 0, 'subtitle-ext: checkExtSub 返回 err -> sendError 原状态/原文案, 不转换不记日志');
  g = mkExt({ query: '?rel=v.mkv&name=n.ass', throws: new Error('bad ass') });
  j = (await g.run(), g.out());
  ok(g.calls.log.length === 1 && g.calls.log[0][0] === '转外挂字幕失败:' && g.calls.log[0][1] === 'v.mkv' && g.calls.log[0][2] === 'n.ass' && g.calls.log[0][3] === 'bad ass' && g.calls.json[0][0] === 200 && j.ready === false && j.message === '转外挂字幕失败: bad ass', 'subtitle-ext: 转换抛 Error -> 日志 转外挂字幕失败: rel name msg, 200 {ready:false, message:转外挂字幕失败: msg}');
  g = mkExt({ throws: 'raw-error' });
  j = (await g.run(), g.out());
  ok(g.calls.log[0][3] === 'raw-error' && j.ready === false && j.message === '转外挂字幕失败: 未知错误', 'subtitle-ext: 转换抛非 Error -> 日志第三项取原值, 文案回落 未知错误');
  g = mkExt({ throws: {} });
  j = (await g.run(), g.out());
  ok(g.calls.log[0][3].constructor === Object && j.message === '转外挂字幕失败: 未知错误', 'subtitle-ext: 抛空对象 -> 日志 (e&&e.message)||e 为对象本身, 文案仍 未知错误');
}

/* ---------- 3u. /api/subtitle/ext/file route ---------- */
{
  ok(subtitleExtFileRoute.path === '/api/subtitle/ext/file' && subtitleExtFileRoute.methods.join(',') === 'GET,HEAD' && subtitleExtFileRoute.auth === 'content' &&
    subtitleExtFileRoute.onMethodMismatch === undefined, 'subtitle-ext-file: GET/HEAD, auth content, 未声明 onMethodMismatch');

  function mkExtFile(opt) {
    const o = opt || {};
    const calls = { err: [], check: null, paths: null, meta: null, serve: null };
    const req = o.req || { headers: {} }, res = {};
    const ctx = {
      req, res, u: new URL('http://x/api/subtitle/ext/file' + (o.query || '')), user: o.user === undefined ? { name: 'u3' } : o.user,
      checkExtSub: async (rel, name, usr) => { calls.check = [rel, name, usr]; if (o.err) return { err: o.err }; return o.chk || { abs: 'ABS', st: { size: 1 }, subAbs: 'SUB', subSt: { size: 2 } }; },
      extSubCachePaths: (...a) => { calls.paths = a; return { meta: 'EMETA' }; },
      readSubCache: (meta) => { calls.meta = meta; return o.hit === undefined ? { file: 'C:\\subs\\x.vtt' } : o.hit; },
      serveRaw: (rq, rs, file, dl) => { calls.serve = [rq, rs, file, dl]; return 'served'; },
      sendError: (rs, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      log: () => { throw new Error('ext-file should not log'); },
    };
    return { calls, req, res, run: () => subtitleExtFileRoute.handler(ctx) };
  }

  let g = mkExtFile({});
  ok(await g.run() === 'served' && g.calls.check[0] === '' && g.calls.check[1] === '' && g.calls.check[2].name === 'u3' && g.calls.paths[0] === 'ABS' && g.calls.paths[1].size === 1 && g.calls.paths[2] === 'SUB' && g.calls.paths[3].size === 2 && g.calls.meta === 'EMETA' && g.calls.serve[0] === g.req && g.calls.serve[1] === g.res && g.calls.serve[2] === 'C:\\subs\\x.vtt' && g.calls.serve[3] === false, 'subtitle-ext-file: 缓存命中 -> serveRaw(req,res,hit.file,download===1 false), 路径经 extSubCachePaths 与 checkExtSub 结果');
  g = mkExtFile({ query: '?rel=a%2Fb.mkv&name=c.ass&download=1' });
  ok(await g.run() === 'served' && g.calls.check[0] === 'a/b.mkv' && g.calls.check[1] === 'c.ass' && g.calls.serve[3] === true, 'subtitle-ext-file: rel/name 解码透传, download=1 -> 附件下载');
  g = mkExtFile({ query: '?download=2' });
  await g.run();
  ok(g.calls.serve[3] === false, 'subtitle-ext-file: download 非 1 -> 非附件');
  g = mkExtFile({ err: [400, '路径越界'] });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '路径越界' && g.calls.paths === null && g.calls.meta === null && g.calls.serve === null, 'subtitle-ext-file: checkExtSub 返回 err -> sendError, 不读缓存不发送');
  g = mkExtFile({ hit: null });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这条外挂字幕还没转好' && g.calls.meta === 'EMETA' && g.calls.serve === null, 'subtitle-ext-file: 尚未转好 -> 404 这条外挂字幕还没转好, 不发送');
}

/* ---------- 3v. /api/subtitle/file route ---------- */
{
  ok(subtitleFileRoute.path === '/api/subtitle/file' && subtitleFileRoute.methods.join(',') === 'GET,HEAD' && subtitleFileRoute.auth === 'content' &&
    subtitleFileRoute.onMethodMismatch === undefined, 'subtitle-file: GET/HEAD, auth content, 未声明 onMethodMismatch');
  const ft = createRouteTable([subtitleFileRoute]);
  ok(ft.resolve('/api/subtitle/file', 'GET') === subtitleFileRoute && ft.resolve('/api/subtitle/file', 'HEAD') === subtitleFileRoute && ft.resolve('/api/subtitle/file', 'POST') === null && ft.resolve('/api/subtitle', 'GET') === null, 'subtitle-file: 仅 /api/subtitle/file 的 GET/HEAD 命中');

  const ABS = 'X:\\media\\v.mkv';
  function mkEmbFile(opt) {
    const o = opt || {};
    const calls = { err: [], probe: null, subPaths: null, meta: null, serve: null, kindCalls: 0 };
    const req = o.req || { headers: {} }, res = {};
    const ctx = {
      req, res, u: new URL('http://x/api/subtitle/file' + (o.query || '')), user: o.user === undefined ? { name: 'u4' } : o.user,
      resolvePath: (rel, usr) => { calls.resolveRel = rel; calls.resolveUser = usr; return o.abs === undefined ? ABS : o.abs; },
      fsp: { stat: async () => { if (o.statErr) throw new Error('gone'); return o.st || { isFile: () => true, size: 1000 }; } },
      kindOf: () => { calls.kindCalls++; return o.kind === undefined ? 'video' : o.kind; },
      probeSubInfo: async (abs, st) => { calls.probe = [abs, st]; return o.tr || { subCount: 2, subs: [{ codec: 'subrip' }, { codec: 'ass' }] }; },
      subCachePaths: (...a) => { calls.subPaths = a; return { meta: 'SMETA' }; },
      readSubCache: (meta) => { calls.meta = meta; return o.hit === undefined ? { file: 'C:\\subs\\emb.vtt' } : o.hit; },
      serveRaw: (rq, rs, file, dl) => { calls.serve = [rq, rs, file, dl]; return 'served'; },
      sendError: (rs, status, msg) => { calls.err.push([status, msg]); return 'err'; },
    };
    return { calls, req, res, run: () => subtitleFileRoute.handler(ctx) };
  }

  let g = mkEmbFile({});
  ok(await g.run() === 'served' && g.calls.probe[0] === ABS && g.calls.probe[1].size === 1000 && g.calls.subPaths[0] === ABS && g.calls.subPaths[2] === 0 && g.calls.subPaths[3] === 'subrip' && g.calls.meta === 'SMETA' && g.calls.serve[0] === g.req && g.calls.serve[1] === g.res && g.calls.serve[2] === 'C:\\subs\\emb.vtt' && g.calls.serve[3] === false, 'subtitle-file: 缓存命中 -> serveRaw(req,res,hit.file,false), 路径经 probeSubInfo + subCachePaths(abs,st,track,codec)');
  g = mkEmbFile({ abs: null, query: '?rel=zz' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这个文件不在列表里,或路径越界' && g.calls.resolveRel === 'zz' && g.calls.probe === null && g.calls.serve === null, 'subtitle-file: resolvePath 失败 -> 404 原文案, 不 probe 不发送');
  g = mkEmbFile({ statErr: true });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '文件不存在' && g.calls.probe === null && g.calls.serve === null, 'subtitle-file: stat 失败 -> 404 文件不存在');
  g = mkEmbFile({ st: { isFile: () => false, size: 1 } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这不是视频' && g.calls.probe === null && g.calls.serve === null && g.calls.kindCalls === 0, 'subtitle-file: 非文件 -> 400 这不是视频 (|| 短路不调 kindOf)');
  g = mkEmbFile({ kind: 'image' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这不是视频' && g.calls.kindCalls === 1 && g.calls.probe === null && g.calls.serve === null, 'subtitle-file: kindOf 非 video -> 400 这不是视频, 不 probe');

  g = mkEmbFile({ query: '?rel=dir%2Fv.mkv&track=1.9&download=1', tr: { subCount: 2, subs: [{ codec: 'subrip' }, { codec: 'ass' }] } });
  ok(await g.run() === 'served' && g.calls.resolveRel === 'dir/v.mkv' && g.calls.resolveUser.name === 'u4' && g.calls.subPaths[2] === 1 && g.calls.subPaths[3] === 'ass' && g.calls.serve[3] === true, 'subtitle-file: rel/user 透传, track 小数向下取整, codec 取 tr.subs[track].codec, download=1 附件');
  g = mkEmbFile({ query: '?track=-5&download=0', tr: { subCount: 1, subs: [{ codec: 'subrip' }] } });
  await g.run();
  ok(g.calls.subPaths[2] === 0 && g.calls.serve[3] === false, 'subtitle-file: 负 track 夹到 0, download=0 -> false');
  g = mkEmbFile({ query: '?track=abc', tr: { subCount: 1, subs: [] } });
  await g.run();
  ok(g.calls.subPaths[2] === 0 && g.calls.subPaths[3] === '', 'subtitle-file: 非数字 track -> 0, tr.subs[track] 缺失时 codec 回落空串');

  g = mkEmbFile({ query: '?track=2', tr: { subCount: 2, subs: [{ codec: 'subrip' }, { codec: 'ass' }] } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '没有这条字幕轨' && g.calls.subPaths === null && g.calls.meta === null && g.calls.serve === null, 'subtitle-file: track >= subCount -> 404 没有这条字幕轨, 不读缓存不发送');
  g = mkEmbFile({ hit: null });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这条字幕还没抽好' && g.calls.meta === 'SMETA' && g.calls.serve === null, 'subtitle-file: 尚未抽好 -> 404 这条字幕还没抽好, 不发送');
}

/* ---------- 3w. /api/shutdown route ---------- */
{
  ok(shutdownRoute.path === '/api/shutdown' && shutdownRoute.methods.join(',') === 'POST' && shutdownRoute.auth === 'public' && shutdownRoute.perm === null &&
    shutdownRoute.onMethodMismatch === '405', 'shutdown: 仅 POST, auth public, onMethodMismatch 405 (所有方法都进 handler 走原 405 分支)');
  const sdt = createRouteTable([shutdownRoute]);
  ok(sdt.resolve('/api/shutdown', 'POST') === shutdownRoute && sdt.resolve('/api/shutdown', 'GET') === shutdownRoute && sdt.resolve('/api/shutdown', 'HEAD') === shutdownRoute && sdt.resolve('/api/shutdown', 'DELETE') === shutdownRoute && sdt.resolve('/api/shutdown', 'PUT') === shutdownRoute, 'shutdown: 表中 POST/GET/HEAD/DELETE/PUT 全部落到该路由 (opt-in 405)');
  const cdt = createRouteTable([contentLogoutRoute, logoutRoute, shutdownRoute]);
  ok(cdt.resolve('/api/logout', 'GET') === null && cdt.resolve('/api/shutdown', 'GET') === shutdownRoute, 'shutdown: 同表其他路由不误命中, 只对 /api/shutdown 任意方法生效');

  function mkSd(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], shutdown: [], order: [], eval: null, on: [] };
    const headers = {};
    const listeners = {};
    const res = {
      setHeader: (k, v) => { headers[k] = v; },
      on: (ev, fn) => { calls.on.push(ev); (listeners[ev] = listeners[ev] || []).push(fn); },
    };
    const req = o.req || { method: o.method || 'POST', headers: {} };
    const ctx = {
      req, res,
      evaluateSource: (r) => { calls.eval = r; return o.src === undefined ? { loopback: true, hostLoopback: true, hostAllowed: true, tokenValid: true, explicitCrossSite: false } : o.src; },
      sendError: (rs, status, msg) => { calls.err.push([status, msg]); calls.order.push('err:' + status); return 'err'; },
      sendJson: (rs, status, obj) => { calls.json.push([status, obj]); calls.order.push('json:' + status); return 'json'; },
      beginShutdown: (...a) => { calls.shutdown.push(a); calls.order.push('shutdown:' + a.join(',')); },
    };
    return {
      calls, headers, listeners, req,
      run: () => shutdownRoute.handler(ctx),
      emitFinish: () => { for (const fn of (listeners.finish || []).slice()) fn(); },
    };
  }

  for (const m of ['GET', 'HEAD', 'DELETE', 'PUT', 'PATCH']) {
    const g = mkSd({ method: m });
    const r = g.run();
    ok(r === 'err' && g.headers.Allow === 'POST' && g.calls.err.length === 1 && g.calls.err[0][0] === 405 && g.calls.err[0][1] === '只支持 POST' && g.calls.eval === null && g.calls.json.length === 0 && g.calls.on.length === 0 && g.calls.shutdown.length === 0, 'shutdown: 非 POST (' + m + ') -> Allow: POST + 405 只支持 POST, 不评估来源不注册 finish 不关服务');
  }

  const srcBase = { loopback: true, hostLoopback: true, hostAllowed: true, tokenValid: true, explicitCrossSite: false };
  for (const [field, val] of [['loopback', false], ['hostLoopback', false], ['hostAllowed', false], ['tokenValid', false], ['explicitCrossSite', true]]) {
    const src = Object.assign({}, srcBase, { [field]: val });
    const g = mkSd({ src });
    const r = g.run();
    ok(r === 'json' && g.calls.eval === g.req && g.calls.json.length === 1 && g.calls.json[0][0] === 403 && g.calls.json[0][1].error === '需要本机托盘令牌' && g.calls.json[0][1].code === 'local-token-required' && g.headers.Connection === undefined && g.headers.Allow === undefined && g.calls.on.length === 0 && g.calls.shutdown.length === 0 && g.calls.err.length === 0, 'shutdown: ' + field + '=' + val + ' -> 403 同一回包, 不设 Connection 不注册 finish 不关服务');
  }
  let g = mkSd({ src: {} });
  ok(g.run() === 'json' && g.calls.json[0][0] === 403 && g.calls.json[0][1].code === 'local-token-required' && g.calls.shutdown.length === 0, 'shutdown: 来源字段全缺 -> 按假处理回 403 local-token-required');

  g = mkSd({});
  let r = g.run();
  ok(r === 'json' && g.calls.eval === g.req && g.calls.json.length === 1 && g.calls.json[0][0] === 200 && g.calls.json[0][1].ok === true && g.headers.Connection === 'close' && g.headers.Allow === undefined && g.calls.err.length === 0, 'shutdown: POST 且五项令牌条件全真 -> Connection: close + 200 {ok:true}');
  ok(g.calls.on.join(',') === 'finish' && (g.listeners.finish || []).length === 1 && g.calls.order.join(',') === 'json:200' && g.calls.shutdown.length === 0, 'shutdown: 先 sendJson(200) 再在 finish 事件后才关服务 (finish 未触发时 beginShutdown 未调用)');
  g.emitFinish();
  ok(g.calls.shutdown.length === 0, 'shutdown: finish 回调经 setImmediate 延后, 同步 emit finish 当刻尚未调用 beginShutdown');
  await new Promise((res2) => setImmediate(res2));
  ok(g.calls.shutdown.length === 1 && g.calls.shutdown[0][0] === 'api/shutdown' && g.calls.shutdown[0][1] === 0 && g.calls.order.join(',') === 'json:200,shutdown:api/shutdown,0', 'shutdown: setImmediate 后 beginShutdown("api/shutdown", 0) 恰好调用一次, 顺序在 200 响应之后');
  g.emitFinish();
  await new Promise((res2) => setImmediate(res2));
  ok(g.calls.shutdown.length === 2, 'shutdown: 每次 finish 事件各触发一次 beginShutdown (与原分支 res.on(finish) 语义一致)');
}

/* ---------- 3x. /api/users route ---------- */
{
  ok(usersRoute.path === '/api/users' && usersRoute.methods.join(',') === 'GET,POST' && usersRoute.auth === 'content' && usersRoute.perm === null &&
    usersRoute.onMethodMismatch === '405', 'users: GET/POST, auth content, onMethodMismatch 405 (其他方法进 handler 走原 405 文案)');
  const ut = createRouteTable([usersRoute]);
  ok(ut.resolve('/api/users', 'GET') === usersRoute && ut.resolve('/api/users', 'POST') === usersRoute && ut.resolve('/api/users', 'HEAD') === usersRoute && ut.resolve('/api/users', 'DELETE') === usersRoute && ut.resolve('/api/users', 'PUT') === usersRoute, 'users: 表中 GET/POST 精确命中, 其他方法经 opt-in 405 落到同一 handler');

  function mkUsers(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], log: [], pub: [], perm: [], write: [], drop: [], reload: 0, authClear: 0, updAdmin: 0, mk: null, adminDraft: null, adminBefore: null };
    const req = o.req || { method: o.method || 'POST', headers: {} };
    const ctx = {
      req, res: {},
      requireAdmin: (r) => o.adm || { ok: true, viaLocal: true },
      publicUsers: (full) => { calls.pub.push(full); return o.pub || [{ name: 'pub' }]; },
      readJsonBody: async () => { if (o.bodyErr) throw new Error(o.bodyErr); return o.body === undefined ? {} : o.body; },
      getUsers: () => o.users || [],
      admPerm: (r, key) => { calls.perm.push(key); return o.perms ? Boolean(o.perms[key]) : false; },
      ROLE_ADMIN: 'admin', ROLE_VIEWER: 'viewer',
      writeUsersFile: (list) => { calls.write.push(list.map((u) => Object.assign({}, u))); if (o.writeErr) throw new Error('disk'); },
      reloadUsers: () => { calls.reload++; },
      dropUserSessions: (...a) => { calls.drop.push(a); },
      log: (...a) => { calls.log.push(a); },
      updateAdminCfg: async (fn) => {
        calls.updAdmin++;
        if (o.adminErr) throw new Error('admin disk');
        const before = o.adminCfg || { userPerms: {} };
        const draft = JSON.parse(JSON.stringify(before));
        const r = fn(draft);
        calls.adminDraft = draft; calls.adminBefore = before;
        if (r && r.skip) return { skipped: true, before };
        return { skipped: false, before, next: draft };
      },
      authCache: { clear: () => { calls.authClear++; } },
      makeUserRecord: (name, password, role) => { calls.mk = [name, password, role]; return { name, password, role }; },
      getRoots: () => o.roots || [],
      sendMethodNotAllowed: (r, allow) => { calls.err.push([405, '只支持 ' + allow.join(' / ')]); calls.allow = allow.join(','); return 'err'; },
      sendError: (r, status, msg, code) => { calls.err.push([status, msg, code]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, obj]); return 'json'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, req, run: () => usersRoute.handler(ctx) };
  }

  let g = mkUsers({ adm: { ok: false } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)' && g.calls.pub.length === 0 && g.calls.write.length === 0, 'users: requireAdmin 失败 -> 403 原文案, 不列账号不写文件');
  g = mkUsers({ method: 'GET', adm: { ok: true, viaLocal: false } });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.users.length === 1 && j.users[0].name === 'pub' && g.calls.pub[0] === true && g.calls.perm.length === 0 && g.calls.write.length === 0 && g.req.__auditAction === undefined && g.req.__auditTarget === undefined, 'users: GET -> 200 {users: publicUsers(true)}, 不需要额外权限不写文件不设置审计目标');
  for (const m of ['HEAD', 'PUT', 'DELETE', 'PATCH']) {
    g = mkUsers({ method: m });
    const r = await g.run();
    ok(r === 'err' && g.calls.err[0][0] === 405 && g.calls.err[0][1] === '只支持 GET / POST' && g.calls.allow === 'GET,POST' && g.calls.pub.length === 0 && g.calls.write.length === 0 && g.req.__auditAction === undefined && g.req.__auditTarget === undefined, 'users (A-10): ' + m + ' -> sendMethodNotAllowed 405 文案 只支持 GET / POST + Allow: GET, POST, 不列账号不写文件不改审计目标');
  }
  g = mkUsers({ bodyErr: 'bad json' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'bad json' && g.calls.write.length === 0, 'users: POST readJsonBody 失败 -> 400 e.message');
  g = mkUsers({ body: { name: '   ' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '用户名不能为空' && g.calls.write.length === 0 && g.calls.mk === null, 'users: name trim 后为空 -> 400 用户名不能为空, 不写文件不建记录');
  g = mkUsers({ body: { name: 'alice' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '密码不能为空' && g.calls.write.length === 0 && g.calls.mk === null, 'users: 默认 action=set, password 为空 -> 400 密码不能为空');
  g = mkUsers({ body: { name: 'alice', password: '1234567' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '密码至少 8 位' && g.calls.write.length === 0 && g.calls.mk === null, 'users: password 长度 7 -> 400 密码至少 8 位, 不写文件不建记录');

  const roots = [{ name: 'r1' }, { name: 'r2', users: undefined }, { name: 'r3', users: ['x'] }, { name: 'r4', users: [] }];
  g = mkUsers({ users: [], roots, body: { name: ' alice ', password: '12345678' } });
  j = (await g.run(), g.out());
  ok(g.calls.mk[0] === 'alice' && g.calls.mk[1] === '12345678' && g.calls.mk[2] === 'viewer' && g.calls.write.length === 1 && g.calls.write[0].length === 1 && g.calls.write[0][0].role === 'viewer' && g.calls.reload === 1 && g.calls.authClear === 1 && g.calls.drop[0][0] === 'alice' && g.calls.drop[0][1] === 'password-changed', 'users: 新建首个账号 -> name trim, 记录角色 viewer, 写文件, reloadUsers, 清 authCache, 下线 password-changed');
  ok(g.req.__auditAction === 'users.set' && g.req.__auditTarget === 'alice', 'users: set 解析后设置 __auditAction=users.set 与 __auditTarget=目标账号', JSON.stringify({ a: g.req.__auditAction, t: g.req.__auditTarget }));
  ok(g.calls.log.length === 2 && g.calls.log[0][0] === '已添加用户:alice(当前共 1 个)' && g.calls.log[1][0] === '已添加第一个账号:alice' && g.calls.json[0][0] === 200 && j.users[0].name === 'pub' && j.firstAccount === true && j.foldersAllVisible === 2 && g.calls.pub[0] === true, 'users: 第一个账号 -> 两条日志, 200 {users, firstAccount:true, foldersAllVisible: users===undefined 的根数量}');

  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }], roots, body: { action: 'set', name: 'alice', password: '12345678' } });
  j = (await g.run(), g.out());
  ok(g.calls.mk[2] === 'viewer' && g.calls.write[0].length === 2 && g.calls.log.length === 1 && g.calls.log[0][0] === '已添加用户:alice(当前共 2 个)' && g.calls.json[0][0] === 200 && j.firstAccount === undefined && !('foldersAllVisible' in j), 'users: 非空用户表新建 -> firstAccount 不出现也不带 foldersAllVisible, 仅一条添加日志');
  g = mkUsers({ users: [{ name: 'alice', role: 'admin', password: 'old' }], body: { name: 'alice', password: 'newpass88' } });
  j = (await g.run(), g.out());
  ok(g.calls.mk[0] === 'alice' && g.calls.mk[2] === 'admin' && g.calls.write[0].length === 1 && g.calls.write[0][0].role === 'admin' && g.calls.log[0][0] === '已更新用户:alice(当前共 1 个)' && g.calls.drop[0][1] === 'password-changed' && j.firstAccount === undefined, 'users: 精确同名改密码 -> 保留原角色 admin, 原地替换, 日志 已更新用户; 不触发 firstAccount');
  g = mkUsers({ users: [{ name: 'Alice', role: 'viewer' }], body: { name: 'alice', password: 'newpass88' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '已经有同名账号(Alice), 名字不区分大小写' && g.calls.write.length === 0 && g.calls.mk === null, 'users: 仅大小写不同的同名非 role/delete action -> 400 已经有同名账号(原名), 名字不区分大小写');

  g = mkUsers({ adm: { ok: true, viaLocal: false }, users: [{ name: 'root', role: 'admin' }], perms: {}, body: { name: 'root', password: 'newpass88' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[删除账号]操作权限, 请联系管理员开放' && g.calls.write.length === 0 && g.calls.mk === null && g.calls.perm.join(',') === 'adminAcct', 'users: 远程无 adminAcct 权限改 admin 账号密码 -> 403 删除账号权限文案, 不写文件');
  g = mkUsers({ adm: { ok: true, viaLocal: false }, users: [{ name: 'root', role: 'admin' }], perms: {}, body: { action: 'delete', name: 'root' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[删除账号]操作权限, 请联系管理员开放' && g.calls.write.length === 0, 'users: 远程无 adminAcct 权限删除 admin -> 403 同文案, 不写文件');
  g = mkUsers({ adm: { ok: true, viaLocal: false }, users: [{ name: 'vp', role: 'viewer' }], perms: {}, body: { name: 'vp', password: 'newpass88' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.users[0].name === 'pub' && g.calls.write.length === 1 && g.calls.write[0][0].role === 'viewer' && g.calls.perm.join(',') === 'adminAcct', 'users: 远程无 adminAcct 权限改 viewer 密码 -> 允许, 保留 viewer 角色');
  g = mkUsers({ adm: { ok: true, viaLocal: false }, users: [{ name: 'root', role: 'admin' }], perms: { adminAcct: true }, body: { name: 'root', password: 'newpass88' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.write[0][0].role === 'admin' && g.calls.perm.join(',') === 'adminAcct', 'users: 远程有 adminAcct 权限改 admin 密码 -> 放行并保留 admin 角色');

  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }], perms: {}, body: { action: 'role', name: 'bob', role: 'admin' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[设置管理员资格]操作权限, 请联系管理员开放' && g.calls.write.length === 0 && g.calls.perm.join(',') === 'grantRole', 'users: role action 无 grantRole 权限 -> 403 设置管理员资格文案, 不写文件 (本地管理员也受 grantRole 闸约束)');
  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }], perms: { grantRole: true }, body: { action: 'role', name: 'bob', role: 'root' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'role 只能是 admin 或 viewer' && g.calls.write.length === 0, 'users: role 非法 -> 400 role 只能是 admin 或 viewer');
  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }], perms: { grantRole: true }, body: { action: 'role', name: 'bob', role: 'admin' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.write[0][0].role === 'admin' && g.calls.reload === 1 && g.calls.drop.length === 0 && g.calls.log[0][0] === '已把 bob 的角色改为 admin' && g.calls.authClear === 0 && j.users[0].name === 'pub', 'users: role 提升 viewer->admin -> 写新角色, reload, 不下线会话不清理 authCache, 日志 已把 bob 的角色改为 admin, 200 {users}');
  ok(g.req.__auditAction === 'users.role' && g.req.__auditTarget === 'bob', 'users: role 解析后设置 __auditAction=users.role 与 __auditTarget=目标账号');
  g = mkUsers({ users: [{ name: 'Bob', role: 'admin' }], perms: { grantRole: true }, body: { action: 'role', name: 'bob', role: 'viewer' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.write[0][0].role === 'viewer' && g.calls.drop.length === 1 && g.calls.drop[0][0] === 'Bob' && g.calls.drop[0][1] === 'role-changed' && g.calls.log[0][0] === '已把 Bob 的角色改为 viewer', 'users: role 降级 admin->viewer 按大小写不敏感匹配原名 Bob -> 写 role viewer, 下线 role-changed, 日志用原名');
  g = mkUsers({ users: [{ name: 'Bob', role: 'admin' }], perms: { grantRole: true }, body: { action: 'role', name: 'bob', role: 'admin' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.write.length === 0 && g.calls.drop.length === 0 && g.calls.log.length === 0 && g.calls.pub.length === 1, 'users: role 与原角色相同 -> 直接 200 {users}, 不写文件不下线不记日志');
  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }], perms: { grantRole: true }, body: { action: 'role', name: 'nobody', role: 'admin' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '没有这个用户' && g.calls.write.length === 0, 'users: role 目标不存在 -> 404 没有这个用户');
  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }], perms: { grantRole: true }, writeErr: true, body: { action: 'role', name: 'bob', role: 'admin' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 500 && g.calls.err[0][1] === '写入 users.json 失败: disk' && g.calls.reload === 0 && g.calls.drop.length === 0 && g.calls.log.length === 0, 'users: role 写文件失败 -> 500 写入 users.json 失败: <msg>, 不 reload 不下线不记日志');

  const adminCfg = { userPerms: { alice: { a: 1 }, ALICE: { b: 2 }, bob: { c: 3 } } };
  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }, { name: 'Alice', role: 'viewer' }], adminCfg, body: { action: 'delete', name: 'alice' } });
  j = (await g.run(), g.out());
  ok(g.calls.write.length === 1 && g.calls.write[0].length === 1 && g.calls.write[0][0].name === 'bob' && g.calls.updAdmin === 1 && Object.keys(g.calls.adminDraft.userPerms).join(',') === 'bob' && g.calls.log[0][0] === '已清理账号的单独权限:alice, ALICE' && g.calls.reload === 1 && g.calls.authClear === 1 && g.calls.drop[0][1] === 'user-deleted' && g.calls.log[1][0] === '已删除用户:alice' && g.calls.json[0][0] === 200 && j.users[0].name === 'pub', 'users: delete 大小写不敏感删号 -> 写过滤后的表, 清理该账号全部大小写 userPerms 键并记日志, reload+清 authCache+下线 user-deleted+删除日志+200');
  ok(g.req.__auditAction === 'users.delete' && g.req.__auditTarget === 'alice', 'users: delete 解析后设置 __auditAction=users.delete 与 __auditTarget=目标账号');
  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }, { name: 'alice', role: 'viewer' }], adminCfg: { userPerms: { bob: { c: 3 } } }, body: { action: 'delete', name: 'alice' } });
  await g.run();
  ok(g.calls.updAdmin === 1 && g.calls.log.length === 1 && g.calls.log[0][0] === '已删除用户:alice' && g.calls.drop[0][1] === 'user-deleted' && g.calls.reload === 1 && g.calls.authClear === 1, 'users: delete 目标无单独权限 -> updateAdminCfg 返回 skip, 不写清理日志, 其余删除流程照常');
  g = mkUsers({ users: [{ name: 'bob', role: 'viewer' }, { name: 'alice', role: 'viewer' }], adminCfg, adminErr: true, body: { action: 'delete', name: 'alice' } });
  const cleanupFailRet = await g.run();
  const cleanupFailBody = g.out();
  ok(cleanupFailRet === 'json' && g.calls.json[0][0] === 500 && cleanupFailBody.code === 'perm-cleanup-failed' && /用户已删除, 但清理单独权限失败: admin disk/.test(cleanupFailBody.error) && g.calls.write.length === 1 && g.calls.log[0][0] === '清理账号权限失败:admin disk' && g.calls.log[1][0] === '已删除用户:alice' && g.calls.reload === 1 && g.calls.authClear === 1 && g.calls.drop[0][1] === 'user-deleted', 'D-17: delete 清理权限抛错 -> 完成删号/会话清理但回 500 perm-cleanup-failed, 不再静默 200');
  g = mkUsers({ users: [{ name: 'alice', role: 'viewer' }], body: { action: 'delete', name: 'nobody' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '没有这个用户' && g.calls.write.length === 0 && g.calls.updAdmin === 0, 'users: delete 目标不存在 -> 404 没有这个用户, 不写文件不清理权限');
  g = mkUsers({ users: [{ name: 'alice', role: 'viewer' }], writeErr: true, body: { action: 'delete', name: 'alice' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 500 && g.calls.err[0][1] === '写入 users.json 失败: disk' && g.calls.updAdmin === 0 && g.calls.reload === 0 && g.calls.drop.length === 0, 'users: delete 写文件失败 -> 500 写入 users.json 失败: <msg>, 不清理权限不 reload 不下线');
}

/* ---------- 3y. /api/browse route ---------- */
{
  ok(browseRoute.path === '/api/browse' && browseRoute.methods.join(',') === 'GET,HEAD' && browseRoute.auth === 'content' && browseRoute.perm === null &&
    browseRoute.onMethodMismatch === undefined, 'browse: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 由全局方法闸 405)');
  const bt = createRouteTable([browseRoute]);
  ok(bt.resolve('/api/browse', 'GET') === browseRoute && bt.resolve('/api/browse', 'HEAD') === browseRoute && bt.resolve('/api/browse', 'POST') === null && bt.resolve('/api/browseopts', 'GET') === null, 'browse: 表中仅 /api/browse 的 GET/HEAD 命中, POST 与 /api/browseopts 不命中');

  const mkBEnt = (name, kind) => ({ name, isDirectory: () => kind === 'dir', isSymbolicLink: () => kind === 'link' });
  function mkBrowse(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], admin: 0, local: 0, perm: [], drives: 0, readdir: null, stat: [], rootFor: [], hidden: [], listCalls: [] };
    const req = o.req || { headers: {} };
    const stats = o.stats || {};
    const ctx = {
      req, res: {}, u: new URL('http://x/api/browse' + (o.query || '')), user: null,
      requireAdmin: (r) => { calls.admin++; return { ok: true }; },
      requireLocalPage: (r) => { calls.local++; return o.local === undefined ? true : o.local; },
      admPerm: (r, key) => { calls.perm.push(key); return o.perms ? Boolean(o.perms[key]) : false; },
      path: o.pathStub || path,
      fsp: {
        readdir: async (abs, opts) => { calls.readdir = [abs, opts]; if (o.readdirErr) throw o.readdirErr; return o.ents || []; },
        stat: async (full) => { calls.stat.push(full); const v = stats[full]; if (v instanceof Error) throw v; if (v === undefined) return { isDirectory: () => false, size: 0 }; return v; },
      },
      listDrives: async () => { calls.drives++; return o.drives || [{ name: '备份 (G:)', path: 'G:\\' }]; },
      isSysDirName: (name) => (o.sysNames || ['$RECYCLE.BIN', 'System Volume Information']).includes(name),
      getBrowseOpts: () => ({ hideSystem: o.hideSystem === undefined ? true : o.hideSystem }),
      rootFor: (p) => { calls.rootFor.push(p); return o.rootMap ? o.rootMap[p] || null : null; },
      isHiddenUnder: (root, full) => { calls.hidden.push([root, full]); if (o.hiddenFn) return o.hiddenFn(root, full); return o.hiddenSet ? o.hiddenSet.has(full) : false; },
      sendError: (r, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, obj]); return 'json'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, run: () => browseRoute.handler(ctx) };
  }

  let g = mkBrowse({ local: true });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.admin === 1 && g.calls.local === 1 && g.calls.perm.length === 0 && g.calls.drives === 1 && j.path === '' && j.parent === '' && j.dirs.length === 1 && j.dirs[0].path === 'G:\\' && j.files.length === 0 && j.truncated === false, 'browse: 本机页且 path 为空 -> 不查 admPerm, listDrives() 列盘符, 200 {path:"", parent:"", dirs:drives, files:[], truncated:false}');
  g = mkBrowse({ local: false, perms: {} });
  ok(await g.run() === 'err' && g.calls.admin === 1 && g.calls.local === 1 && g.calls.perm.join(',') === 'browse' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[显示服务器磁盘]查看权限, 请联系管理员开放' && g.calls.drives === 0 && g.calls.readdir === null, 'browse: 非本机页且无 browse 权限 -> 403 显示服务器磁盘权限文案, 不列盘不 readdir');
  g = mkBrowse({ local: false, perms: { browse: true } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.perm.join(',') === 'browse' && g.calls.drives === 1 && j.dirs.length === 1, 'browse: 远程管理员有 browse 权限 -> 允许列盘');
  g = mkBrowse({ local: false, perms: { browse: false, other: true } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.perm.join(',') === 'browse', 'browse: 远程仅其他权限不算, 固定查 browse 键');

  g = mkBrowse({ query: '?path=x', pathStub: { resolve: () => { throw new Error('bad path'); } } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '路径不合法' && g.calls.readdir === null && g.calls.drives === 0, 'browse: path.resolve 抛错 -> 400 路径不合法, 不 readdir 不列盘');
  g = mkBrowse({ query: '?path=rel', pathStub: { resolve: () => 'rel', isAbsolute: () => false } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '需要绝对路径' && g.calls.readdir === null, 'browse: resolve 后非绝对路径 -> 400 需要绝对路径');

  for (const [code, msg] of [['ENOENT', '这个文件夹不存在'], ['EACCES', '没有权限打开这个文件夹'], ['EPERM', '没有权限打开这个文件夹'], ['ENOTDIR', '这不是文件夹'], ['EIO', 'boom']]) {
    const err = new Error('boom'); err.code = code;
    g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media'), readdirErr: err });
    const r = await g.run();
    ok(r === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '打不开:' + msg && g.calls.readdir[0] === path.resolve('C:\\media') && g.calls.readdir[1].withFileTypes === true && g.calls.drives === 0, 'browse: readdir ' + code + ' -> 400 打不开:' + msg + ', readdir(abs,{withFileTypes:true}) 不列盘');
  }
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media'), readdirErr: { message: 'raw err' } });
  ok(await g.run() === 'err' && g.calls.err[0][1] === '打不开:raw err', 'browse: readdir 未知 code 带 message -> 打不开:<message>');
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media'), readdirErr: { message: '' } });
  ok(await g.run() === 'err' && g.calls.err[0][1].startsWith('打不开:') && g.calls.err[0][1].length > 4, 'browse: readdir 未知 code 无 message -> 打不开:<String(e)>');

  const BASE = path.resolve('C:\\media');
  const pJoin = (n) => path.join(BASE, n);
  const dirEnts = [
    mkBEnt('docs', 'dir'), mkBEnt('$RECYCLE.BIN', 'dir'), mkBEnt('hiddenDir', 'dir'), mkBEnt('System Volume Information', 'dir'),
    mkBEnt('a10', 'dir'), mkBEnt('a2', 'dir'),
  ];
  const hiddenSet = new Set([pJoin('hiddenDir')]);
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media'), ents: dirEnts, hiddenSet });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.dirs.map((x) => x.name).join(',') === 'a2,a10,docs' && j.files.length === 0 && j.path === BASE && j.parent === path.dirname(BASE) && j.truncated === false && g.calls.drives === 0, 'browse: 目录默认 hideSystem=true 隐藏系统目录与隐藏名单目录, 按 zh-CN 数字序排序 (a2 在 a10 前), 非根不列盘');
  ok(j.dirs.every((x) => !('hidden' in x) && !('sys' in x)) && j.drives === undefined && g.calls.stat.length === 0, 'browse: 普通目录 cell 仅 {name,path}, 无 hidden/sys 键; 响应 drives 为 undefined; 普通 dirent 不额外 stat');
  ok(g.calls.hidden.some((h) => h[0] === null && h[1] === pJoin('docs')) && g.calls.rootFor.includes(pJoin('docs')) && g.calls.rootFor.includes(BASE), 'browse: rootFor(full) 为空时 isHiddenUnder 回落 rootFor(abs), 隐藏判定收 (root, full)');

  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media') + '&hidden=1', ents: dirEnts, hiddenSet });
  j = (await g.run(), g.out());
  const byName = Object.fromEntries(j.dirs.map((x) => [x.name, x]));
  ok(j.dirs.length === 6 && byName['hiddenDir'].hidden === true && !('sys' in byName['hiddenDir']) && byName['$RECYCLE.BIN'].sys === true && !('hidden' in byName['$RECYCLE.BIN']) && byName['System Volume Information'].sys === true && !('hidden' in byName['docs']) && !('sys' in byName['docs']), 'browse: hidden=1 -> 系统目录与隐藏名单目录都保留, 分别注记 sys:true / hidden:true (非系统不标 sys, 非隐藏不标 hidden)');
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media') + '&hidden=0', ents: dirEnts, hiddenSet });
  j = (await g.run(), g.out());
  ok(j.dirs.map((x) => x.name).join(',') === 'a2,a10,docs', 'browse: hidden=0 等同未开, 仍过滤两类目录');
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media'), ents: dirEnts, hiddenSet, hideSystem: false });
  j = (await g.run(), g.out());
  const bn2 = Object.fromEntries(j.dirs.map((x) => [x.name, x]));
  ok(j.dirs.length === 5 && bn2['$RECYCLE.BIN'].sys === true && bn2['System Volume Information'].sys === true && !bn2['hiddenDir'] && bn2['docs'] && !('sys' in bn2['docs']), 'browse: hideSystem=false 时系统目录保留并仍注记 sys:true, 但隐藏名单目录仍被过滤');
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media') + '&hidden=1', ents: dirEnts, hiddenSet, hideSystem: false });
  j = (await g.run(), g.out());
  ok(j.dirs.length === 6, 'browse: hideSystem=false + hidden=1 -> 全部目录保留');

  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media') + '&hidden=1', ents: [mkBEnt('both', 'dir')], hiddenSet: new Set([pJoin('both')]), sysNames: ['both'] });
  j = (await g.run(), g.out());
  ok(j.dirs.length === 1 && j.dirs[0].hidden === true && j.dirs[0].sys === true, 'browse: 同时命中系统名与隐藏名单 -> cell 同时带 hidden:true 与 sys:true');

  const extSysNames = ['Recovery', 'Boot', 'Documents and Settings', '$WinREAgent', '$Windows.~BT', '$Windows.~WS', '$SysReset', 'Config.Msi'];
  const extSysEnts = extSysNames.map((n) => mkBEnt(n, 'dir')).concat([mkBEnt('docs', 'dir')]);
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\'), ents: extSysEnts, sysNames: extSysNames });
  j = (await g.run(), g.out());
  ok(j.dirs.map((x) => x.name).join(',') === 'docs', 'browse: 扩展系统目录名单 (Recovery/Boot/Documents and Settings 等) 在 hideSystem=true 时全部过滤');
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\'), ents: extSysEnts, sysNames: extSysNames, hideSystem: false });
  j = (await g.run(), g.out());
  const extByName = Object.fromEntries(j.dirs.map((x) => [x.name, x]));
  ok(j.dirs.length === extSysNames.length + 1 && extSysNames.every((n) => extByName[n] && extByName[n].sys === true) && extByName.docs && !('sys' in extByName.docs), 'browse: hideSystem=false 时扩展系统目录保留并带 sys:true, 普通目录不标');

  const statsFiles = {};
  statsFiles[pJoin('photo.PNG')] = { isDirectory: () => false, size: 300 };
  statsFiles[pJoin('broken.jpg')] = new Error('stat fail');
  statsFiles[pJoin('link.jpg')] = { isDirectory: () => false, size: 50 };
  statsFiles[pJoin('linkdir')] = { isDirectory: () => true, size: 0 };
  const fileEnts = [
    mkBEnt('docs', 'dir'), mkBEnt('note.txt', 'file'), mkBEnt('photo.PNG', 'file'), mkBEnt('broken.jpg', 'file'),
    mkBEnt('link.jpg', 'link'), mkBEnt('linkdir', 'link'), mkBEnt('brokenlink', 'link'),
  ];
  const rootMap = { [pJoin('linkdir')]: { name: 'rootX' } };
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media') + '&files=1&ext=' + encodeURIComponent(' .PNG , ,.jpg '), ents: fileEnts, stats: statsFiles, rootMap });
  j = (await g.run(), g.out());
  ok(j.dirs.map((x) => x.name).join(',') === 'docs,linkdir' && j.dirs[1].path === pJoin('linkdir'), 'browse: 符号链接经 stat 判定为目录后归入 dirs');
  ok(j.files.map((x) => x.name).join(',') === 'broken.jpg,link.jpg,photo.PNG' && j.files.find((x) => x.name === 'photo.PNG').size === 300 && j.files.find((x) => x.name === 'broken.jpg').size === 0 && j.files.find((x) => x.name === 'link.jpg').size === 50 && j.files.find((x) => x.name === 'note.txt') === undefined && j.files.find((x) => x.name === 'brokenlink') === undefined, 'browse: files=1 + ext 小写去空白过滤 -> 仅保留后缀匹配文件 (大小写不敏感), 文件 stat 失败 size 归 0, 非匹配后缀/断开链接被跳过/排除', JSON.stringify({ files: j.files, dirs: j.dirs.map((x) => x.name) }));
  ok(g.calls.stat.includes(pJoin('brokenlink')) && !g.calls.hidden.some((h) => h[1] === pJoin('brokenlink')), 'browse: 断开符号链接 stat 抛错被 continue 跳过, 不进隐藏判定/目录/文件');
  ok(g.calls.hidden.some((h) => h[0] && h[0].name === 'rootX' && h[1] === pJoin('linkdir')), 'browse: rootFor(full) 命中时作为隐藏判定所属根');

  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media'), ents: fileEnts, stats: statsFiles });
  j = (await g.run(), g.out());
  ok(j.files.length === 0 && j.dirs.map((x) => x.name).join(',') === 'docs,linkdir' && g.calls.stat.every((s) => s === pJoin('linkdir') || s === pJoin('link.jpg') || s === pJoin('brokenlink')) && g.calls.stat.length === 3, 'browse: files 未开 -> 普通文件直接跳过不 stat, 符号链接仍按 stat 判定目录/跳过');

  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media') + '&files=1&ext=' + encodeURIComponent('.TXT'), ents: [mkBEnt('A.TXT', 'file'), mkBEnt('b.txt', 'file')], stats: { [pJoin('A.TXT')]: { isDirectory: () => false, size: 10 }, [pJoin('b.txt')]: { isDirectory: () => false, size: 20 } } });
  j = (await g.run(), g.out());
  ok(j.files.length === 2 && j.files[0].name === 'A.TXT' && j.files[1].name === 'b.txt', 'browse: ext 参数小写化后与文件名小写后缀匹配, 排序稳定');

  const many = [];
  for (let i = 0; i < 2001; i++) many.push(mkBEnt('d' + String(i).padStart(4, '0'), 'dir'));
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media'), ents: many });
  j = (await g.run(), g.out());
  ok(j.dirs.length === 2000 && j.truncated === true, 'browse: 条目总数达 2000 上限 -> 只收 2000 项且 truncated:true (第 2001 项未处理)');
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media'), ents: many.slice(0, 2000) });
  j = (await g.run(), g.out());
  ok(j.dirs.length === 2000 && j.truncated === false, 'browse: 恰好 2000 项 -> 全收且 truncated:false');

  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\'), ents: [] });
  j = (await g.run(), g.out());
  ok(j.path === path.resolve('C:\\') && j.parent === '' && j.drives && j.drives.length === 1 && g.calls.drives === 1 && j.truncated === false, 'browse: 盘符根目录 -> parent:"" 且 drives 再次调用 listDrives() 给出');
  g = mkBrowse({ query: '?path=' + encodeURIComponent('C:\\media\\sub') + '&files=0&hidden=yes', ents: [] });
  j = (await g.run(), g.out());
  ok(j.files.length === 0 && g.calls.drives === 0 && j.parent === path.dirname(path.resolve('C:\\media\\sub')), 'browse: files=0/hidden=yes 严格等于 1 才生效, 非根目录不列盘');
}

/* ---------- 3z. /api/config route ---------- */
{
  ok(configRoute.path === '/api/config' && configRoute.methods.join(',') === 'GET,HEAD' && configRoute.auth === 'content' && configRoute.perm === null &&
    configRoute.onMethodMismatch === undefined, 'config: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 落到全局方法闸 405)');
  const ct = createRouteTable([configRoute]);
  ok(ct.resolve('/api/config', 'GET') === configRoute && ct.resolve('/api/config', 'HEAD') === configRoute && ct.resolve('/api/config', 'POST') === null && ct.resolve('/api/config', 'DELETE') === null, 'config: 表中仅 GET/HEAD 命中, POST/DELETE 不命中');

  function mkCfg(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], admin: 0, covers: 0, roots: 0, rootsFor: null, overrides: 0, pub: [], getUsers: 0, cfgRt: 0, srt: 0, adminCfg: 0, lookup: null, thumbCfg: 0, ffmpeg: 0, eff: 0, mode: 0 };
    const rtState = Object.assign({ rootsBroken: false, usersBroken: false, sharpMod: { ok: true } }, o.rtState || {});
    const req = o.req || { headers: {}, method: o.method || 'GET' };
    const ctx = {
      req, res: {}, u: new URL('http://x/api/config' + (o.query || '')),
      user: o.user === undefined ? { name: 'alice' } : o.user,
      principal: o.principal === undefined ? null : o.principal,
      requireAdmin: (r) => { calls.admin++; return o.adm || { ok: true, viaLocal: true, user: null, role: 'admin' }; },
      getCovers: () => { calls.covers++; return o.covers || { list: ['a.jpg'], auto: true }; },
      getRoots: () => { calls.roots++; if (o.rootsSetsBroken) rtState.rootsBroken = true; return o.roots || [{ name: 'root', path: 'R', hidden: ['x'], users: ['a'] }]; },
      rootsFor: (usr) => { calls.rootsFor = usr; return o.visible || [{ name: 'v', path: 'V' }]; },
      getConfigRuntime: () => { calls.cfgRt++; return Object.assign({}, rtState); },
      DATA_DIR_RELOCATED: Boolean(o.relocated), DATA_DIR: o.dataDir || 'C:\\data', APP_DIR_WRITABLE: o.writable === undefined ? true : o.writable,
      APP_VERSION: '1.2.3', PORT: 8787, THEME_MODES: ['auto', 'light', 'dark'], THEME_FILE: 'C:\\theme.json', THUMB_BG: '0b0e12',
      LIST_LIMIT: 5000, SEARCH_IDX_FILE: 'C:\\search.idx',
      getOverrides: () => { calls.overrides++; return o.overrides || { 'r/a': { users: ['x'] } }; },
      getUsers: () => { calls.getUsers++; if (o.usersSetsBroken) rtState.usersBroken = true; if (o.usersSetsRootsBroken) rtState.rootsBroken = true; return o.users === undefined ? [{ name: 'x' }] : o.users; },
      publicUsers: (full) => { calls.pub.push(full); return [{ name: 'x', role: 'admin' }]; },
      getAdminCfg: () => { calls.adminCfg++; return o.cfgAdmin || { remoteEnabled: false, remotePerms: { a: true }, userPerms: { bob: { log: true } } }; },
      lookupUserPerms: (map, name) => { calls.lookup = [map, name]; return o.myPerms || { log: true }; },
      getThumbCfg: () => { calls.thumbCfg++; return o.thumbOpt || { videoSecond: 3, transcoder: 'auto' }; },
      ffmpegPath: () => { calls.ffmpeg++; return o.ff === undefined ? 'C:\\ff.exe' : o.ff; },
      ffmpegEncoderStatus: () => o.encoders || [{ codec: 'libx264', can: true }],
      imageThumbsInfo: () => o.imageThumbs || { engine: 'sharp' },
      thumbBrowseInfo: () => o.thumbs || { source: 'thumb' },
      getThemeCfg: () => o.themeCfg || { default: 'auto' },
      searchReady: () => (o.ready === undefined ? true : o.ready),
      searchIdxFresh: () => (o.fresh === undefined ? true : o.fresh),
      searchCfgEffective: () => { calls.eff++; return o.effective || { resultMax: 100, scanLimit: 5000, staleHours: 24, rebuildHours: 0 }; },
      searchEngineMode: () => { calls.mode++; return o.mode || 'auto'; },
      rootsCoveredByIndex: () => (o.indexCovers === undefined ? true : o.indexCovers),
      indexStat: () => ({ size: 99, savedAt: 22 }),
      evStatus: () => ({ ok: true, ver: '2.0' }),
      getSearchRuntime: () => {
        calls.srt++;
        return o.srt || {
          searchScan: { files: 10, dirs: 2, running: false, hitLimit: false, limitUsed: 5, error: '', dirsDone: 3, pendingDirs: 1, scanRoots: ['r'], scanMs: 77 },
          searchIdxLoaded: true, searchEngineApplied: 'auto',
          searchLast: { engine: 'auto', ms: 12, at: 1000, q: 'q', err: '', fellBack: false, fails: 0 },
        };
      },
      taskRegistry: { queueCounts: () => o.queue || { thumb: 1, play: 0 } },
      lanUrls: () => o.lan || ['http://192.168.0.2:8787'],
      sendError: (r, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, obj]); return 'json'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, run: () => configRoute.handler(ctx) };
  }

  let g = mkCfg({ query: '?full=1', adm: { ok: false, reason: 'denied' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '需要管理员: 本机页面,托盘令牌,或已登录的远程管理员' && g.calls.admin === 1 && g.calls.covers === 0 && g.calls.roots === 0 && g.calls.json.length === 0, 'config: full=1 且 requireAdmin 失败 -> 403 原文案, 不读 covers/roots 不响应');

  g = mkCfg({ adm: { ok: false, reason: 'denied' }, principal: { viaLocal: true }, user: { name: 'alice' } });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && g.calls.covers === 1 && g.calls.roots === 1 && g.calls.rootsFor && g.calls.rootsFor.name === 'alice' && j.folders.length === 1 && j.folders[0].name === 'v' && j.folders[0].path === 'V' && Object.keys(j.folders[0]).join(',') === 'name,path' && j.overrides === undefined && 'overrides' in j && j.users === undefined && 'users' in j && g.calls.overrides === 0 && g.calls.pub.length === 0, 'config: 非 full 且未通过管理员 -> 过滤为空 visibleRoots: 只回 {name,path}, 不给 overrides/users (键存在值 undefined), 不查 overrides/publicUsers');
  ok(j.version === '1.2.3' && j.rootLabel === '首页' && j.lanUrls[0] === 'http://192.168.0.2:8787' && j.port === 8787 && !('warnings' in j) && j.listLimit === 5000 && j.thumbBg === '#0b0e12' && j.foldersBroken === false, 'config: 顶层版本/标签/局域网地址/端口/列表上限/缩略图底色透传; 无 warnings 键; foldersBroken 为布尔 false');
  ok(!('configBroken' in j) && !('dataDir' in j) && !('appDirWritable' in j), 'config: 非管理员响应不含 configBroken/dataDir/appDirWritable 三个键');
  ok(j.userCount === 1 && g.calls.getUsers >= 2 && j.authRequired === true && typeof j.foldersBroken === 'boolean', 'config: 用户数取 getUsers().length, 有账号 -> authRequired true; foldersBroken 恒为布尔');
  ok(j.me.viaLocal === true && j.me.user && j.me.user.name === 'alice' && j.me.role === null && j.me.admin === false, 'config: 未通过管理员时 me 用 principal.viaLocal 与 user 对象, role null, admin false');
  ok(j.admin.remoteEnabled === false && j.admin.remotePerms.a === true && j.admin.myPerms === null && g.calls.lookup === null && g.calls.adminCfg === 2, 'config: 非管理员 myPerms null 不查 lookupUserPerms; getAdminCfg 调两次 (remoteEnabled/remotePerms)');
  ok(j.search.indexFile === '' && j.search.scanError === '' && j.search.lastQuery === null, 'config (D-23): 非管理员隐去索引绝对路径/扫描错误/上次查询');

  g = mkCfg({ query: '?full=1', adm: { ok: true, viaLocal: false, user: 'bob', role: 'admin' }, user: null, principal: { viaLocal: true },
    roots: [{ name: 'root', path: 'R', hidden: ['x'], users: ['a'] }, { name: 'r2', path: 'R2' }],
    overrides: { 'r/a': { users: ['x'] } }, publicUsersOut: [{ name: 'x', role: 'admin' }], users: [{ name: 'x' }, { name: 'y' }],
    cfgAdmin: { remoteEnabled: true, remotePerms: { a: true }, userPerms: { bob: { logRaw: true } } }, myPerms: { logRaw: true },
    thumbOpt: { videoSecond: 7, transcoder: 'hardware' }, ff: 'C:\\bin\\ffmpeg.exe', encoders: [{ codec: 'h264_nvenc', can: true }],
    imageThumbs: { engine: 'sharp', available: true }, thumbs: { source: 'original' }, themeCfg: { default: 'dark' },
    queue: { thumb: 2, play: 3 }, lan: ['http://10.0.0.5:8787'], writable: false, ready: false, fresh: false, mode: 'index',
    effective: { resultMax: 321, scanLimit: 9000, staleHours: 12, rebuildHours: 6 }, indexCovers: false,
    srt: { searchScan: { files: 11, dirs: 4, running: true, hitLimit: true, limitUsed: 9000, error: 'disk', dirsDone: 8, pendingDirs: 2, scanRoots: ['r1', 'r2'], scanMs: 55 }, searchIdxLoaded: false, searchEngineApplied: 'auto', searchLast: { engine: 'index', ms: 8, at: 99, q: 'abc', err: 'e', fellBack: true, fails: 3 } } });
  j = (await g.run(), g.out());
  ok(j.folders.length === 2 && j.folders[0].name === 'root' && j.folders[0].hidden.join(',') === 'x' && j.folders[0].users.join(',') === 'a' && j.folders[1].name === 'r2' && Array.isArray(j.folders[1].hidden) && j.folders[1].hidden.length === 0 && !('users' in j.folders[1]) && g.calls.rootsFor === null && g.calls.overrides === 1 && JSON.stringify(j.overrides) === JSON.stringify({ 'r/a': { users: ['x'] } }), 'config: full 通过管理员 -> folders 用全量根并保留 hidden/users (无 users 则不输出该键), overrides 给出且不调用 rootsFor');
  ok(j.users.length === 1 && j.users[0].role === 'admin' && g.calls.pub.join(',') === 'true' && j.userCount === 2 && j.authRequired === true, 'config: full -> users=publicUsers(true), userCount 反映 getUsers 数量, authRequired true');
  ok(j.me.viaLocal === false && j.me.user === 'bob' && j.me.role === 'admin' && j.me.admin === true, 'config: 远程管理员通过 -> me 用 adm 的 viaLocal/user/role/admin (忽略 principal)');
  ok(j.admin.remoteEnabled === true && j.admin.remotePerms.a === true && JSON.stringify(j.admin.myPerms) === JSON.stringify({ logRaw: true }) && g.calls.lookup[0] && g.calls.lookup[0].bob && g.calls.lookup[0].bob.logRaw === true && g.calls.lookup[1] === 'bob' && g.calls.adminCfg === 3, 'config: 远程管理员 myPerms 经 lookupUserPerms(getAdminCfg().userPerms, adm.user), getAdminCfg 共三次');
  ok(j.covers.length === 1 && j.coverAuto === true && j.videoThumbSecond === 7 && j.transcoder === 'hardware' && j.videoThumbs === true && j.remux === true && g.calls.thumbCfg === 2 && g.calls.ffmpeg === 2, 'config: covers/coverAuto, 缩略图配置两次读取 (videoSecond/transcoder), ffmpegPath 两次判断 videoThumbs/remux');
  ok(j.encoders[0].codec === 'h264_nvenc' && j.imageThumbs.available === true && j.thumbs.source === 'original' && j.theme.default === 'dark' && j.theme.modes.join(',') === 'auto,light,dark' && j.theme.cookie === 'fb-theme' && j.theme.file === 'C:\\theme.json' && j.queues.thumb === 2 && j.queues.play === 3, 'config: 编码器/图片引擎/浏览图源/主题/任务队列字段透传');
  ok(j.search.enabled === true && j.search.indexed === 11 && j.search.dirs === 4 && j.search.ready === false && j.search.scanning === true && j.search.stale === true && j.search.max === 321 && j.search.engine === 'index' && j.search.engineApplied === 'auto' && j.search.enginePendingRestart === true && j.search.indexFile === 'C:\\search.idx' && j.search.scanLimit === 9000 && j.search.hitLimit === true && j.search.limitUsed === 9000 && j.search.scanError === 'disk', 'config: search 计数/状态/引擎/待重启/上限/触顶/错误映射正确');
  ok(j.search.indexLoaded === false && j.search.dirsDone === 8 && j.search.pendingDirs === 2 && j.search.staleHours === 12 && j.search.rebuildHours === 6 && j.search.indexMaintained === true && j.search.indexRoots.join(',') === 'r1,r2' && j.search.indexCoversRoots === false && j.search.indexScanMs === 55 && j.search.size === 99 && j.search.savedAt === 22 && j.search.everything.ver === '2.0', 'config: search 进度/可用率/索引根/覆盖判定/indexStat 展开/everything 透传正确');
  ok(j.search.lastQuery.engine === 'index' && j.search.lastQuery.ms === 8 && j.search.lastQuery.at === 99 && j.search.lastQuery.q === 'abc' && j.search.lastQuery.err === 'e' && j.search.lastQuery.fellBack === true && j.search.lastQuery.fails === 3 && g.calls.eff === 4 && g.calls.mode === 3 && g.calls.srt === 1, 'config: lastQuery 映射完整; searchCfgEffective 调 4 次, searchEngineMode 调 3 次, 运行时只读一次');
  ok(j.listLimit === 5000 && j.lanUrls[0] === 'http://10.0.0.5:8787' && !('warnings' in j) && !('configBroken' in j) && !('dataDir' in j) && !('appDirWritable' in j) && j.foldersBroken === false, 'config: 远程管理员不含 configBroken/dataDir/appDirWritable 与 warnings; 常量和运行时值按本次 fixture 透传');

  g = mkCfg({ query: '?full=0', adm: { ok: true, viaLocal: true, user: null, role: 'admin' }, principal: null, user: null });
  j = (await g.run(), g.out());
  ok(g.calls.overrides === 0 && j.users === undefined && g.calls.pub.length === 0 && j.folders[0].name === 'v' && j.folders[0].path === 'V' && g.calls.rootsFor === null && g.calls.lookup === null && j.admin.myPerms === null && j.me.viaLocal === true && j.me.user === null && j.me.role === 'admin' && j.me.admin === true, 'config: full=0 等同未 full (过滤根, 不给 overrides/users); 本机管理员 myPerms null 不查 lookup');
  ok(j.configBroken && j.configBroken.folders === false && j.configBroken.users === false && j.dataDir === 'C:\\data' && j.appDirWritable === true && !('warnings' in j), 'config: 本机管理员 (ok 且 viaLocal=true) 返回 configBroken/dataDir/appDirWritable, 无 warnings 键');

  g = mkCfg({ adm: { ok: false, reason: 'denied' }, principal: null, user: null, users: [] });
  j = (await g.run(), g.out());
  ok(j.me.viaLocal === false && j.me.user === null && j.me.role === null && j.me.admin === false && j.authRequired === false && g.calls.getUsers === 2, 'config: 未登录且 principal 为 null -> me 三态确定布尔/null; 无账号且未损坏 -> authRequired false (getUsers 两次)');

  g = mkCfg({ query: '', adm: { ok: true, viaLocal: false, user: 'carol', role: 'admin' }, user: null, principal: null, myPerms: { log: true } });
  j = (await g.run(), g.out());
  ok(j.overrides === undefined && j.users === undefined && g.calls.overrides === 0 && g.calls.pub.length === 0 && JSON.stringify(j.admin.myPerms) === JSON.stringify({ log: true }) && g.calls.lookup[1] === 'carol' && g.calls.adminCfg === 3 && j.me.viaLocal === false && j.me.user === 'carol', 'config: 非 full 的远程管理员仍按调用人给 myPerms (lookupUserPerms), 但不给 full 才有的 overrides/users');
  ok(!('configBroken' in j) && !('dataDir' in j) && !('appDirWritable' in j) && !('warnings' in j), 'config: 非 full 的远程管理员同样不含 configBroken/dataDir/appDirWritable 与 warnings');

  g = mkCfg({ rtState: { usersBroken: true, rootsBroken: false, sharpMod: {} }, users: [{ name: 'x' }] });
  j = (await g.run(), g.out());
  ok(!('warnings' in j) && j.authRequired === true && j.configBroken.users === true && j.configBroken.folders === false && j.foldersBroken === false && g.calls.getUsers === 1, 'config: usersBroken=true -> 无 warnings 键; authRequired 短路不调 getUsers, 仅 userCount 调一次; 本机管理员 configBroken 反射运行时状态');

  g = mkCfg({ rtState: { rootsBroken: false, usersBroken: false, sharpMod: null } });
  j = (await g.run(), g.out());
  ok(!('warnings' in j) && typeof j.foldersBroken === 'boolean', 'config: sharpMod 缺失也不再生成 warnings 字段 (无 warnings 键)');

  g = mkCfg({ relocated: true, dataDir: 'D:\\lsdata', rtState: { rootsBroken: false, usersBroken: false, sharpMod: null }, rootsSetsBroken: true, usersSetsBroken: true, users: [{ name: 'x' }] });
  j = (await g.run(), g.out());
  ok(!('warnings' in j) && j.foldersBroken === true && j.authRequired === true && j.configBroken.folders === true && j.configBroken.users === true && j.dataDir === 'D:\\lsdata' && 'appDirWritable' in j, 'config: 无 warnings 键; foldersBroken 与 configBroken 在 getRoots 与 authRequired/getUsers 刷新后读到 true; 本机管理员带 dataDir/appDirWritable');

  g = mkCfg({ usersSetsRootsBroken: true, users: [{ name: 'x' }] });
  j = (await g.run(), g.out());
  ok(j.foldersBroken === true && j.configBroken.folders === true, 'config: foldersBroken 在 authRequired/getUsers 之后读取 (getUsers 更新 rootsBroken 后可见)');

  g = mkCfg({ ff: '', thumbOpt: { videoSecond: 1 } });
  j = (await g.run(), g.out());
  ok(j.videoThumbs === false && j.remux === false && j.transcoder === 'auto' && j.videoThumbSecond === 1 && g.calls.ffmpeg === 2, 'config: 无 ffmpeg -> videoThumbs/remux false; transcoder 缺省回落 auto');
}

/* ---------- 4a. /api/list route ---------- */
{
  ok(listRoute.path === '/api/list' && listRoute.methods.join(',') === 'GET,HEAD' && listRoute.auth === 'content' && listRoute.perm === null &&
    listRoute.onMethodMismatch === undefined, 'list: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 落到全局方法闸 405)');
  const lt = createRouteTable([listRoute]);
  ok(lt.resolve('/api/list', 'GET') === listRoute && lt.resolve('/api/list', 'HEAD') === listRoute && lt.resolve('/api/list', 'POST') === null && lt.resolve('/api/list', 'DELETE') === null, 'list: 表中仅 GET/HEAD 命中, POST/DELETE 不命中');

  const etagBody = { dir: 'movies', absPath: 'C:\\media\\movies', parent: '', recursive: false, kind: '', total: 1, limit: 5000, truncated: false, entries: [{ name: 'a', dir: true, mtime: 100 }] };
  const etag1 = listEtagForBody(etagBody);
  ok(/^W\/"list2-[0-9a-f]{32}"$/.test(etag1), 'list etag: 格式为弱校验 W/"list2-<32位十六进制内容哈希>"', etag1);
  ok(listEtagForBody(etagBody) === etag1, 'list etag: 相同稳定内容重复计算结果一致');
  const etagWithJobs = listEtagForBody({ ...etagBody, jobs: [{ rel: 'movies/a.mkv', pct: 42 }], queue: 2, active: 1, max: 20 });
  const etagWithJobs2 = listEtagForBody({ ...etagBody, jobs: [{ rel: 'movies/b.mkv', pct: 99 }], queue: 0, active: 0, max: 99 });
  ok(etagWithJobs === etag1 && etagWithJobs2 === etag1, 'list etag: jobs/queue/active/max 不参与哈希, 任务状态变化不影响 ETag');
  ok(listEtagForBody({ ...etagBody, entries: [{ name: 'a', dir: true, mtime: 101 }] }) !== etag1, 'list etag: entries 元数据变化 -> ETag 变化');
  ok(listEtagForBody({ ...etagBody, total: 2 }) !== etag1 && listEtagForBody({ ...etagBody, truncated: true }) !== etag1, 'list etag: total 或 truncated 变化 -> ETag 变化');
  ok(listEtagForBody({ ...etagBody, absPath: undefined }) !== etag1, 'list etag: 本机 absPath 与远程省略 absPath 的表示不同');

  function mkList(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], phases: [], rec: [], idx: [], toRel: [], get: null, put: null, single: null, listRoots: null, rootFor: null, rootsFor: null, cacheKeyArgs: null, sortSeen: null, markFn: null, jobs: 0 };
    const req = o.req || { headers: {}, method: o.method || 'GET' };
    const res = {};
    const recResults = o.recResults || null;
    let recIdx = 0;
    const ctx = {
      req, res, u: new URL('http://x/api/list' + (o.query || '')), user: o.user === undefined ? null : o.user,
      sendError: (r, st, msg) => { calls.err.push([st, msg]); return 'err'; },
      sendJson: (r, st, obj, extra) => { calls.json.push([st, obj, extra]); return 'json'; },
      rootsFor: (usr) => { calls.rootsFor = usr; return o.roots || [{ path: 'C:\\r1', name: 'r1' }, { path: 'C:\\r2', name: 'r2' }]; },
      RECURSIVE_LIMIT: o.recLimit === undefined ? 2000 : o.recLimit,
      LIST_LIMIT: o.limit === undefined ? 5000 : o.limit,
      listRecursive: async (absDir, kind, mark, usr, baseRel) => {
        calls.rec.push([absDir, kind, mark, usr, baseRel]);
        calls.markFn = mark;
        const idx = recIdx++;
        if (recResults && recResults[idx] instanceof Error) throw recResults[idx];
        if (recResults && Array.isArray(recResults[idx])) return recResults[idx];
        return o.rec || [{ name: 'f', path: 'X' }];
      },
      sortEntries: (arr) => { calls.sortSeen = arr.slice(); arr.sort((a, b) => String(a.name).localeCompare(String(b.name))); },
      listRoots: async (list, withAbs) => { calls.listRoots = [list, withAbs]; return o.rootEntries || [{ name: 'r1' }]; },
      resolvePath: (rel, usr) => { calls.resolve = [rel, usr]; return o.abs === undefined ? 'C:\\media\\sub' : o.abs; },
      fsp: { stat: async (abs) => { calls.stat = abs; if (o.statErr) throw new Error('gone'); return o.st || { isDirectory: () => true, mtimeMs: 1234.6 }; } },
      listCacheKey: (...a) => { calls.cacheKeyArgs = a; return 'KEY'; },
      getRootsStamp: () => { calls.stampCalls = (calls.stampCalls || 0) + 1; return o.stamp || 7; },
      getBrowseOpts: () => ({ hideSystem: o.hideSystem === undefined ? true : o.hideSystem }),
      markPhase: (r, name) => { calls.phases.push(name); },
      listCacheGet: (key, mt) => { calls.get = [key, mt]; return o.cached || null; },
      listCachePut: (key, mt, body) => { calls.put = [key, mt, body]; return o.putEtag || 'FRESH-ETAG'; },
      listSingle: async (abs, mark, usr, rel) => { calls.single = [abs, mark, usr, rel]; calls.markFn = mark; return o.entries || [{ name: 'a' }, { name: 'b' }]; },
      idxNoteDir: (...a) => { calls.idx.push(a); },
      rootFor: (abs) => { calls.rootFor = abs; return o.owner === undefined ? null : (o.owner === 'EQ' ? { path: abs, name: 'sub' } : o.owner); },
      toRel: (p) => { calls.toRel.push(p); return o.relMap ? o.relMap[p] || ('REL:' + p) : ('rel:' + p); },
      getRoots: o.getRoots ? () => o.getRoots : undefined,
      path,
      canAccess: o.canAccess,
      playJobsSnapshot: () => { calls.jobs++; return o.jobs || { jobs: [1], play: 'snap' }; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    const extra = () => (calls.json.length ? calls.json[calls.json.length - 1][2] : null);
    return { calls, out, extra, req, run: () => listRoute.handler(ctx) };
  }

  const ROOTS = [{ path: 'C:\\r1', name: 'r1' }, { path: 'C:\\r2', name: 'r2' }];
  let g = mkList({ roots: ROOTS, rootEntries: [{ name: 'R' }], jobs: { jobs: [], token: 3 } });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.dir === '' && j.absPath === null && j.parent === null && j.virtual === true && j.recursive === false && j.kind === '' && j.truncated === false && j.entries.length === 1 && j.entries[0].name === 'R' && j.token === 3 && g.calls.listRoots[1] === true && g.calls.listRoots[0].length === 2 && g.calls.resolve === undefined && g.calls.get === null, 'list: 虚拟根非递归 -> 200 virtual {dir:"",absPath:null,parent:null,...entries=listRoots(rootsFor(user), user===null), ...jobs}, 不解析路径不读缓存');
  g = mkList({ roots: ROOTS, user: { name: 'alice' } });
  await g.run();
  ok(g.calls.listRoots[1] === false && g.calls.rootsFor.name === 'alice', 'list: 远程用户虚拟根 -> listRoots 第二参 false (不带 abs), rootsFor 收当前 user');
  g = mkList({ query: '?dir=' + encodeURIComponent('///'), roots: ROOTS });
  await g.run();
  ok(g.calls.listRoots !== null && g.calls.resolve === undefined, 'list: dir 仅斜杠 -> 归一到空进入虚拟根');

  g = mkList({ query: '?dir=&recursive=1&kind=image', roots: ROOTS, user: { name: 'alice' }, recResults: [[{ name: 'b', path: 'B' }], [{ name: 'a', path: 'A' }]], jobs: { jobs: [7] } });
  j = (await g.run(), g.out());
  ok(g.calls.rec.length === 2 && g.calls.rec[0][0] === 'C:\\r1' && g.calls.rec[0][1] === 'image' && g.calls.rec[0][2] === undefined && g.calls.rec[0][3].name === 'alice' && g.calls.rec[0][4] === 'r1' && g.calls.rec[1][4] === 'r2', 'list: 虚拟根递归 -> 逐 rootsFor 调 listRecursive(r.path, mediaKind, undefined, user, r.name)');
  ok(g.calls.sortSeen.length === 2 && j.virtual === true && j.recursive === true && j.kind === 'image' && j.truncated === false && j.entries.map((x) => x.name).join(',') === 'a,b' && j.jobs.length === 1 && j.jobs[0] === 7 && g.calls.listRoots === null, 'list: 递归虚拟根汇总后 sortEntries 排序 (a,b), 透传 kind 与 jobs, 不列普通根, truncated 按上限比较');
  g = mkList({ query: '?dir=&recursive=1&kind=other', roots: ROOTS });
  await g.run();
  ok(g.calls.rec.length === 2 && g.calls.rec[0][1] === null, 'list: 递归 kind 非 image/video -> mediaKind null');
  g = mkList({ query: '?dir=&recursive=true&kind=video', roots: ROOTS });
  await g.run();
  ok(g.calls.rec.length === 0 && g.calls.listRoots !== null, 'list: recursive 严格等于 1, recursive=true 不触发递归');
  g = mkList({ query: '?dir=&recursive=1&kind=video', roots: ROOTS, recLimit: 2, recResults: [[{ name: 'x1' }, { name: 'x2' }, { name: 'x3' }], [{ name: 'late' }]] });
  j = (await g.run(), g.out());
  ok(g.calls.rec.length === 1 && j.truncated === true && j.entries.length === 2 && j.entries[0].name === 'x1' && j.entries[1].name === 'x2', 'list: 递归虚拟根达 RECURSIVE_LIMIT -> 停止遍历后续根, truncated true, entries slice(0, limit)');
  g = mkList({ query: '?dir=&recursive=1', roots: ROOTS, recResults: [new Error('offline'), [{ name: 'ok' }]], recLimit: 2 });
  j = (await g.run(), g.out());
  ok(g.calls.rec.length === 2 && j.entries.length === 1 && j.entries[0].name === 'ok' && j.truncated === false, 'list: 某根 listRecursive 抛错被吞跳过, 后续根仍汇总; entries 长度小于上限 not truncated');

  g = mkList({ query: '?dir=secret', abs: null });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这个文件夹不在列表里,或路径越界' && g.calls.stat === undefined && g.calls.get === null, 'list: resolvePath 失败 -> 404 这个文件夹不在列表里,或路径越界, 不 stat 不读缓存');
  g = mkList({ query: '?dir=movies', statErr: true });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '文件夹不存在' && g.calls.get === null, 'list: stat 失败 -> 404 文件夹不存在, 不读缓存');
  g = mkList({ query: '?dir=movies', st: { isDirectory: () => false, mtimeMs: 1 } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '不是文件夹' && g.calls.get === null, 'list: 非目录 -> 400 不是文件夹, 不读缓存');

  const cachedBody = { dir: 'cachedDir', entries: [{ name: 'old' }] };
  const cachedRec = { body: cachedBody, etag: 'CACHED-ETAG' };
  g = mkList({ query: '?dir=movies&kind=video', user: 'alice', cached: cachedRec, jobs: { token: 9 } });
  j = (await g.run(), g.out());
    ok(g.calls.resolve[0] === 'movies' && g.calls.resolve[1] === 'alice' && g.calls.stat === 'C:\\media\\sub' && g.calls.cacheKeyArgs.join('|') === 'C:\\media\\sub|false|video' && g.calls.get[0] === 'KEY|R:alice|c7|b:movies|hs1' && g.calls.get[1] === 1235, 'list: 缓存键 = listCacheKey(abs,recursive,mediaKind) + |R:user + |c<rootsStamp> + |b:<rel> + |hs<hideSystem> (含请求 rel, 别名不共享缓存)');
  ok(g.calls.phases.join(',') === 'dirstat,cache-hit' && j.dir === 'cachedDir' && j.entries[0].name === 'old' && j.token === 9 && g.extra() && g.extra().etag === 'CACHED-ETAG' && g.extra().cache === 'private, no-cache' && g.extra().req === g.req && g.calls.put === null && g.calls.single === null && g.calls.idx.length === 0 && cachedBody.token === undefined, 'list: 缓存命中 -> markPhase dirstat+cache-hit, 响应复用缓存记录中的 etag 并追加 jobs, 不重新列目录/不写回/不污染缓存体');

  g = mkList({ query: '?dir=movies&recursive=1&kind=image', user: null, cached: cachedRec, hideSystem: false });
  await g.run();
    ok(g.calls.cacheKeyArgs.join('|') === 'C:\\media\\sub|true|image' && g.calls.get[0] === 'KEY|L|c7|b:movies|hs0' && g.calls.jobs === 1 && g.extra().etag === 'CACHED-ETAG', 'list: 本机用户缓存键段 |L, hideSystem=false -> |hs0, 请求 rel 进入 |b, recursive=true 与 kind=image 进入 cacheKey; 命中仍用缓存 etag');

  const entries = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
  g = mkList({ query: '?dir=movies', limit: 2, entries, owner: 'EQ', relMap: { 'C:\\media\\sub': 'movies' }, jobs: { fresh: true } });
  j = (await g.run(), g.out());
  ok(g.calls.phases.join(',') === 'dirstat' && g.calls.single[0] === 'C:\\media\\sub' && g.calls.single[2] === null && g.calls.single[3] === 'movies' && typeof g.calls.single[1] === 'function' && g.calls.idx.length === 1 && g.calls.idx[0][0] === 'C:\\media\\sub' && g.calls.idx[0][1] === entries, 'list: 缓存未命中非递归 -> markPhase dirstat, listSingle(abs, mark, user, rel), idxNoteDir(abs, entries)');
  g.calls.markFn('subphase');
  ok(g.calls.phases.join(',') === 'dirstat,subphase', 'list: listSingle 的 mark 回调转发到 markPhase(res, name)');
  ok(j.dir === 'movies' && j.absPath === 'C:\\media\\sub' && j.parent === '' && j.recursive === false && j.kind === '' && j.total === 3 && j.limit === 2 && j.truncated === true && j.entries.length === 2 && j.entries[0].name === 'a' && j.fresh === true, 'list: 非递归超 LIST_LIMIT -> entries slice, total 保留原数, truncated true; 顶层目录 parent:""; local absPath 给出; jobs 合并进响应');
    ok(g.calls.put[0] === 'KEY|L|c7|b:movies|hs1' && g.calls.put[1] === 1235 && g.calls.put[2] !== g.extra() && g.calls.put[2].dir === 'movies' && g.calls.put[2].total === 3 && g.calls.put[2].entries.length === 2 && g.calls.put[2].fresh === undefined && g.calls.put[2].absPath === 'C:\\media\\sub', 'list: listCachePut 写入不含 jobs 的 body (与响应合并前一致), 缓存键含请求 rel');
  ok(g.extra() && g.extra().etag === 'FRESH-ETAG' && g.extra().cache === 'private, no-cache' && g.extra().req === g.req, 'list: 未命中响应使用 listCachePut 按内容返回的 etag 与 req/cache 选项');

  const exact = [{ name: 'a' }, { name: 'b' }];
  g = mkList({ query: '?dir=movies', limit: 2, entries: exact });
  j = (await g.run(), g.out());
  ok(j.total === 2 && j.truncated === false && j.entries.length === 2 && j.dir === 'movies' && j.parent === '' && g.calls.toRel.length === 0, 'list: 非递归恰好等于上限 -> truncated false; 顶层目录 body.dir=逻辑 rel, parent="" 且不再调 toRel(dirname(abs))');

  g = mkList({ query: '?dir=movies%2Fsub&recursive=1&kind=image', user: 'alice', limit: 2, recLimit: 2, recResults: [exact], owner: null });
  j = (await g.run(), g.out());
    ok(g.calls.cacheKeyArgs.join('|') === 'C:\\media\\sub|true|image' && g.calls.rec.length === 1 && g.calls.rec[0][0] === 'C:\\media\\sub' && g.calls.rec[0][1] === 'image' && g.calls.rec[0][3] === 'alice' && g.calls.rec[0][4] === 'movies/sub' && g.calls.idx.length === 0 && g.calls.put[0] === 'KEY|R:alice|c7|b:movies/sub|hs1', 'list: 缓存未命中递归 -> listRecursive(abs, mediaKind, mark, user, rel); 不调 idxNoteDir; 远程用户缓存键段 |R:alice');
  ok(j.recursive === true && j.limit === 2 && j.total === 2 && j.truncated === true && j.absPath === undefined && 'absPath' in j && j.entries.length === 2 && j.dir === 'movies/sub' && j.parent === 'movies', 'list: 递归恰好等于上限 -> truncated true; 远程用户 absPath undefined; body.dir=逻辑 rel, parent=逻辑父路径');
  ok(g.calls.put[2].truncated === true && g.calls.put[2].absPath === undefined && g.calls.put[2].jobs === undefined && g.extra().etag === 'FRESH-ETAG', 'list: 递归 body 同样不含 jobs 且保留 truncated/absPath 语义, 响应带内容 etag');

  g = mkList({ query: '?dir=movies&kind=bogus' });
  j = (await g.run(), g.out());
  ok(j.kind === '' && g.calls.cacheKeyArgs[2] === null && g.calls.put[2].kind === '', 'D-11: 非 image/video kind 规范为空, body 与缓存键一致');
  const bogusEtag = listEtagForBody(g.calls.put[2]);
  g = mkList({ query: '?dir=movies&kind=other' });
  j = (await g.run(), g.out());
  ok(j.kind === '' && g.calls.get[0] === g.calls.put[0] && listEtagForBody(g.calls.put[2]) === bogusEtag, 'D-11: bogus/other 共享规范缓存键且生成同一内容 ETag');

  g = mkList({ query: '?dir=linkroot%2FSub', getRoots: [{ name: 'LinkRoot', path: 'X:\\link' }], entries: exact });
  j = (await g.run(), g.out());
  ok(j.dir === 'LinkRoot/Sub' && j.parent === 'LinkRoot' && g.calls.single[3] === 'LinkRoot/Sub' && g.calls.get[0] === 'KEY|L|c7|b:linkroot/sub|hs1',
    'list: 根名按 getRoots 规范化, 根内别名子路径大小写保留; listSingle 收到同一逻辑 rel; 缓存键沿用归一 rel 小写',
    JSON.stringify({ dir: j.dir, parent: j.parent, baseRel: g.calls.single[3], key: g.calls.get[0] }));

  const listJobSnap = { jobs: [{ rel: 'r1\\a.mkv' }, { rel: 'r2\\b.mkv' }], queue: 1, active: 2, max: 4 };
  const onlyR1 = (rel) => rel.indexOf('r1\\') === 0;
  g = mkList({ roots: ROOTS, rootEntries: [{ name: 'R' }], jobs: listJobSnap, canAccess: onlyR1 });
  j = (await g.run(), g.out());
  ok(j.jobs.length === 1 && j.jobs[0].rel === 'r1\\a.mkv' && g.calls.jobs === 1, 'list: 虚拟根 jobs 按 canAccess 过滤, 只下发当前用户可见的任务');
  g = mkList({ query: '?dir=movies', cached: cachedRec, jobs: listJobSnap, canAccess: onlyR1 });
  j = (await g.run(), g.out());
  ok(j.jobs.length === 1 && j.jobs[0].rel === 'r1\\a.mkv' && g.calls.put === null, 'list: 缓存命中路径同样按 canAccess 过滤 jobs, 不污染缓存体');
  g = mkList({ query: '?dir=movies', entries: exact, jobs: listJobSnap, canAccess: onlyR1 });
  j = (await g.run(), g.out());
  ok(j.jobs.length === 1 && j.jobs[0].rel === 'r1\\a.mkv' && g.calls.put[2].jobs === undefined, 'list: 未命中路径按 canAccess 过滤 jobs 且缓存体不含 jobs');
  g = mkList({ roots: ROOTS, rootEntries: [{ name: 'R' }], jobs: listJobSnap });
  j = (await g.run(), g.out());
  ok(j.jobs.length === 2, 'list: 未注入 canAccess 时保持原样返回全部 jobs (旧调用兼容)');
}

/* ---------- 4b. /api/search route ---------- */
{
  ok(searchRoute.path === '/api/search' && searchRoute.methods.join(',') === 'GET,HEAD' && searchRoute.auth === 'content' && searchRoute.perm === null &&
    searchRoute.onMethodMismatch === undefined, 'search: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 落到全局方法闸 405)');
  const st = createRouteTable([searchRoute]);
  ok(st.resolve('/api/search', 'GET') === searchRoute && st.resolve('/api/search', 'HEAD') === searchRoute && st.resolve('/api/search', 'POST') === null && st.resolve('/api/search', 'DELETE') === null, 'search: 表中仅 GET/HEAD 命中, POST/DELETE 不命中');

  function mkSearch(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], canAccess: null, denied: [], eff: 0, mode: 0, ready: 0, fresh: 0, evConf: 0, via: [], idx: [], from: [], deleted: [], setFail: [], setLast: [], drop: 0 };
    const live = {
      searchScan: o.searchScan || { files: 10, dirs: 2, done: true, running: false, savedAt: 0, hitLimit: false },
      searchIdx: o.searchIdx || { delete: (k) => { calls.deleted.push(k); } },
      evReady: o.evReady === undefined ? true : o.evReady,
      evInfo: o.evInfo === undefined ? { error: '' } : o.evInfo,
      evDownUntil: o.evDownUntil || 0,
      evFailStreak: o.failStreak === undefined ? 2 : o.failStreak,
    };
    const ctx = {
      res: {}, u: new URL('http://x/api/search' + (o.query || '')), user: o.user === undefined ? 'alice' : o.user,
      canAccess: (rel, usr) => { calls.canAccess = [rel, usr]; return o.can === undefined ? true : o.can; },
      logDenied: (usr, rel) => { calls.denied.push([usr, rel]); },
      sendError: (r, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, obj]); return 'json'; },
      searchCfgEffective: () => { calls.eff++; return o.effective || { resultMax: 77 }; },
      searchEngineMode: () => { calls.mode++; return o.mode === undefined ? 'auto' : o.mode; },
      searchReady: () => { calls.ready++; return o.ready === undefined ? true : o.ready; },
      searchIdxFresh: () => { calls.fresh++; return o.fresh === undefined ? true : o.fresh; },
      evConfigured: () => { calls.evConf++; return o.evConfigured === undefined ? true : o.evConfigured; },
      getSearchLive: () => live,
      setEvFailStreak: (n) => { live.evFailStreak = n; calls.setFail.push(n); },
      setSearchLast: (v) => { live.searchLast = v; calls.setLast.push(v); },
      searchViaEverything: async (q, kind, limit, what, user) => {
        calls.via.push([q, kind, limit, what, user]);
        if (o.viaMutate) o.viaMutate(live);
        if (o.viaResult === undefined) return { entries: [{ name: 'e' }], ms: 5, scanned: 3 };
        return o.viaResult;
      },
      searchIndexed: (q, dir, kind, limit, what, user) => {
        calls.idx.push([q, dir, kind, limit, what, user]);
        if (o.idxMutate) o.idxMutate(live);
        return o.indexed === undefined ? [{ rel: 'a' }, { rel: 'bad' }] : o.indexed;
      },
      searchEntryFromIndex: async (rel, what, user) => {
        calls.from.push([rel, what, user]);
        if (o.entryHook) await o.entryHook(rel);
        if (o.entryFn) return o.entryFn(rel);
        return rel === 'bad' ? null : { name: rel, what };
      },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, live, out, run: () => searchRoute.handler(ctx) };
  }

  let g = mkSearch({ query: '?q=x&scope=dir&dir=private', can: false, user: 'bob' });
  ok(await g.run() === 'err' && g.calls.canAccess[0] === 'private' && g.calls.canAccess[1] === 'bob' && g.calls.denied.length === 1 && g.calls.denied[0][0] === 'bob' && g.calls.denied[0][1] === 'private' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这个文件夹不在列表里,或路径越界' && g.calls.evConf === 0 && g.calls.via.length === 0 && g.calls.idx.length === 0, 'search: scope=dir 且 dir 不可访问 -> logDenied + 404 原文案, 不进入搜索');
  g = mkSearch({ query: '?q=x&scope=dir&dir=', can: false });
  await g.run();
  ok(g.calls.canAccess === null && g.calls.denied.length === 0, 'search: scope=dir 但 dir 为空 -> 不做 canAccess/logDenied');
  g = mkSearch({ query: '?q=x&scope=all&dir=private', can: false });
  await g.run();
  ok(g.calls.canAccess === null, 'search: 非 dir scope 不检查 dir 权限');

  g = mkSearch({ query: '?q=hello&what=dir&kind=image&limit=5', mode: 'auto' });
  let j = (await g.run(), g.out());
  ok(g.calls.via.length === 1 && g.calls.via[0][0] === 'hello' && g.calls.via[0][1] === null && g.calls.via[0][2] === 5 && g.calls.via[0][3] === 'dir' && g.calls.via[0][4] === 'alice', 'search: what=dir 时 kind 强制 null, limit=5 透传, q/user 传给 searchViaEverything');
  ok(j.q === 'hello' && j.what === 'dir' && j.entries.length === 1 && j.entries[0].name === 'e' && j.total === 1 && j.truncated === false && j.engine === 'everything' && j.mode === 'auto' && j.engineMs === 5 && j.evErr === '' && j.fellBack === false && j.noFallback === false && j.dropped === 0 && j.indexed === 10 && j.dirs === 2 && j.ready === true && j.indexReady === true && j.scanning === false && j.indexAgeMs === 0 && j.stale === false && j.hitLimit === false && typeof j.elapsedMs === 'number', 'search: Everything 成功 -> 200 entries/engine everything/engineMs/truncated=(scanned 3 >= limit 5 否), mode/状态字段完整');
  ok(g.calls.setFail.join(',') === '0' && g.calls.setLast.length === 1 && g.calls.setLast[0].engine === 'everything' && g.calls.setLast[0].ms === 5 && g.calls.setLast[0].q === 'hello' && g.calls.setLast[0].err === '' && g.calls.setLast[0].fellBack === false && g.calls.setLast[0].fails === 0 && typeof g.calls.setLast[0].at === 'number' && g.live.evFailStreak === 0 && g.calls.idx.length === 0, 'search: Everything 成功 -> 连续失败归零并经 setEvFailStreak/setSearchLast 记录 (q 截 60, at/fails)');

  g = mkSearch({ query: '?q=x&kind=video' });
  await g.run();
  ok(g.calls.via[0][1] === 'video' && g.calls.via[0][2] === 77 && g.calls.via[0][3] === 'file', 'search: kind=video 透传, limit 缺省取 searchCfgEffective().resultMax=77');
  for (const [qs, want] of [['?q=x&limit=abc', 77], ['?q=x&limit=0', 77], ['?q=x&limit=-3', 1], ['?q=x&limit=99999', 2000], ['?q=x&limit=10', 10]]) {
    g = mkSearch({ query: qs });
    await g.run();
    ok(g.calls.via[0][2] === want, 'search: limit 解析 ' + qs + ' -> ' + want + ' (夹取 1..2000, 非数字/0 回落 resultMax)');
  }
  g = mkSearch({ query: '?q=x&kind=bogus' });
  await g.run();
  ok(g.calls.via[0][1] === null, 'search: 非 image/video 的 kind -> null');

  g = mkSearch({ query: '?q=%20%20%20&what=dir', searchScan: { files: 9, dirs: 3, done: true, running: false, savedAt: 0, hitLimit: false } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.q === '' && j.what === 'dir' && Array.isArray(j.entries) && j.entries.length === 0 && j.total === 0 && j.truncated === false && j.engine === 'none' && j.indexed === 9 && j.indexReady === true && j.elapsedMs === 0 && g.calls.evConf === 0 && g.calls.via.length === 0 && g.calls.idx.length === 0, 'search: q 全空白 -> 早退 200 {q:"", what, entries:[], total:0, truncated:false, engine:"none", indexed, indexReady: done&&!running, elapsedMs:0}, 不查引擎不查 evConfigured');
  g = mkSearch({ query: '?q=%20', searchScan: { files: 0, dirs: 0, done: true, running: true, savedAt: 0, hitLimit: false } });
  j = (await g.run(), g.out());
  ok(j.indexReady === false && j.indexed === 0, 'search: 空串早退 indexReady 受 running 影响 -> false');

  g = mkSearch({ query: '?q=x', evReady: false, evInfo: { error: 'not installed' }, evConfigured: true });
  j = (await g.run(), g.out());
  ok(g.calls.via.length === 0 && g.calls.idx.length === 1 && g.calls.idx[0].join('|') === 'x|||77|file|alice' && j.engine === 'index' && j.evErr === 'not installed' && j.fellBack === true && j.noFallback === false && j.entries.length === 1 && j.entries[0].name === 'a' && j.entries[0].what === 'file' && j.total === 1 && j.dropped === 1 && g.calls.deleted.join(',') === 'bad' && j.truncated === false, 'search: evReady 假且 evInfo.error -> evErr=String(error), 走内置索引 fallback (fellBack=true), 失效条目 dropped++ 并从当前 searchIdx 删除');
  ok(g.calls.from.length === 2 && g.calls.from[0].join('|') === 'a|file|alice' && g.calls.from[1][0] === 'bad' && g.calls.setFail.join(',') === '3' && g.calls.setLast[0].engine === 'index' && g.calls.setLast[0].err === 'not installed' && g.calls.setLast[0].fellBack === true && g.calls.setLast[0].fails === 3 && g.live.evFailStreak === 3, 'search: index 回退 -> 连续失败 2+1=3, searchLast 记录 index/回退/err/fails');
  g = mkSearch({ query: '?q=x', evReady: false, evInfo: null, evConfigured: true });
  j = (await g.run(), g.out());
  ok(j.evErr === 'Everything 助手还没就绪' && j.fellBack === true && j.engine === 'index', 'search: evReady 假且 evInfo 空 -> evErr 未就绪文案, 配置了 Everything 仍 fallback');
  g = mkSearch({ query: '?q=x', evReady: false, evInfo: { error: 'boom' }, evConfigured: false });
  j = (await g.run(), g.out());
  ok(j.evErr === '' && j.fellBack === false && j.engine === 'index' && g.calls.setFail.join(',') === '3', 'search: 未配置 Everything + auto -> evErr 被清空, 不标 fellBack, 但仍走 index 且失败计数 +1');
  g = mkSearch({ query: '?q=x', evReady: false, evConfigured: false, mode: 'everything', evInfo: { error: 'down' } });
  j = (await g.run(), g.out());
  ok(j.evErr === 'down' && j.engine === 'none' && j.noFallback === true && j.fellBack === false && j.entries.length === 0 && g.calls.idx.length === 0 && g.calls.via.length === 0 && g.calls.setFail.join(',') === '3', 'search: mode=everything 且 evReady 假 -> evErr 保留, engine none 无兜底, 不调 searchIndexed, 失败计数 +1');

  g = mkSearch({ query: '?q=x', evDownUntil: Date.now() + 5000, fresh: false, ready: false });
  j = (await g.run(), g.out());
  ok(g.calls.via.length === 0 && /^Everything 暂时不可用\(冷却中,还剩 \d+ 秒\)$/.test(j.evErr) && j.engine === 'index' && j.fellBack === true && j.stale === true && j.ready === false, 'search: evReady 真但冷却中 -> evErr 冷却剩余秒数, 不调 Everything, fallback index; stale/ready 透传');

  g = mkSearch({ query: '?q=x', viaResult: null });
  j = (await g.run(), g.out());
  ok(g.calls.via.length === 1 && g.calls.idx.length === 1 && j.evErr === 'Everything 查询失败或超时' && j.engine === 'index' && j.fellBack === true && j.entries[0].name === 'a' && g.calls.setLast[0].err === 'Everything 查询失败或超时' && g.calls.setLast[0].fails === 3, 'search: Everything 返回空 -> evErr 查询失败或超时, fallback 内置索引并记失败');
  g = mkSearch({ query: '?q=x', viaResult: null, evConfigured: false });
  j = (await g.run(), g.out());
  ok(j.evErr === '' && j.fellBack === false && j.engine === 'index' && g.calls.setLast[0].fails === 3, 'search: Everything 未配置且返回空 -> evErr 清空, fellBack false, 仍记 index 失败 +1');

  g = mkSearch({ query: '?q=x&scope=dir&dir=movies', mode: 'everything', can: true });
  j = (await g.run(), g.out());
  ok(g.calls.canAccess[0] === 'movies' && g.calls.via.length === 0 && g.calls.idx.length === 0 && j.evErr === 'Everything 不支持只搜某一个目录(它按配置的根整体搜)' && j.engine === 'none' && j.mode === 'everything' && j.noFallback === true && j.truncated === false && j.entries.length === 0 && g.calls.setFail.join(',') === '0', 'search: mode=everything 且 scope=dir -> 不支持目录范围文案, 无兜底 engine none, 失败计数归零 (evWanted false)');

  const longQ = 'q'.repeat(100);
  g = mkSearch({ query: '?q=' + longQ + '&limit=3', viaResult: { entries: [{ name: 'v1' }, { name: 'v2' }], ms: 12, scanned: 3 } });
  j = (await g.run(), g.out());
  ok(j.q === longQ && j.entries.length === 2 && j.total === 2 && j.truncated === true && j.engine === 'everything' && j.engineMs === 12 && g.calls.setLast[0].q.length === 60 && g.calls.setLast[0].q === 'q'.repeat(60) && g.calls.setLast[0].ms === 12 && g.calls.setLast[0].fails === 0 && g.calls.setFail.join(',') === '0', 'search: Everything scanned>=limit -> truncated true; 响应保留完整 q, searchLast.q 截 60 字符');

  g = mkSearch({ query: '?q=x&limit=2&kind=image', mode: 'index' });
  j = (await g.run(), g.out());
  ok(g.calls.via.length === 0 && g.calls.idx[0].join('|') === 'x||image|2|file|alice' && j.engine === 'index' && j.truncated === true && j.total === 1 && j.dropped === 1 && j.evErr === '' && g.calls.setFail.join(',') === '0' && g.calls.setLast[0].fails === 0, 'search: mode=index 直接内置索引 (hits 2 >= limit 2 -> truncated true), evWanted false -> 失败计数归零');
  g = mkSearch({ query: '?q=x&limit=2', mode: 'index', indexed: [{ rel: 'only' }] });
  j = (await g.run(), g.out());
  ok(j.total === 1 && j.truncated === false && j.dropped === 0 && g.calls.deleted.length === 0, 'search: index hits 少于 limit -> truncated false, 无失效条目 dropped 0');
  g = mkSearch({ query: '?q=x&scope=dir&dir=movies&limit=5', mode: 'auto', can: true });
  j = (await g.run(), g.out());
  ok(g.calls.canAccess.join('|') === 'movies|alice' && g.calls.via.length === 0 && g.calls.idx[0].join('|') === 'x|movies||5|file|alice' && j.engine === 'index' && j.fellBack === false && j.mode === 'auto' && g.calls.setFail.join(',') === '0', 'search: scope=dir 被允许 -> searchIndexed 第二参为 relDir, 不调 Everything, fellBack 仅 evWanted&&configured (false), 失败归零');

  g = mkSearch({ query: '?q=x', viaResult: null, viaMutate: (live) => { live.searchScan = { files: 77, dirs: 8, done: false, running: true, savedAt: 0, hitLimit: true }; live.evFailStreak = 5; } });
  j = (await g.run(), g.out());
  ok(j.indexed === 77 && j.dirs === 8 && j.indexReady === false && j.scanning === true && j.indexAgeMs === 0 && j.hitLimit === true && g.calls.setFail.join(',') === '6' && g.calls.setLast[0].fails === 6 && g.live.evFailStreak === 6, 'search: 等待 Everything 期间运行时被改写 -> 响应读取最新 searchScan, 失败计数基于最新 evFailStreak 5+1=6');
  const saved = Date.now() - 500;
  g = mkSearch({ query: '?q=x', mode: 'index', searchScan: { files: 1, dirs: 1, done: true, running: false, savedAt: saved, hitLimit: false } });
  j = (await g.run(), g.out());
  ok(j.indexAgeMs >= 450 && j.indexAgeMs < 5000, 'search: indexAgeMs = Date.now() - searchScan.savedAt (savedAt 非 0)');

  /* Q-10 C-32 低风险加固: 索引命中转换改异步且有界并发, 结果顺序与 dropped/删除语义不变. */
  let inflight = 0, peak = 0;
  const slowHits = [];
  for (let i = 0; i < 48; i++) slowHits.push({ rel: i === 5 ? 'bad' : ('r' + i) });
  g = mkSearch({
    query: '?q=x&limit=48', mode: 'index', indexed: slowHits,
    entryHook: async () => {
      inflight++;
      if (inflight > peak) peak = inflight;
      await new Promise((r) => setTimeout(r, 8));
      inflight--;
    },
  });
  j = (await g.run(), g.out());
  const wantNames = slowHits.filter((h) => h.rel !== 'bad').map((h) => h.rel);
  ok(peak > 1 && peak <= 16 && inflight === 0, 'search: 异步条目转换并发有界 (实测峰值 ' + peak + ' 在 2..16)');
  ok(j.entries.length === 47 && j.entries.every((e, i) => e.name === wantNames[i]) && j.total === 47, 'search: 异步并发转换后 entries 顺序与 hits 原顺序一致');
  ok(j.dropped === 1 && g.calls.deleted.join(',') === 'bad' && g.calls.from.length === 48, 'search: 异步转换下失效条目 dropped=1 且仍被删除, 全部 hits 都经权限转换');
  g = mkSearch({ query: '?q=x&limit=5', mode: 'index', indexed: slowHits.slice(0, 5) });
  j = (await g.run(), g.out());
  ok(j.entries.length === 5 && j.truncated === true && j.dropped === 0, 'search: 同步返回条目的注入桩仍兼容 await, truncated 判定不变');

  const swappedDeletes = [];
  g = mkSearch({
    query: '?q=x', mode: 'index', indexed: [{ rel: 'bad' }],
    entryHook: async () => { g.live.searchIdx = { delete: (k) => { swappedDeletes.push(k); } }; },
  });
  j = (await g.run(), g.out());
  ok(j.dropped === 1 && g.calls.deleted.length === 0 && swappedDeletes.length === 0, 'search: 条目转换期间索引被替换 -> 只计 dropped, 不误删新索引中的条目');
  const swapInDeletes = [], swapOldDeletes = [];
  g = mkSearch({
    query: '?q=x', mode: 'index', indexed: [{ rel: 'bad' }],
    searchIdx: { delete: (k) => { swapOldDeletes.push(k); } },
    idxMutate: (live) => { live.searchIdx = { delete: (k) => { swapInDeletes.push(k); } }; },
  });
  j = (await g.run(), g.out());
  ok(j.dropped === 1 && swapOldDeletes.length === 0 && swapInDeletes.length === 0 && g.calls.deleted.length === 0, 'search (D-09): searchIndexed 返回前索引被替换 -> 快照在命中前捕获, 失败命中既不在旧表也不在新表误删');
}

/* ---------- 4c. /api/play/status and /api/play/start routes ---------- */
{
  ok(playStatusRoute.path === '/api/play/status' && playStatusRoute.methods.join(',') === 'GET,HEAD' && playStatusRoute.auth === 'content' && playStatusRoute.perm === null &&
    playStatusRoute.onMethodMismatch === undefined, 'play/status: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 由全局方法闸 405)');
  ok(playStartRoute.path === '/api/play/start' && playStartRoute.methods.join(',') === 'POST' && playStartRoute.auth === 'content' && playStartRoute.perm === null &&
    playStartRoute.onMethodMismatch === undefined, 'play/start: POST, auth content, 未声明 onMethodMismatch (非 POST 由既有专用闸 Allow: POST 405)');
  const pt = createRouteTable([playStatusRoute, playStartRoute]);
  ok(pt.resolve('/api/play/status', 'GET') === playStatusRoute && pt.resolve('/api/play/status', 'HEAD') === playStatusRoute && pt.resolve('/api/play/status', 'POST') === null && pt.resolve('/api/play/status', 'DELETE') === null, 'play/status: 表中 GET/HEAD 命中, POST/DELETE 不命中');
  ok(pt.resolve('/api/play/start', 'POST') === playStartRoute && pt.resolve('/api/play/start', 'GET') === null && pt.resolve('/api/play/start', 'HEAD') === null && pt.resolve('/api/play/start', 'DELETE') === null, 'play/start: 表中仅 POST 命中, GET/HEAD/DELETE 不命中');

  const ABSV = 'C:\\media\\v.mkv';
  function mkPlay(start, opt) {
    const o = opt || {};
    const calls = { err: [], json: [], resolve: null, probeAudio: 0, clamp: null, raw: null, reason: null, status: [], admit: null, log: [], cacheDir: 0, audits: [] };
    const req = o.req || {};
    const audios = o.audios || [{ codec: 'aac' }, { codec: 'ac3' }];
    const st = o.st || { isFile: () => true, size: 1000 };
    const abs = o.abs === undefined ? ABSV : o.abs;
    const audioIdx = o.audioIdx === undefined ? 0 : o.audioIdx;
    const ctx = {
      req, res: {}, u: new URL('http://x' + (start ? '/api/play/start' : '/api/play/status') + (o.query || '')), user: o.user === undefined ? null : o.user,
      resolvePath: (rel, usr) => { calls.resolve = [rel, usr]; return abs; },
      fsp: { stat: async () => { calls.stat = true; if (o.statErr) throw new Error('gone'); return st; } },
      kindOf: () => (o.kind === undefined ? 'video' : o.kind),
      probeAudioInfo: async (a, s) => { calls.probeAudio++; calls.probeArgs = [a, s]; return audios; },
      clampAudioIdx: (audio, auds) => { calls.clamp = [audio, auds]; return audioIdx; },
      rawPlayable: (a, s, idx) => { calls.raw = [a, s, idx]; return Boolean(o.raw); },
      playReason: (a, s, auds, idx) => { calls.reason = [a, s, auds, idx]; return o.reason || { videoBad: false, plan: 'remux', lossy: false, lossKind: '' }; },
      playStatus: (a, s, idx, opts) => {
        calls.status.push([a, s, idx, opts]);
        if (o.statusSeq) return o.statusSeq[calls.status.length - 1] || { ready: false, converting: false };
        return o.statusOnce || { ready: false, converting: false };
      },
      admitPlay: async (root, need, plan) => { calls.admit = [root, need, plan]; return o.adm || { ok: true }; },
      path,
      cacheDir: () => { calls.cacheDir++; return 'C:\\cache'; },
      PLAY_CACHE_SUB: 'play',
      fmtBytes: (n) => 'FMT(' + n + ')',
      log: (...a) => { calls.log.push(a); },
      adminAudit: (r) => { calls.audits.push(r); },
      clientIp: () => '10.0.0.7',
      sendError: (r, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, obj]); return 'json'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, req, run: () => (start ? playStartRoute.handler(ctx) : playStatusRoute.handler(ctx)) };
  }

  let g = mkPlay(false, { abs: null, query: '?rel=secret.mkv' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这个文件不在列表里,或路径越界' && g.calls.resolve[0] === 'secret.mkv' && g.calls.resolve[1] === null && g.calls.probeAudio === 0, 'play/status: resolvePath 失败 -> 404 原文案, 不探音轨');
  g = mkPlay(false, { statErr: true });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '文件不存在' && g.calls.probeAudio === 0, 'play/status: stat 失败 -> 404 文件不存在');
  g = mkPlay(false, { st: { isFile: () => false, size: 1 } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这不是文件' && g.calls.probeAudio === 0, 'play/status: 非文件 -> 400 这不是文件');
  g = mkPlay(false, { kind: 'audio' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这不是视频' && g.calls.probeAudio === 0, 'play/status: kindOf 非 video -> 400 这不是视频, 不探音轨');

  g = mkPlay(false, { query: '?rel=v.mkv&audio=1', raw: true, audioIdx: 1 });
  let j = (await g.run(), g.out());
  ok(j.ready === true && j.converting === false && j.native === true && Object.keys(j).length === 3 && g.calls.probeAudio === 1 && g.calls.probeArgs[0] === ABSV && g.calls.clamp[0] === '1' && g.calls.raw.join('|') === ABSV + '|' + '[object Object]' + '|' + '1' && g.calls.reason === null && g.calls.status.length === 0 && g.calls.admit === null, 'play/status: 非 force 且 rawPlayable 真 -> 200 {ready:true, converting:false, native:true}, 不调 playReason/playStatus/admit');
  ok(g.calls.audits.length === 0 && g.req.__auditDetail === undefined, 'play/status: GET 200 不写审计不置 __auditDetail');
  g = mkPlay(false, { query: '?force=1', raw: true });
  await g.run();
  ok(g.calls.reason !== null && g.calls.status.length === 2 && g.calls.admit !== null, 'play/status: force=1 即使 rawPlayable 真也跳过 native 直出, 进入 reason/playStatus/admit 流程');
  ok(g.calls.status[0][3].start === false && g.calls.status[0][3].force === true && g.calls.admit[0] === path.join('C:\\cache', 'play') && g.calls.admit[1] === 1000, 'play/status: start:false 预读且 admitPlay 收 (cachedir/play, st.size)');
  const CID_TEST = '0123456789abcdef0123456789abcdef';
  g = mkPlay(false, { query: '?rel=v.mkv&cid=' + CID_TEST, raw: false, statusSeq: [{ ready: true }, { ready: true }], user: 'alice' });
  await g.run();
  ok(g.calls.status[0][3].owner === JSON.stringify([CID_TEST, 'alice']), 'play/status: 归属键按 cid + 当前登录用户传入 playStatus', JSON.stringify(g.calls.status[0][3]));
  g = mkPlay(false, { query: '?rel=v.mkv', raw: false, statusSeq: [{ ready: true }, { ready: true }] });
  await g.run();
  ok(g.calls.status[0][3].owner === '', 'play/status: 无 cid 时 owner 为空串 (不产生完成提示)', JSON.stringify(g.calls.status[0][3]));

  const REASON = { videoBad: true, plan: 'transcode', lossy: true, lossKind: 'both', audioIdx: 9, audio: 'ac3' };
  const FINAL = { ready: true, converting: false, stage: 'done' };
  g = mkPlay(false, { query: '?rel=v.mkv&audio=0&retry=1', reason: REASON, statusSeq: [{ ready: true }, FINAL] });
  j = (await g.run(), g.out());
  ok(g.calls.status.length === 2 && g.calls.status[0][3].start === false && g.calls.status[0][3].retry === false && g.calls.status[1][3].start === false && g.calls.status[1][3].retry === false && g.calls.admit === null, 'play/status: 已有结论(ready) 跳过 admit; GET/status 忽略 retry=1 (两次 playStatus retry 均 false, start:false)');
  ok(j.rel === 'v.mkv' && j.audioIdx === 9 && j.audio === 'ac3' && j.plan === 'transcode' && j.videoBad === true && j.ready === true && j.stage === 'done' && j.audios.length === 2 && g.calls.out === undefined, 'play/status: 200 合并顺序 rel/audioIdx/audios -> ...reason -> ...finalStatus (reason 可覆盖 audioIdx, final 覆盖 ready)');

  g = mkPlay(true, { query: '?rel=v.mkv&retry=1&force=1', raw: false, reason: { videoBad: false, plan: 'remux' }, statusSeq: [{ ready: false, converting: false }, { ready: false, converting: true, stage: 'x' }] });
  j = (await g.run(), g.out());
  ok(g.calls.status.length === 2 && g.calls.status[0][3].start === false && g.calls.status[0][3].retry === false && g.calls.status[0][3].force === true && g.calls.status[0][3].kind === 'transcode' && g.calls.status[1][3].start === true && g.calls.status[1][3].retry === true && g.calls.status[1][3].force === true && g.calls.status[1][3].kind === 'transcode' && g.calls.admit !== null && j.converting === true && j.stage === 'x', 'play/start: retry=1 仅对 start 生效; 先用 start:false retry:false 预读再 admit (M-18 不在预读阶段删旧记录), 最后 playStatus start:true retry:true force:true; force 时 kind=transcode 随请求传入');
  const sa = g.calls.audits[0];
  ok(g.calls.audits.length === 1 && sa && sa.action === 'play/start' && sa.target === 'v.mkv' && sa.user === null && sa.via === 'content' && sa.ok === true && sa.status === 200 && sa.ip === '10.0.0.7' && sa.reason === 'transcode' && g.req.__auditDetail === true, 'play/start: 正常 200 出口写一条显式 play/start 审计 (target=rel, ok:true, reason=kind) 并置 __auditDetail', JSON.stringify(sa));
  g = mkPlay(true, { query: '?rel=v.mkv', raw: true, user: 'alice' });
  j = (await g.run(), g.out());
  ok(j.native === true && g.calls.audits.length === 1 && g.calls.audits[0].action === 'play/start' && g.calls.audits[0].target === 'v.mkv' && g.calls.audits[0].user === 'alice' && g.calls.audits[0].via === 'content' && g.calls.audits[0].ok === true && g.calls.audits[0].status === 200 && g.calls.audits[0].reason === 'native' && g.calls.audits[0].ip === '10.0.0.7' && g.req.__auditDetail === true, 'play/start: native 200 出口写一条显式 play/start 审计 (target=rel, user, ok:true, reason=native) 并置 __auditDetail', JSON.stringify(g.calls.audits[0]));
  g = mkPlay(true, { query: '?rel=dir%2Fv.mkv', user: 'alice', adm: { ok: false, reason: 'cap', capLimit: 1000000, freeBytes: 5000, margin: 77, needBytes: 2000000, total: 444 } });
  j = (await g.run(), g.out());
  ok(j.refused === true && g.calls.audits.length === 1 && g.calls.audits[0].action === 'play/start' && g.calls.audits[0].target === 'dir/v.mkv' && g.calls.audits[0].user === 'alice' && g.calls.audits[0].via === 'content' && g.calls.audits[0].ok === false && g.calls.audits[0].status === 200 && g.calls.audits[0].reason === 'refused:cap' && g.req.__auditDetail === true, 'play/start: 准入拒绝 200 出口写一条 play/start 审计 (ok:false, reason=refused:<reason>) 并置 __auditDetail', JSON.stringify(g.calls.audits[0]));
  /* T-20261230-25 (M-18): retry=1 遇到 cancelled/error 旧记录时先过准入; 准入拒绝时旧记录不删除 (只读预读 retry:false 且不再调最终 start) */
  g = mkPlay(true, { query: '?rel=v.mkv&retry=1', raw: false, reason: { videoBad: false, plan: 'remux' }, statusSeq: [{ ready: false, converting: false, cancelled: true, cancelledFrom: 'page', error: '\u4f60\u5728\u7f51\u9875\u53d6\u6d88\u4e86\u8fd9\u6b21\u7684\u8f6c\u5c01\u88c5' }], adm: { ok: false, reason: 'cap', capLimit: 1000000, freeBytes: 5000, margin: 77, needBytes: 2000000, total: 444 } });
  j = (await g.run(), g.out());
  ok(g.calls.status.length === 1 && g.calls.status[0][3].retry === false && g.calls.admit !== null && j.refused === true && j.refuseReason === 'cap', 'M-18 play/start retry=1 + cancelled 旧记录: 预读 retry:false, 先过 admit, 拒绝时不再调最终 playStatus (旧记录保留)', JSON.stringify({ n: g.calls.status.length, admit: g.calls.admit !== null, refused: j.refused }));
  g = mkPlay(true, { query: '?rel=v.mkv&retry=1', raw: false, reason: { videoBad: false, plan: 'remux' }, statusSeq: [{ ready: false, converting: false, cancelled: true, cancelledFrom: 'page', error: 'x' }, { ready: false, converting: true, stage: 'copy' }] });
  j = (await g.run(), g.out());
  ok(g.calls.status.length === 2 && g.calls.status[0][3].retry === false && g.calls.status[0][3].start === false && g.calls.admit !== null && g.calls.status[1][3].retry === true && g.calls.status[1][3].start === true && j.converting === true, 'M-18 play/start retry=1 + cancelled 旧记录: 准入通过后在最终 start 调用才带 retry:true 删除旧记录并重开', JSON.stringify(g.calls.status.map((x) => x[3])));
  g = mkPlay(true, { abs: null, query: '?rel=missing.mkv', user: 'alice' });
  ok(await g.run() === 'err' && g.calls.audits.length === 0 && g.req.__auditDetail === undefined, 'play/start: 404 出口不新增审计');
  g = mkPlay(true, { query: '?rel=v.mkv&retry=1', raw: false, reason: { videoBad: true, plan: 'transcode' }, statusSeq: [{ ready: false, converting: false }, { ready: false, converting: true, stage: 'encode' }] });
  j = (await g.run(), g.out());
  ok(g.calls.status.length === 2 && g.calls.status[1][3].start === true && g.calls.status[1][3].kind === 'transcode' && j.converting === true, 'play/start: videoBad 真时创建任务传入 kind=transcode');
  g = mkPlay(true, { query: '?rel=v.mkv&retry=1', raw: false, reason: { videoBad: false, plan: 'remux' }, statusSeq: [{ ready: false, converting: false }, { ready: false, converting: true, stage: 'copy' }] });
  j = (await g.run(), g.out());
  ok(g.calls.status.length === 2 && g.calls.status[1][3].start === true && g.calls.status[1][3].kind === 'remux' && j.converting === true, 'play/start: 计划转封装时创建任务传入 kind=remux');
  g = mkPlay(true, { query: '?retry=0', statusSeq: [{ ready: true }, { ready: true }] });
  await g.run();
  ok(g.calls.status[0][3].retry === false && g.calls.status[1][3].retry === false && g.calls.status[1][3].start === true && g.calls.admit === null, 'play/start: retry 非 1 不置 retry; settled 时跳过 admit 仍以 start:true 回最终状态');
  ok(g.calls.audits.length === 1 && g.calls.audits[0].action === 'play/start' && g.calls.audits[0].ok === true && g.calls.audits[0].reason === 'remux' && g.calls.audits[0].target === '', 'play/start: settled 正常 200 出口也写一条 play/start 审计 (reason=remux)', JSON.stringify(g.calls.audits[0]));

  for (const stKey of ['ready', 'converting', 'cancelled', 'error']) {
    const settled = { ready: false, converting: false, cancelled: false, error: '' };
    settled[stKey] = stKey === 'cancelled' || stKey === 'error' ? 'yes' : true;
    g = mkPlay(false, { statusSeq: [settled, { ready: true }] });
    await g.run();
    ok(g.calls.admit === null && g.calls.status.length === 2 && g.calls.cacheDir === 0, 'play/status: 预读 settled (' + stKey + ' 真) -> 跳过 admitPlay 不读缓存目录, 仍回最终状态');
  }

  g = mkPlay(false, { query: '?rel=dir%2Fv.mkv', adm: { ok: false, reason: 'cap', capLimit: 1000000, freeBytes: 5000, margin: 77, needBytes: 2000000, total: 444 } });
  j = (await g.run(), g.out());
  ok(g.calls.log.length === 1 && g.calls.log[0].length === 1 && g.calls.log[0][0] === '拒绝转封装:v.mkv 需要 FMT(2000000), 上限 FMT(1000000), 另需边距 FMT(77) (cap)', 'play/status: cap 拒绝日志含 basename/need/capLimit/margin/reason (单条字符串)');
  ok(j.rel === 'dir/v.mkv' && j.audioIdx === 0 && j.audios.length === 2 && j.kind === 'remux' && j.videoBad === false && j.plan === 'remux' && j.ready === false && j.converting === false && j.refused === true && j.refuseReason === 'cap' && j.needBytes === 2000000 && j.capLimit === 1000000 && j.freeBytes === 5000 && j.margin === 77 && j.playBytes === 444 && g.calls.status.length === 1, 'play/status: cap 拒绝 -> 200 {..., kind:remux, ...reason, ready:false, converting:false, refused:true, refuseReason, needBytes, capLimit, freeBytes, margin, playBytes}; 不再二次 playStatus');
  g = mkPlay(false, { reason: { videoBad: true, plan: 'transcode' }, adm: { ok: false, reason: 'cap', capLimit: 500, freeBytes: 0, margin: 1, needBytes: 900, total: 1 } });
  j = (await g.run(), g.out());
  ok(j.kind === 'transcode' && j.refused === true && g.calls.status.length === 1, 'play/status: reason.videoBad 真 -> 拒绝卡 kind transcode');
  g = mkPlay(false, { query: '?force=1', raw: true, reason: { videoBad: false, plan: 'remux', lossy: false, lossKind: '' }, adm: { ok: false, reason: 'cap', capLimit: 500, freeBytes: 0, margin: 1, needBytes: 900, total: 1 } });
  j = (await g.run(), g.out());
  ok(g.calls.raw === null && g.calls.status.length === 1 && g.calls.log[0][0] === '拒绝转封装:v.mkv 需要 FMT(900), 上限 FMT(500), 另需边距 FMT(1) (cap)' && j.kind === 'transcode' && j.plan === 'video' && j.lossy === true && j.lossKind === 'video' && j.forced === true && j.needBytes === 900 && j.playBytes === 1, 'play/status: force=1 短路 rawPlayable 且拒绝 -> reason 强制 plan video/lossy/lossKind video/forced, 拒绝卡 kind=transcode 且仍带原视频信息与准入数字');
  g = mkPlay(false, { reason: { videoBad: false, plan: 'remux' }, adm: { ok: false, reason: 'disk', capLimit: null, freeBytes: 5000, margin: 10, needBytes: 7000, total: 88 } });
  j = (await g.run(), g.out());
  ok(g.calls.log[0][0] === '拒绝转封装:v.mkv 需要 FMT(7000), 磁盘可用 FMT(5000), 另需边距 FMT(10) (disk)' && j.kind === 'remux' && j.refused === true && j.refuseReason === 'disk' && j.capLimit === null && j.freeBytes === 5000 && j.margin === 10 && j.playBytes === 88 && j.videoBad === false, 'play/status: disk 拒绝日志用 磁盘可用 <freeBytes>, 响应保留 capLimit:null/freeBytes/margin/playBytes');
  g = mkPlay(false, { reason: { videoBad: false, plan: 'remux' }, adm: { ok: false, reason: 'cap', capLimit: null, freeBytes: 100, margin: 1, needBytes: 2, total: 3 } });
  j = (await g.run(), g.out());
  ok(g.calls.log[0][0] === '拒绝转封装:v.mkv 需要 FMT(2), 上限 不限, 另需边距 FMT(1) (cap)' && j.capLimit === null && j.needBytes === 2 && j.freeBytes === 100, 'play/status: cap 且 capLimit null -> 日志写 上限 不限, 响应 capLimit null');
  g = mkPlay(false, { statusSeq: [{ ready: false, converting: false }, { ready: true, stage: 'after-trim' }], adm: { ok: false, reason: 'trim' } });
  j = (await g.run(), g.out());
  ok(g.calls.log.length === 0 && g.calls.status.length === 2 && j.refused === undefined && j.stage === 'after-trim' && j.ready === true && g.calls.admit[0] === path.join('C:\\cache', 'play'), 'play/status: adm.ok=false 但 reason=trim -> 视为放行, 不记拒绝日志不走拒绝卡, 进入最终 playStatus');
  g = mkPlay(false, { statusSeq: [{ ready: false }, { ready: false, stage: 'gen' }], adm: { ok: true, total: 10 } });
  j = (await g.run(), g.out());
  ok(g.calls.log.length === 0 && g.calls.status.length === 2 && j.refused === undefined && j.stage === 'gen' && j.ready === false && g.calls.admit[2] === undefined, 'play/status: admit ok -> 无拒绝日志, 最终 playStatus 结果直出');
  ok(playStatusRoute.handler !== playStartRoute.handler && typeof playStatusRoute.handler === 'function' && typeof playStartRoute.handler === 'function', 'play/status 与 play/start 使用同一实现但 startTask 分别绑定 false / true (handler 函数不同引用)');
}

/* ---------- 4d. /api/admin/config route ---------- */
{
  ok(adminConfigRoute.path === '/api/admin/config' && adminConfigRoute.methods.join(',') === 'GET,POST' && adminConfigRoute.auth === 'admin' &&
    adminConfigRoute.perm === null && adminConfigRoute.onMethodMismatch === '405', 'admin/config: GET/POST, auth admin, onMethodMismatch 405 (其他方法进 handler 走原 sendMethodNotAllowed)');
  const at = createRouteTable([adminConfigRoute]);
  ok(at.resolve('/api/admin/config', 'GET') === adminConfigRoute && at.resolve('/api/admin/config', 'POST') === adminConfigRoute && at.resolve('/api/admin/config', 'HEAD') === adminConfigRoute && at.resolve('/api/admin/config', 'DELETE') === adminConfigRoute, 'admin/config: 表中 GET/POST 精确命中, HEAD/DELETE 经 opt-in 落到同一 handler');

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const DEF_CFG = { remoteEnabled: false, sessTtl: false, idleMinutes: 15, maxMinutes: 120, uiUnits: { size: 1 }, remotePerms: { log: true, logRaw: false, other: true }, userPerms: {} };
  function mkAC(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], mna: [], perm: [], read: 0, getCfg: 0, update: 0, norm: [], delta: [], clamp: [], units: [], lookup: [], readUsers: 0, clearSessions: 0, ttlApply: 0, adminAudit: [], strict: [], diff: [], log: [], cfgErr: null, draft: null };
    const state = { saved: clone(o.cfg || DEF_CFG) };
    const req = o.req || { method: o.method || 'POST', headers: {} };
    const res = {};
    const ctx = {
      req, res, method: o.method || 'POST', who: o.who === undefined ? { viaLocal: false, user: 'admin1' } : o.who,
      admPerm: (r, key) => { calls.perm.push(key); return o.perms ? Boolean(o.perms[key]) : false; },
      readJsonBody: async () => { calls.read++; if (o.bodyErr) throw new Error(o.bodyErr); return o.body || {}; },
      getAdminCfg: () => { calls.getCfg++; return clone(state.saved); },
      updateAdminCfg: async (fn) => {
        calls.update++;
        if (o.updateErr) throw o.updateErr;
        const before = clone(state.saved);
        const d = clone(state.saved);
        fn(d);
        calls.draft = clone(d);
        state.saved = d;
        return { before };
      },
      sendCfgSaveError: (r, e) => { calls.cfgErr = e; return 'cfgErr'; },
      readUsersFile: () => { calls.readUsers++; return o.usersFile === undefined ? { list: [{ name: 'Bob', role: 'admin' }, { name: 'vp', role: 'viewer' }] } : o.usersFile; },
      ROLE_ADMIN: 'admin',
      lookupUserPerms: (map, name) => {
        calls.lookup.push([clone(map || {}), name]);
        const k = Object.keys(map || {}).find((x) => x.toLowerCase() === String(name).toLowerCase());
        return k ? map[k] : null;
      },
      normAdminPerms: (src, migrate) => { calls.norm.push([clone(src), migrate]); return clone(src); },
      permListDelta: (base, after) => { calls.delta.push([clone(base), clone(after)]); return o.deltaVal === undefined ? 'DELTA' : o.deltaVal; },
      clampAdminNum: (v, key) => { calls.clamp.push([v, key]); if (typeof v !== 'number') throw Error('bad ' + key); return v; },
      normUiUnits: (src) => { calls.units.push(clone(src)); return Object.assign({}, src); },
      clearAdminSessions: () => { calls.clearSessions++; return o.cleared || []; },
      applyAdminTtl: () => { calls.ttlApply++; return { updated: 3, dropped: 1 }; },
      adminAudit: (e) => { calls.adminAudit.push(clone(e)); },
      adminAuditStrict: (e) => { calls.strict.push(clone(e)); return o.strictOk === undefined ? true : o.strictOk; },
      auditHealth: { lastError: o.auditErr === undefined ? '' : o.auditErr },
      adminCfgDiff: (...a) => { calls.diff.push(a); return 'DIFF'; },
      clientIp: () => '10.0.0.9',
      log: (...a) => { calls.log.push(a); },
      sendMethodNotAllowed: (r, allow) => { calls.mna.push(allow); return 'mna'; },
      sendError: (r, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, clone(obj)]); return 'json'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, run: () => adminConfigRoute.handler(ctx) };
  }

  let g = mkAC({ method: 'GET', cfg: Object.assign({}, DEF_CFG, { remoteEnabled: true, idleMinutes: 33 }) });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.remoteEnabled === true && j.idleMinutes === 33 && g.calls.getCfg === 1 && g.calls.read === 0 && g.calls.update === 0 && g.calls.perm.length === 0 && g.calls.mna.length === 0, 'admin/config: GET -> 200 getAdminCfg() 快照, 不读 body 不查 admPerm 不更新');
  for (const m of ['HEAD', 'DELETE', 'PUT', 'PATCH']) {
    g = mkAC({ method: m });
    const r = await g.run();
    ok(r === 'mna' && g.calls.mna.length === 1 && g.calls.mna[0].join(',') === 'GET,HEAD,POST' && g.calls.read === 0 && g.calls.update === 0 && g.calls.getCfg === 0, 'admin/config: ' + m + ' -> sendMethodNotAllowed([GET,HEAD,POST]), 不读 body 不更新');
  }
  g = mkAC({ bodyErr: 'bad json' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'bad json' && g.calls.update === 0 && g.calls.perm.length === 0, 'admin/config: readJsonBody 失败 -> 400 e.message, 不查权限不更新');

  g = mkAC({ body: { perms: { other: false } }, perms: {} });
  ok(await g.run() === 'err' && g.calls.perm.join(',') === 'perms' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[远程管理员权限]操作权限, 请联系管理员开放' && g.calls.update === 0, 'admin/config: 远程改 perms 无 perms 权限 -> 403 原文案');
  g = mkAC({ body: { permTarget: 'Bob', permReset: true }, perms: {} });
  ok(await g.run() === 'err' && g.calls.perm.join(',') === 'perms' && g.calls.err[0][1] === '当前账号没有[远程管理员权限]操作权限, 请联系管理员开放' && g.calls.update === 0, 'admin/config: permReset+permTarget 归入 hasPerms 同受 perms 闸');
  g = mkAC({ body: { remoteEnabled: true }, perms: {} });
  ok(await g.run() === 'err' && g.calls.perm.join(',') === 'chanCtl' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '开启或关闭远程管理需要[远程管理]操作权限, 请联系管理员开放' && g.calls.update === 0, 'admin/config: 远程改 remoteEnabled 无 chanCtl -> 403 原文案');
  for (const body of [{ sessTtl: true }, { idleMinutes: 5 }, { maxMinutes: 30 }]) {
    g = mkAC({ body, perms: {} });
    ok(await g.run() === 'err' && g.calls.perm.join(',') === 'sessTtlCtl' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[会话时限]操作权限, 请联系管理员开放' && g.calls.update === 0, 'admin/config: 远程改 ' + Object.keys(body)[0] + ' 无 sessTtlCtl -> 403 原文案');
  }
  g = mkAC({ body: { remoteEnabled: true, uiUnits: { size: 2 } }, who: { viaLocal: true, user: null }, cfg: DEF_CFG });
  j = (await g.run(), g.out());
  ok(g.calls.perm.length === 0 && g.calls.update === 1 && j.remoteEnabled === true && j.uiUnits.size === 2 && g.calls.units.length === 1, 'admin/config: 本机 who.viaLocal 跳过全部权限闸, remoteEnabled/uiUnits 正常写入 (cur.uiUnits 已有值, normUiUnits 外层一次)');

  g = mkAC({ perms: { perms: true }, cfg: Object.assign({}, DEF_CFG, { remotePerms: { log: true, logRaw: true, other: false } }), body: { perms: { log: false, other: true }, permNote: 'open it' }, deltaVal: 'PD' });
  j = (await g.run(), g.out());
  ok(g.calls.norm.length === 1 && g.calls.norm[0][1] === false && g.calls.norm[0][0].other === true && g.calls.norm[0][0].log === false && g.calls.norm[0][0].logRaw === true, 'admin/config: 全局 perms 经 normAdminPerms(合并 cur.remotePerms+body.perms, false)');
  ok(j.remotePerms.log === false && j.remotePerms.logRaw === false && j.remotePerms.other === true && g.calls.delta.length === 1 && g.calls.delta[0][0].log === true && g.calls.delta[0][1].logRaw === false && g.calls.delta[0][1].log === false, 'admin/config: 全局联动 asked.log===false -> logRaw 强制 false, permDelta 基于联动后的清单');
  ok(j.permLog && typeof j.permLog.at === 'number' && j.permLog.note === 'open it' && j.permLog.by === 'admin1@10.0.0.9' && j.permLog.target === '' && g.calls.diff.length === 1 && g.calls.diff[0][2] === '' && g.calls.diff[0][3] === 'PD' && g.calls.diff[0][4] === false && g.calls.strict[0].action === 'admin.config' && g.calls.strict[0].via === 'remote' && g.calls.strict[0].user === 'admin1' && g.calls.strict[0].ip === '10.0.0.9' && g.calls.strict[0].target === 'DIFF' && g.calls.strict[0].ok === true, 'admin/config: permLog (at/note/by user@ip/target) 与 adminCfgDiff 摘要进入严格审计, 200 回 saved');
  ok(g.calls.json[0][0] === 200 && g.calls.log.length === 0 && g.calls.getCfg === 2, 'admin/config: 未改 remoteEnabled -> 不写开关日志, getAdminCfg 先读 before 再读 saved 共两次');

  g = mkAC({ perms: { perms: true }, cfg: Object.assign({}, DEF_CFG, { remotePerms: { log: false, logRaw: false, other: true } }), body: { perms: { logRaw: true } } });
  j = (await g.run(), g.out());
  ok(j.remotePerms.logRaw === true && j.remotePerms.log === true && g.calls.delta.length === 1 && g.calls.delta[0][1].log === true, 'admin/config: 全局 logRaw 开而 log 关 -> 自动补 log=true 后再算 delta');
  g = mkAC({ perms: { perms: true }, cfg: Object.assign({}, DEF_CFG, { remotePerms: { log: false, logRaw: false, other: true } }), body: { perms: { logRaw: true } }, who: { viaLocal: true, user: null } });
  j = (await g.run(), g.out());
  ok(j.remotePerms.log === true && j.permLog && j.permLog.by === '' && j.permLog.note === '', 'admin/config: 本机改 perms -> permLog.by 为空串, 缺 permNote 时 note 为空串');
  g = mkAC({ perms: { perms: true }, body: { perms: {}, permNote: 'n'.repeat(80) }, who: { viaLocal: false, user: 'admin1' } });
  j = (await g.run(), g.out());
  ok(j.permLog.note.length === 60 && j.permLog.note === 'n'.repeat(60), 'admin/config: permNote 截断到 60 字符');

  g = mkAC({ who: { viaLocal: true, user: null }, cfg: Object.assign({}, DEF_CFG, { remoteEnabled: true }), body: { remoteEnabled: false }, cleared: [{ ip: '1.2.3.4', user: 'bob' }, { ip: '5.6.7.8', user: 'eve' }] });
  j = (await g.run(), g.out());
  ok(j.remoteEnabled === false && g.calls.clearSessions === 1 && g.calls.adminAudit.length === 2 && g.calls.adminAudit[0].ip === '1.2.3.4' && g.calls.adminAudit[0].user === 'bob' && g.calls.adminAudit[0].via === 'remote' && g.calls.adminAudit[0].action === 'session.drop' && g.calls.adminAudit[0].target === 'remote-disabled' && g.calls.adminAudit[0].ok === true && g.calls.adminAudit[1].user === 'eve' && g.calls.log[0][0] === '已关闭远程管理', 'admin/config: 关闭远程管理写盘成功后清会话逐个 adminAudit session.drop, 记日志 已关闭远程管理');
  ok(g.calls.strict[0].via === 'local' && g.calls.strict[0].user === null && g.calls.json[0][0] === 200, 'admin/config: 本机关闭 -> 严格审计 via local/user null, 200 saved');
  g = mkAC({ who: { viaLocal: true, user: null }, cfg: Object.assign({}, DEF_CFG, { remoteEnabled: false }), body: { remoteEnabled: true }, cleared: [{ ip: 'x', user: 'y' }] });
  j = (await g.run(), g.out());
  ok(j.remoteEnabled === true && g.calls.clearSessions === 0 && g.calls.adminAudit.length === 0 && g.calls.log.length === 1 && g.calls.log[0][0] === '已开启远程管理(局域网管理员可登录)', 'admin/config: 开启远程管理不清会话不写 drop 审计, 日志 已开启远程管理');
  g = mkAC({ who: { viaLocal: true, user: null }, cfg: Object.assign({}, DEF_CFG, { remoteEnabled: true }), body: { remoteEnabled: true } });
  await g.run();
  ok(g.calls.clearSessions === 0 && g.calls.log.length === 0, 'admin/config: remoteEnabled 写入但值未变 -> 无日志无清会话');

  g = mkAC({ who: { viaLocal: true, user: null }, cfg: Object.assign({}, DEF_CFG, { sessTtl: false, idleMinutes: 10, maxMinutes: 60, uiUnits: { size: 1 } }), body: { sessTtl: true, idleMinutes: 7, maxMinutes: 45, uiUnits: { size: 3 } } });
  j = (await g.run(), g.out());
  ok(j.sessTtl === true && j.idleMinutes === 7 && j.maxMinutes === 45 && j.uiUnits.size === 3 && g.calls.clamp.length === 2 && g.calls.clamp[0][0] === 7 && g.calls.clamp[0][1] === 'idleMinutes' && g.calls.clamp[1][0] === 45 && g.calls.clamp[1][1] === 'maxMinutes' && g.calls.units.length === 1, 'admin/config: sessTtl/idleMinutes/maxMinutes/uiUnits 写入, idle/max 经 clampAdminNum, uiUnits 经 normUiUnits 合并 cur 默认 (cur 已有值调一次)');
  ok(g.calls.ttlApply === 1, 'admin/config (A-08): sessTtl/idle/max 有变化 -> 保存成功后调用 applyAdminTtl 一次');
  g = mkAC({ who: { viaLocal: true, user: null }, cfg: Object.assign({}, DEF_CFG, { sessTtl: true, idleMinutes: 10, maxMinutes: 60, uiUnits: { size: 4 } }), body: { sessTtl: true } });
  j = (await g.run(), g.out());
  ok(j.sessTtl === true && j.idleMinutes === 10 && j.maxMinutes === 60 && j.uiUnits.size === 4 && g.calls.clamp.length === 0 && g.calls.units.length === 0 && !('permLog' in j), 'admin/config: 未提供 idle/max/uiUnits -> 保留 cur 值不调 clamp/normUiUnits; 非 hasPerms 不带 permLog 键');
  ok(g.calls.ttlApply === 0, 'admin/config (A-08): 时限字段值都未变 -> 不调用 applyAdminTtl');
  g = mkAC({ who: { viaLocal: true, user: null }, cfg: Object.assign({}, DEF_CFG, { idleMinutes: 10, maxMinutes: 60, uiUnits: { size: 4 } }), body: { idleMinutes: 11 } });
  j = (await g.run(), g.out());
  ok(j.idleMinutes === 11 && g.calls.ttlApply === 1, 'admin/config (A-08): 仅 idleMinutes 变化 -> 调用 applyAdminTtl');
  g = mkAC({ who: { viaLocal: true, user: null }, cfg: Object.assign({}, DEF_CFG, { uiUnits: { idle: 'minute', max: 'minute' } }), body: { uiUnits: { idle: 'hour' } } });
  j = (await g.run(), g.out());
  ok(j.uiUnits.idle === 'hour' && g.calls.ttlApply === 0, 'admin/config (A-08): 仅 uiUnits 变化 (时限字段未变) -> 不调用 applyAdminTtl');

  g = mkAC({ perms: { perms: true }, cfg: Object.assign({}, DEF_CFG, { userPerms: { Bob: { log: true, logRaw: true, other: false }, other: { log: true } }, remotePerms: { log: true, logRaw: false, other: true } }), body: { permTarget: ' bob ', perms: { log: false }, permNote: 'x' } });
  j = (await g.run(), g.out());
  ok(g.calls.readUsers === 1 && g.calls.lookup.length === 1 && g.calls.lookup[0][1] === 'Bob' && g.calls.lookup[0][0].Bob.log === true && g.calls.norm.length === 1 && g.calls.norm[0][0].log === false && g.calls.norm[0][0].logRaw === true && g.calls.norm[0][0].other === false, 'admin/config: 账号级 perms -> readUsersFile 精确键命中原大小写 Bob, lookupUserPerms 取基底, normAdminPerms 合并 body.perms');
  ok(g.calls.delta.length === 2 && g.calls.delta[0][1].logRaw === true && g.calls.delta[1][1].logRaw === false && g.calls.delta[1][1].log === false && j.userPerms.Bob && j.userPerms.Bob.log === false && j.userPerms.Bob.logRaw === false && j.userPerms.Bob.other === false && j.userPerms.other.log === true && j.remotePerms.other === true && j.remotePerms.logRaw === false, 'admin/config: 账号级联动 asked.log=false 关 logRaw, permDelta 按联动后重算, 仅改目标账号 userPerms 不动 remotePerms/其他账号');
  ok(j.permLog.target === 'bob' && j.permLog.note === 'x' && j.permLog.by === 'admin1@10.0.0.9' && g.calls.diff[0][2] === 'bob' && g.calls.diff[0][3] === 'DELTA' && g.calls.diff[0][4] === false, 'admin/config: 账号级 permLog.target 用 trim 后的 20 截断值, adminCfgDiff 收到 scope=permTarget/permDelta/permReset=false');

  g = mkAC({ perms: { perms: true }, cfg: Object.assign({}, DEF_CFG, { userPerms: { Bob: { log: true }, BOB: { other: true }, other: { log: true } } }), body: { permTarget: 'Bob', permReset: true } });
  j = (await g.run(), g.out());
  ok(g.calls.readUsers === 1 && g.calls.norm.length === 0 && g.calls.delta.length === 0 && j.userPerms && !('Bob' in j.userPerms) && !('BOB' in j.userPerms) && j.userPerms.other.log === true && g.calls.diff[0][2] === 'Bob' && g.calls.diff[0][3] === '' && g.calls.diff[0][4] === true && j.permLog.target === 'Bob' && j.permLog.note === '', 'admin/config: permReset 删除目标账号 key 及所有大小写重复键, 不调 normAdminPerms/permListDelta, permDelta 空, diff reset=true');

  g = mkAC({ perms: { perms: true }, usersFile: { list: [{ name: 'vp', role: 'viewer' }] }, body: { permTarget: 'nobody', perms: {} } });
  ok(await g.run() === 'cfgErr' && g.calls.readUsers === 1 && g.calls.cfgErr && g.calls.cfgErr.httpStatus === 400 && g.calls.cfgErr.message === '没有这个账号' && g.calls.cfgErr.httpMessage === '没有这个账号' && g.calls.strict.length === 0 && g.calls.json.length === 0, 'admin/config: permTarget 账号不存在 -> updater 抛 fail(400,没有这个账号) -> sendCfgSaveError, 不审计不响应');
  g = mkAC({ perms: { perms: true }, body: { permTarget: 'vp', perms: {} } });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr.httpStatus === 400 && g.calls.cfgErr.message === '这个账号不是管理员,没有独立权限可设' && g.calls.strict.length === 0 && g.calls.json.length === 0, 'admin/config: permTarget 目标非管理员 -> updater 抛 fail(400,这个账号不是管理员,没有独立权限可设)');
  g = mkAC({ perms: { perms: true }, cfg: Object.assign({}, DEF_CFG, { remotePerms: { log: true, logRaw: false, other: true } }), body: { permTarget: 123, perms: { other: false } } });
  j = (await g.run(), g.out());
  ok(g.calls.readUsers === 0 && g.calls.lookup.length === 0 && j.remotePerms.other === false && j.permLog.target === '' && g.calls.json[0][0] === 200, 'admin/config: 非字符串 permTarget 视为空 -> 走全局清单修改, 不读用户文件');
  g = mkAC({ perms: { perms: true }, usersFile: { list: [{ name: 'x'.repeat(20), role: 'admin' }, { name: 'x'.repeat(30), role: 'admin' }] }, body: { permTarget: ' ' + 'x'.repeat(30) + ' ', perms: {} } });
  j = (await g.run(), g.out());
  ok(g.calls.readUsers === 1 && g.calls.lookup.length === 1 && g.calls.lookup[0][1] === 'x'.repeat(30) && j && j.userPerms && j.userPerms['x'.repeat(30)] && !j.userPerms['x'.repeat(20)] && j.permLog.target === 'x'.repeat(20) && g.calls.diff[0][2] === 'x'.repeat(20), 'admin/config (A-14): permTarget trim 后按完整 30 字符匹配 30 字符账号 (不误中 20 字符前缀), permLog/diff 展示仍截 20');
  g = mkAC({ perms: { perms: true }, usersFile: { list: [{ name: 'x'.repeat(20), role: 'admin' }] }, body: { permTarget: 'x'.repeat(30), perms: {} } });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr && g.calls.cfgErr.httpStatus === 400 && g.calls.cfgErr.message === '没有这个账号' && g.calls.strict.length === 0 && g.calls.lookup.length === 0, 'admin/config (A-14): 只有 20 字符前缀账号时 30 字符 permTarget -> 400 没有这个账号, 不静默命中前缀');
  g = mkAC({ who: { viaLocal: true, user: null }, body: { permTarget: 'Bob', perms: { other: false } } });
  j = (await g.run(), g.out());
  ok(g.calls.perm.length === 0 && g.calls.readUsers === 1 && j.permLog.target === 'Bob' && j.permLog.by === '' && j.userPerms.Bob.other === false && g.calls.json[0][0] === 200, 'admin/config: 本机也可对账号级清单发 permTarget, 不查 perms 闸, by 为空');

  g = mkAC({ who: { viaLocal: true, user: null }, body: { remoteEnabled: true }, strictOk: false, auditErr: 'disk full' });
  ok(await g.run() === 'err' && g.calls.update === 1 && g.calls.err[0][0] === 500 && g.calls.err[0][1] === '管理员配置已保存但审计写入失败: disk full' && g.calls.json.length === 0, 'admin/config: adminAuditStrict 失败 -> 500 管理员配置已保存但审计写入失败: auditHealth.lastError (配置已写)');
  g = mkAC({ who: { viaLocal: true, user: null }, body: { remoteEnabled: true }, strictOk: false });
  ok(await g.run() === 'err' && g.calls.err[0][1] === '管理员配置已保存但审计写入失败: 未知错误', 'admin/config: 审计写失败且 lastError 空 -> 文案回落 未知错误');
  const updErr = Object.assign(new Error('boom'), { httpStatus: 409, httpMessage: 'boom' });
  g = mkAC({ who: { viaLocal: true, user: null }, body: { sessTtl: true }, updateErr: updErr });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr === updErr && g.calls.update === 1 && g.calls.strict.length === 0 && g.calls.json.length === 0 && g.calls.log.length === 0, 'admin/config: updateAdminCfg 抛错 -> 原错误交 sendCfgSaveError, 不审计不日志不响应');
}

/* ---------- 4e. /api/roots route ---------- */
{
  ok(rootsRoute.path === '/api/roots' && rootsRoute.methods.join(',') === 'GET,POST' && rootsRoute.auth === 'content' && rootsRoute.perm === null &&
    rootsRoute.onMethodMismatch === '405', 'roots: GET/POST, auth content, onMethodMismatch 405 (其他方法进 handler 走原 405 文案)');
  const rt = createRouteTable([rootsRoute]);
  ok(rt.resolve('/api/roots', 'GET') === rootsRoute && rt.resolve('/api/roots', 'POST') === rootsRoute && rt.resolve('/api/roots', 'HEAD') === rootsRoute && rt.resolve('/api/roots', 'DELETE') === rootsRoute && rt.resolve('/api/roots', 'PUT') === rootsRoute, 'roots: 表中 GET/POST 精确命中, HEAD/DELETE/PUT 经 opt-in 落到同一 handler');

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const DEF_ROOTS = [{ name: 'Movies', path: 'D:\\Media', users: ['a'], hidden: ['x'] }, { name: 'Music', path: 'E:\\Music' }];
  function mkRoots(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], admin: 0, perm: [], read: 0, getRoots: 0, getOv: 0, normRoots: [], normOv: [], normRel: [], valid: [], live: 0, update: 0, draft: null, cfgErr: null, log: [], sched: [], indexCovers: 0, srt: 0 };
    const req = o.req || { method: o.method || 'POST', headers: {} };
    const res = {};
    const ctx = {
      req, res,
      requireAdmin: (r) => { calls.admin++; return o.adm || { ok: true }; },
      sendMethodNotAllowed: (r, allow) => { calls.err.push([405, '只支持 ' + allow.join(' / ')]); calls.allow = allow.join(','); return 'err'; },
      sendError: (r, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, clone(obj)]); return 'json'; },
      getRoots: () => { calls.getRoots++; return clone(o.rootsList || DEF_ROOTS); },
      getOverrides: () => { calls.getOv++; return clone(o.overrides || {}); },
      readJsonBody: async () => { calls.read++; if (o.bodyErr) throw new Error(o.bodyErr); return o.body === undefined ? {} : o.body; },
      admPerm: (r, key) => { calls.perm.push(key); return o.perm === undefined ? true : Boolean(o.perm); },
      normalizeRoots: (list) => {
        calls.normRoots.push(clone(list));
        if (o.normResult !== undefined) return clone(o.normResult);
        return list.map((it) => Object.assign({}, it, { name: it.name === undefined ? String(it.path) : it.name }));
      },
      normalizeOverrides: (raw) => { calls.normOv.push(clone(raw)); return o.normOvResult !== undefined ? clone(o.normOvResult) : clone(raw || {}); },
      normRelKey: (s) => { calls.normRel.push(s); return String(s || '').trim().toLowerCase(); },
      validOverrideKey: (k, rootsList) => { calls.valid.push([k, clone(rootsList)]); return o.validFn ? o.validFn(k, rootsList) : true; },
      rootCmpKey: (p) => String(p || '').toLowerCase().replace(/\\/g, '/'),
      getRootsLive: () => { calls.live++; return clone(o.liveRoots === undefined ? (o.rootsList || DEF_ROOTS) : o.liveRoots); },
      updateRootsCfg: async (fn) => {
        calls.update++;
        if (o.updateErr) throw o.updateErr;
        const d = { folders: clone(o.updFolders === undefined ? (o.rootsList || DEF_ROOTS) : o.updFolders), overrides: clone(o.updOverrides || o.overrides || {}) };
        const before = { folders: clone(d.folders), overrides: clone(d.overrides) };
        fn(d);
        calls.draft = clone(d);
        return { skipped: false, before, next: { folders: clone(d.folders), overrides: clone(d.overrides) } };
      },
      sendCfgSaveError: (r, e) => { calls.cfgErr = e; return 'cfgErr'; },
      log: (...a) => { calls.log.push(a); },
      scheduleSearchRebuild: (reason) => { calls.sched.push(reason); return o.reindexResult === undefined ? true : o.reindexResult; },
      rootsCoveredByIndex: () => { calls.indexCovers++; return o.indexCovers === undefined ? true : o.indexCovers; },
      getSearchRuntime: () => { calls.srt++; return { searchScan: o.searchScan || { running: false } }; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, out, run: () => rootsRoute.handler(ctx) };
  }

  let g = mkRoots({ adm: { ok: false }, method: 'GET' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)' && g.calls.getRoots === 0 && g.calls.read === 0, 'roots: requireAdmin 失败 -> 403 原文案, 不列根不读 body');
  g = mkRoots({ method: 'GET', rootsList: [{ name: 'A', path: 'A:\\' }], overrides: { 'A/x': { users: ['u'] } } });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.folders.length === 1 && j.folders[0].name === 'A' && j.overrides['A/x'].users[0] === 'u' && Object.keys(j).sort().join(',') === 'folders,overrides' && g.calls.getRoots === 1 && g.calls.getOv === 1 && g.calls.read === 0 && g.calls.perm.length === 0, 'roots: GET -> 200 {folders: getRoots(), overrides: getOverrides()}, 不读 body 不查 roots 权限');
  for (const m of ['HEAD', 'DELETE', 'PUT', 'PATCH']) {
    g = mkRoots({ method: m });
    const r = await g.run();
    ok(r === 'err' && g.calls.err[0][0] === 405 && g.calls.err[0][1] === '只支持 GET / POST' && g.calls.allow === 'GET,POST' && g.calls.read === 0 && g.calls.getRoots === 0 && g.calls.perm.length === 0, 'roots (A-10): ' + m + ' -> sendMethodNotAllowed 405 只支持 GET / POST + Allow: GET, POST, 不读 body 不查权限');
  }
  g = mkRoots({ bodyErr: 'bad json' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'bad json' && g.calls.perm.length === 0 && g.calls.getRoots === 0, 'roots: readJsonBody 失败 -> 400 e.message, 不查 roots 权限不读磁盘根');
  g = mkRoots({ perm: false, body: { folders: [] } });
  ok(await g.run() === 'err' && g.calls.read === 1 && g.calls.perm.join(',') === 'roots' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[共享文件夹]操作权限, 请联系管理员开放' && g.calls.getRoots === 0 && g.calls.update === 0, 'roots: read 后再查 roots 权限, 无权限 403 原文案且不动内存/磁盘');
  for (const body of [{}, { folders: {} }, { folders: 'x' }, null]) {
    g = mkRoots({ body });
    ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '需要 { folders: [{name,path}] }' && g.calls.getRoots === 0 && g.calls.update === 0, 'roots: incoming 非数组 (' + JSON.stringify(body) + ') -> 400 需要 { folders: [{name,path}] }');
  }

  const incoming = [
    'D:\\media\\',
    { path: 'D:\\MEDIA', name: 'Films', users: ['b'] },
    { path: 'D:\\Media', name: 'NoField' },
    { path: 'E:\\Music', name: 'M2' },
    { path: 'F:\\New', name: 'New' },
  ];
  g = mkRoots({ body: incoming, rootsList: DEF_ROOTS, liveRoots: [{ path: 'X:\\Extra' }, { path: 'D:\\Media' }, { path: 'E:\\Music' }], normResult: [{ name: 'Films', path: 'D:\\Media', users: ['b'], hidden: ['x'] }, { name: 'Music', path: 'E:\\Music' }], overrides: {}, reindexResult: 'job-1', indexCovers: false, searchScan: { running: true } });
  j = (await g.run(), g.out());
  const mapped = g.calls.normRoots[0];
  ok(mapped.length === 5 && mapped[0].name === undefined && mapped[0].path === 'D:\\media\\' && mapped[0].users.join(',') === 'a' && mapped[0].hidden.join(',') === 'x' && mapped[1].name === 'Films' && mapped[1].users.join(',') === 'b' && mapped[1].hidden.join(',') === 'x' && mapped[2].name === 'NoField' && mapped[2].users.join(',') === 'a' && mapped[2].hidden.join(',') === 'x' && mapped[3].users === undefined && mapped[3].hidden === undefined && mapped[4].users === undefined && mapped[4].hidden === undefined, 'roots: incoming 映射保留磁盘原 users/hidden (字符串项 name undefined; 显式字段覆盖; 新路径 undefined), 路径小写去尾斜杠比对');
  ok(g.calls.normRel.length >= 0 && g.calls.valid.length === 0 && g.calls.live === 0 && g.calls.update === 1 && g.calls.sched.length === 1 && g.calls.log[0][0] === '文件夹清单已更新:2 个(权限覆盖 0 条)' && g.calls.indexCovers === 1 && g.calls.srt === 1, 'roots: 锁内合并后根名变化 (D-04) -> 调度重建, 日志清单数量, rootsCoveredByIndex 与 getSearchRuntime 读运行态');
  ok(j.folders.length === 2 && j.overrides && Object.keys(j.overrides).length === 0 && j.reindexing === 'job-1' && j.indexCoversRoots === false && j.indexBuilding === true && g.calls.draft.folders.length === 2 && g.calls.json[0][0] === 200, 'roots: 200 {folders:合并后最终状态, overrides, reindexing: 调度返回值, indexCoversRoots, indexBuilding: searchScan.running}');
  ok(j.folders.length === 2 && incoming.length === 5 && g.calls.normRoots[0].length === 5, 'roots: incoming 原数组不被消耗改写');

  g = mkRoots({ method: 'POST', body: { folders: [] }, rootsList: [{ name: ' Movies ', path: 'D:\\Media' }, { name: 'Music', path: 'E:\\Music' }], overrides: { 'movies/secret': { a: 1 }, 'movies/sub/x': { a: 2 }, 'music/song': { a: 3 }, 'gone/old': { a: 4 } }, normResult: [{ name: 'Films', path: 'D:\\Media' }, { name: 'Music', path: 'E:\\Music' }] });
  j = (await g.run(), g.out());
  ok(g.calls.getOv === 1 && g.calls.normOv.length === 0 && g.calls.log.length === 4 && g.calls.log[0][0] === '文件夹"movies"改名了,覆盖项跟着改:movies/secret -> films/secret' && g.calls.log[1][0] === '文件夹"movies"改名了,覆盖项跟着改:movies/sub/x -> films/sub/x' && g.calls.log[2][0] === '文件夹"gone"已不在清单里,丢掉它的覆盖项:gone/old' && g.calls.log[3][0].startsWith('文件夹清单已更新:'), 'roots: 无 overrides 键时沿用磁盘覆盖表: 根改名按段迁移键并记日志, 根删除丢覆盖并记日志, 保留根原键');
  ok(JSON.stringify(j.overrides) === JSON.stringify({ 'films/secret': { a: 1 }, 'films/sub/x': { a: 2 }, 'music/song': { a: 3 } }) && g.calls.valid.map((v) => v[0]).join(',') === 'films/secret,films/sub/x,music/song' && g.calls.draft.overrides['music/song'].a === 3, 'roots: 迁移后的 overrides 键集合正确并逐个 validOverrideKey 校验后写回 draft');
  ok(g.calls.sched.length === 1 && j.reindexing === true && g.calls.getRoots === 1 && g.calls.normRoots[0].length === 0, 'roots: 仅改名 (D-04: 索引 rel 含根名) -> 调度重建 reindexing:true; 删覆盖本身不触发');

  g = mkRoots({ body: { folders: [{ name: 'A', path: 'C:\\A' }], overrides: { 'A/x': { users: ['u'] } } }, rootsList: [{ name: 'Old', path: 'C:\\A' }], normResult: [{ name: 'A', path: 'C:\\A' }], overridesDisk: {} });
  j = (await g.run(), g.out());
  ok(g.calls.getOv === 1 && g.calls.normOv.length === 1 && g.calls.normOv[0]['A/x'].users[0] === 'u' && g.calls.log.length === 1 && j.overrides['A/x'].users[0] === 'u' && g.calls.valid.length === 2 && g.calls.valid.every((v) => v[0] === 'A/x'), 'roots: body 带 overrides 键 -> 走 normalizeOverrides(显式值), 入口读覆盖表做 diff, 预校验与锁内最终校验各一次');

  g = mkRoots({ body: { folders: [{ name: 'A', path: 'C:\\A' }] }, rootsList: [{ name: 'A', path: 'C:\\A' }], overrides: { 'a/x': {} }, normResult: [{ name: 'A', path: 'C:\\A' }], validFn: (k) => k !== 'a/x' });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr && g.calls.cfgErr.httpStatus === 400 && g.calls.cfgErr.httpMessage === '覆盖路径不合法(必须在某个已配置的文件夹之下,且不能为空)' && g.calls.valid.length === 1 && g.calls.valid[0][1].length === 1 && g.calls.update === 1 && g.calls.sched.length === 0 && g.calls.log.length === 0, 'roots: 锁内最终覆盖键 validOverrideKey 为假 -> 抛 400 原文案交 sendCfgSaveError, 不写配置不调度不记更新日志');

  g = mkRoots({ body: { folders: [{ name: 'A', path: 'C:\\A' }, { name: 'B', path: 'D:\\B' }, { name: 'C', path: 'E:\\C' }] }, rootsList: [{ name: 'A', path: 'C:\\A' }, { name: 'B', path: 'D:\\B' }], normResult: [{ name: 'A', path: 'C:\\A' }, { name: 'B', path: 'D:\\B' }, { name: 'C', path: 'E:\\C' }] });
  j = (await g.run(), g.out());
  ok(g.calls.live === 0 && g.calls.sched.length === 1 && j.reindexing === true && g.calls.update === 1 && j.folders.length === 3, 'roots: 覆盖范围变化 (新增根) -> 调度重建; 不再读 getRootsLive; 响应含合并后新根');
  g = mkRoots({ body: { folders: [{ name: 'B', path: 'D:\\B' }, { name: 'A', path: 'C:\\A' }] }, rootsList: [{ name: 'A', path: 'C:\\A' }, { name: 'B', path: 'D:\\B' }], normResult: [{ name: 'B', path: 'D:\\B' }, { name: 'A', path: 'C:\\A' }] });
  j = (await g.run(), g.out());
  ok(g.calls.sched.length === 0 && j.reindexing === false && g.calls.log[0][0].startsWith('文件夹清单已更新:2 个'), 'roots: 仅顺序变化 -> beforeCover/afterCover 均排序后相等, 不调度重建');

  g = mkRoots({ body: { folders: [{ name: 'Renamed', path: 'C:\\A' }] }, rootsList: [{ name: 'A', path: 'C:\\A' }], normResult: [{ name: 'Renamed', path: 'C:\\A' }], updFolders: [{ name: 'Other', path: 'C:\\A' }] });
  ok(await g.run() === 'cfgErr' && g.calls.update === 1 && g.calls.cfgErr && g.calls.cfgErr.httpStatus === 409 && g.calls.cfgErr.httpMessage === '共享文件夹清单正在被并发修改, 请重试' && g.calls.log.length === 0 && g.calls.sched.length === 0 && g.calls.json.length === 0, 'roots: 锁内最新值已被别的请求改成不同值 -> 抛 409 并发修改错误交 sendCfgSaveError, 不记日志不调度不响应');
  const uerr = Object.assign(new Error('disk'), { httpStatus: 500 });
  g = mkRoots({ body: { folders: [{ name: 'A', path: 'C:\\A' }] }, rootsList: [{ name: 'A', path: 'C:\\A' }], normResult: [{ name: 'A', path: 'C:\\A' }], updateErr: uerr });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr === uerr && g.calls.log.length === 0 && g.calls.sched.length === 0 && g.calls.json.length === 0, 'roots: updateRootsCfg 抛错 -> 交 sendCfgSaveError, 不记更新日志不调度不响应');
  g = mkRoots({ body: [{ name: 'A', path: 'C:\\A' }], rootsList: [{ name: 'A', path: 'C:\\A' }], normResult: [{ name: 'A', path: 'C:\\A' }], overrides: {}, searchScan: { running: false } });
  j = (await g.run(), g.out());
  ok(g.calls.normOv.length === 0 && g.calls.getOv === 1 && j.indexBuilding === false && g.calls.json[0][0] === 200, 'roots: body 直接为数组同样接受 (显式 overrides 键判断要求非数组 body), indexBuilding 取 running false');
}

/* ---------- 4f. /api/thumbcache GET/HEAD route ---------- */
{
  ok(thumbcacheRoute.path === '/api/thumbcache' && thumbcacheRoute.methods.join(',') === 'GET,HEAD' && thumbcacheRoute.auth === 'content' && thumbcacheRoute.perm === null &&
    thumbcacheRoute.onMethodMismatch === undefined, 'thumbcache: GET/HEAD, auth content, 未声明 onMethodMismatch (POST 由上方内联 POST 处理, 其他方法由全局方法闸 405)');
  const tt = createRouteTable([thumbcacheRoute]);
  ok(tt.resolve('/api/thumbcache', 'GET') === thumbcacheRoute && tt.resolve('/api/thumbcache', 'HEAD') === thumbcacheRoute && tt.resolve('/api/thumbcache', 'POST') === null && tt.resolve('/api/thumbcache', 'DELETE') === null, 'thumbcache: 表中仅 GET/HEAD 命中, POST/DELETE 不命中');

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const DEF_CFG = { dir: '', videoSecond: 3, lastClean: 1000, lastCleanRemoved: 2, lastCleanFreed: 10, lastCleanKept: 1, auto: { img: true, vid: false }, ffmpeg: 'C:\\cfg\\ff.exe', transcoder: '', capCeil: 10, capRatio: 0.2, capFixed: 5 };
  const DEF_ST = { files: 1, bytes: 2, playFiles: 3, playBytes: 4, playTmpFiles: 5, playTmpBytes: 6, imgFiles: 7, imgBytes: 8, vidFiles: 9, vidBytes: 10, subFiles: 11, subBytes: 12 };
  const DEF_PS = { imgFiles: 1, imgBytes: 10, vidFiles: 2, vidBytes: 20, subFiles: 3, subBytes: 30, playFiles: 4, playBytes: 40 };
  function mkTC(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], cfg: 0, auto: [], autoCalls: 0, ffmpeg: 0, encoders: 0, rt: 0, cacheDir: 0, cacheStat: null, prevSafe: 0, prevStat: null, cap: 0, adm: 0, thumbInfo: 0, browseInfo: 0, coverCache: 0, thumbFmt: 0, indexStat: 0 };
    const state = {
      prevJob: o.prevJob === undefined ? null : clone(o.prevJob),
      lastTranscode: o.lastTranscode || { engine: 'x', at: 5 },
      ffmpegSource: o.ffmpegSource === undefined ? 'SRC' : o.ffmpegSource,
      ffmpegShadowed: o.ffmpegShadowed === undefined ? 'SHD' : o.ffmpegShadowed,
    };
    const req = o.req || { headers: {}, method: 'GET' };
    const ctx = {
      req, res: {}, u: new URL('http://x/api/thumbcache' + (o.query || '')),
      sendJson: (r, status, obj) => { calls.json.push([status, obj]); return 'json'; },
      getThumbCfg: () => { calls.cfg++; return clone(o.cfg || DEF_CFG); },
      anyAutoOn: (auto) => { calls.auto.push(clone(auto)); calls.autoCalls++; return o.autoOn === undefined ? true : o.autoOn; },
      STARTED_AT: 1000, CLEAN_BOOT_DELAY_MS: 15000, CLEAN_INTERVAL_MS: 21600000,
      ffmpegPath: () => { calls.ffmpeg++; return o.ff === undefined ? 'C:\\active\\ff.exe' : o.ff; },
      ffmpegEncoderStatus: () => { calls.encoders++; return o.encoders || [{ codec: 'libx264' }]; },
      getThumbcacheRuntime: () => { calls.rt++; return state; },
      cacheDir: () => { calls.cacheDir++; return o.effDir || 'C:\\cache'; },
      cacheStatCached: async (dir) => {
        calls.cacheStat = dir;
        if (o.cacheStatMutate) o.cacheStatMutate(state);
        return o.st || DEF_ST;
      },
      prevSafe: () => { calls.prevSafe++; return o.prevDir === undefined ? 'C:\\prev' : o.prevDir; },
      prevStatCached: async (pv) => { calls.prevStat = pv; if (o.prevStatMutate) o.prevStatMutate(state); return o.ps || DEF_PS; },
      readCapState: () => { calls.cap++; return o.capState || { freeBytes: 1000, limit: null, mode: 'auto', freeGB: 5, freeMissing: false }; },
      DEFAULT_CACHE_DIR: 'C:\\cache-default', CACHE_ROOT_SOURCE: 'env', CACHE_ROOT: 'C:\\root', PLAY_CACHE_MAX: o.playMax === undefined ? 0 : o.playMax,
      requireAdmin: (r) => { calls.adm++; return o.adm === undefined ? { ok: false } : o.adm; },
      imageThumbsInfo: () => { calls.thumbInfo++; return o.imageThumbs || { engine: 'sharp' }; },
      thumbBrowseInfo: () => { calls.browseInfo++; return o.browseInfo || { source: 'thumb' }; },
      coverCacheStat: () => { calls.coverCache++; return o.coverCache || { files: 0 }; },
      effectiveThumbFormat: () => { calls.thumbFmt++; return o.thumbFormat || 'jpg'; },
      SEARCH_IDX_FILE: 'C:\\search.idx',
      indexStat: () => { calls.indexStat++; return o.indexStatVal || { size: 777, mtime: 888 }; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, state, out, run: () => thumbcacheRoute.handler(ctx) };
  }

  const autoObj = { img: true, vid: false };
  let g = mkTC({ query: '?cfg=1', cfg: Object.assign({}, DEF_CFG, { auto: autoObj, videoSecond: 7, lastClean: 5000, lastCleanRemoved: 3, lastCleanFreed: 100, lastCleanKept: 2 }) });
  let j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.auto.img === true && j.videoSecond === 7 && j.lastClean === 5000 && j.lastCleanRemoved === 3 && j.lastCleanFreed === 100 && j.lastCleanKept === 2 && j.nextCleanAt === 21605000 && Object.keys(j).sort().join(',') === 'auto,lastClean,lastCleanFreed,lastCleanKept,lastCleanRemoved,nextCleanAt,videoSecond', 'thumbcache: ?cfg=1 -> 200 仅 7 字段轻量自动清理配置, nextCleanAt = max(STARTED+dely, lastClean+interval)');
  ok(g.calls.autoCalls === 1 && g.calls.auto[0].img === true && g.calls.cacheStat === null && g.calls.cacheDir === 0 && g.calls.rt === 0 && g.calls.ffmpeg === 0, 'thumbcache: ?cfg=1 在 cacheStat/prev 前早退, 不统计目录不读运行时');
  g = mkTC({ query: '?cfg=1', cfg: { auto: true, videoSecond: 3, lastClean: 0 } });
  j = (await g.run(), g.out());
  ok(j.nextCleanAt === 21600000 && j.lastCleanRemoved === 0 && j.lastCleanFreed === 0 && j.lastCleanKept === 0, 'thumbcache: ?cfg=1 lastClean=0 -> STARTED+delay 16000 小于 interval, 取 interval; 缺失清理计数归零');
  g = mkTC({ query: '?cfg=1', autoOn: false });
  j = (await g.run(), g.out());
  ok(j.nextCleanAt === 0 && g.calls.autoCalls === 1, 'thumbcache: ?cfg=1 anyAutoOn 假 -> nextCleanAt 0 (不写 cfg.auto 直接判)');

  const rtc = { lastTranscode: { engine: 'nv', stage: 'x', at: 9 } };
  g = mkTC({ query: '?cfg=play', cfg: { ffmpeg: 'C:\\cfg\\ff.exe', transcoder: '' }, lastTranscode: rtc.lastTranscode, ffmpegSource: 'cfg', ffmpegShadowed: 'path', encoders: [{ codec: 'h264_nvenc' }] });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.ffmpeg === 'C:\\cfg\\ff.exe' && j.ffmpegActive === 'C:\\active\\ff.exe' && j.ffmpegSource === 'cfg' && j.ffmpegShadowed === 'path' && j.transcoder === 'auto' && j.encoders[0].codec === 'h264_nvenc' && j.lastTranscode.engine === 'nv' && j.lastTranscode.at === 9 && j.lastTranscode !== g.state.lastTranscode, 'thumbcache: ?cfg=play -> 200 轻量播放配置 (ffmpeg/Active/Source/Shadowed, transcoder 缺省 auto, encoders, lastTranscode 浅拷贝)');
  ok(g.calls.ffmpeg === 1 && g.calls.rt === 1 && g.calls.cacheDir === 0 && g.calls.cacheStat === null && g.calls.cap === 0 && g.calls.adm === 0, 'thumbcache: ?cfg=play 不算缓存不读盘不读准入不查管理员');
  g = mkTC({ query: '?cfg=play', cfg: { ffmpeg: '', transcoder: 'hardware' }, ff: '', ffmpegSource: 'SRC', ffmpegShadowed: 'SHD' });
  j = (await g.run(), g.out());
  ok(j.ffmpeg === '' && j.ffmpegActive === '' && j.ffmpegSource === '' && j.ffmpegShadowed === '' && j.transcoder === 'hardware', 'thumbcache: ?cfg=play 无可用 ffmpeg -> Source/Shadowed 清空, transcoder 取配置值');

  const capState = { freeBytes: 123, limit: null, mode: 'fixed', freeGB: 9, freeMissing: true };
  g = mkTC({ cfg: Object.assign({}, DEF_CFG, { transcoder: 'software' }), prevDir: '', capState, imageThumbs: { engine: 'legacy' }, browseInfo: { source: 'orig' }, coverCache: { files: 4 }, thumbFormat: 'webp', indexStatVal: { size: 21, mtime: 22 } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.dir === '' && j.defaultDir === 'C:\\cache-default' && j.effectiveDir === 'C:\\cache' && j.prevDir === '' && j.prevFiles === 0 && j.prevBytes === 0 && j.prevBuckets === null && j.prevEmpty === false && j.source === 'env' && j.cacheRoot === 'C:\\root' && j.prevMove === null && g.calls.prevStat === null, 'thumbcache: 无 prevDir -> prev 计数 0/buckets null/prevEmpty false/prevMove null, source 用 CACHE_ROOT_SOURCE, dir 用配置值');
  ok(j.freeBytes === 123 && j.auto.img === true && j.lastCleanRemoved === 2 && j.lastCleanFreed === 10 && j.lastCleanKept === 1 && j.nextCleanAt === 1000 + 21600000 && j.files === 1 && j.bytes === 2 && j.playFiles === 3 && j.playBytes === 4 && j.capLimit === null && j.capMode === 'fixed' && j.capFreeGB === 9 && j.capFreeMissing === true && j.capEnvLocked === false && !('capCeil' in j) && !('capRatio' in j) && !('capFixed' in j), 'thumbcache: 主 GET 统计/清理/cap 读数透传; 非管理员不下发 capCeil/capRatio/capFixed (capEnvLocked=false)');
  ok(j.playTmpFiles === 5 && j.playTmpBytes === 6 && j.tmpStaleFiles === 0 && j.tmpStaleBytes === 0 && j.convActive === 0 && j.imgFiles === 7 && j.imgBytes === 8 && j.vidFiles === 9 && j.vidBytes === 10 && j.subFiles === 11 && j.subBytes === 12, 'thumbcache: 主 GET playTmp/stale 默认 0 与 img/vid/sub 分桶数值透传');
  ok(j.ffmpeg === 'C:\\cfg\\ff.exe' && j.ffmpegActive === 'C:\\active\\ff.exe' && j.ffmpegSource === 'SRC' && j.transcoder === 'software' && j.encoders[0].codec === 'libx264' && j.lastTranscode.engine === 'x' && j.ffmpegShadowed === 'SHD' && j.imageThumbs.engine === 'legacy' && j.thumbs.source === 'orig' && j.coverCache.files === 4 && j.thumbFormat === 'webp' && j.indexFile === 'C:\\search.idx' && j.size === 21 && j.mtime === 22, 'thumbcache: 主 GET ffmpeg/编码器/上次转码/缩略图引擎/浏览/封面/格式/索引字段及 indexStat 展开正确');
  ok(g.calls.cfg === 1 && g.calls.cacheDir === 1 && g.calls.cacheStat === 'C:\\cache' && g.calls.prevSafe === 1 && g.calls.cap === 1 && g.calls.adm === 1 && g.calls.rt === 1 && g.calls.autoCalls === 1 && g.calls.thumbInfo === 1 && g.calls.browseInfo === 1 && g.calls.coverCache === 1 && g.calls.thumbFmt === 1 && g.calls.indexStat === 1, 'thumbcache: 主 GET 各依赖调用次数 (getThumbCfg 1, cacheDir/cacheStat 1, prevSafe 1, cap 1, requireAdmin 1, runtime getter 1)');

  g = mkTC({ prevDir: 'C:\\prev', cfg: Object.assign({}, DEF_CFG, { dir: 'C:\\custom' }), adm: { ok: true }, playMax: 500, ps: { imgFiles: 1, imgBytes: 10, vidFiles: 2, vidBytes: 20, subFiles: 3, subBytes: 30, playFiles: 4, playBytes: 40 }, prevJob: { id: 'j1', state: 'running', total: 10, done: 4, moved: 3, same: 1, kept: 2, keptBytes: 20, removedTmp: 5, totalBytes: 100, movedBytes: 40, undeleted: 6, undeletedBytes: 60, remainFiles: 7, remainBytes: 70, error: 'err' }, capState });
  j = (await g.run(), g.out());
  ok(g.calls.prevStat === 'C:\\prev' && j.prevFiles === 10 && j.prevBytes === 100 && j.prevBuckets.length === 4 && j.prevBuckets[0].key === 'img' && j.prevBuckets[0].files === 1 && j.prevBuckets[0].bytes === 10 && j.prevBuckets[1].key === 'cover' && j.prevBuckets[1].files === 2 && j.prevBuckets[1].bytes === 20 && j.prevBuckets[2].key === 'sub' && j.prevBuckets[2].files === 3 && j.prevBuckets[2].bytes === 30 && j.prevBuckets[3].key === 'play' && j.prevBuckets[3].files === 4 && j.prevBuckets[3].bytes === 40, 'thumbcache: prevDir 存在 -> prevStat 四桶汇总 prevFiles/prevBytes 与 prevBuckets 键 img/cover/sub/play 映射');
  ok(j.prevEmpty === false && j.source === 'custom' && j.capEnvLocked === true && j.capCeil === 10 && j.capRatio === 0.2 && j.capFixed === 5 && j.prevMove.id === 'j1' && j.prevMove.state === 'running' && j.prevMove.total === 10 && j.prevMove.done === 4 && j.prevMove.moved === 3 && j.prevMove.same === 1 && j.prevMove.kept === 2 && j.prevMove.keptBytes === 20 && j.prevMove.removedTmp === 5 && j.prevMove.totalBytes === 100 && j.prevMove.movedBytes === 40 && j.prevMove.undeleted === 6 && j.prevMove.undeletedBytes === 60 && j.prevMove.remainFiles === 7 && j.prevMove.remainBytes === 70 && j.prevMove.error === 'err', 'thumbcache: 管理员 + 自定义 dir + PLAY_CACHE_MAX>0 -> 下发 capCeil/capRatio/capFixed/source custom/capEnvLocked; prevMove 全字段快照');
  g = mkTC({ prevDir: 'C:\\prev', ps: { imgFiles: 0, imgBytes: 0, vidFiles: 0, vidBytes: 0, subFiles: 0, subBytes: 0, playFiles: 0, playBytes: 0 }, prevJob: { id: 'j2', state: 'done' }, capState });
  j = (await g.run(), g.out());
  ok(j.prevFiles === 0 && j.prevBytes === 0 && j.prevEmpty === true && j.prevBuckets.length === 4 && j.prevBuckets.every((b) => b.files === 0 && b.bytes === 0) && j.prevMove.id === 'j2' && j.prevMove.totalBytes === 0 && j.prevMove.movedBytes === 0 && j.prevMove.undeleted === 0 && j.prevMove.undeletedBytes === 0 && j.prevMove.remainFiles === 0 && j.prevMove.remainBytes === 0 && j.prevMove.error === '', 'thumbcache: prevDir 空占用且 prevJob 非 running -> prevEmpty true, 四桶仍给零, prevMove 可选字段默认 0/空串');
  g = mkTC({ prevDir: 'C:\\prev', ps: { imgFiles: 0, imgBytes: 0, vidFiles: 0, vidBytes: 0, subFiles: 0, subBytes: 0, playFiles: 0, playBytes: 0 }, prevJob: { id: 'j3', state: 'running' }, capState });
  j = (await g.run(), g.out());
  ok(j.prevEmpty === false, 'thumbcache: prevJob.state=running 时即使 prevFiles=0 prevEmpty false');
  g = mkTC({ prevDir: '', capState, cacheStatMutate: (st) => { st.prevJob = { id: 'late', state: 'done' }; st.lastTranscode = { engine: 'lateEngine', at: 99 }; st.ffmpegSource = 'LATE-SRC'; } });
  j = (await g.run(), g.out());
  ok(j.prevMove.id === 'late' && j.lastTranscode.engine === 'lateEngine' && j.ffmpegSource === 'LATE-SRC', 'thumbcache: 等待 cacheStatCached 期间运行时 prevJob/lastTranscode/ffmpegSource 被改写 -> 响应通过 getter 读取最新值');
}

/* ---------- 4g. /api/play route ---------- */
{
  ok(playRoute.path === '/api/play' && playRoute.methods.join(',') === 'GET,HEAD' && playRoute.auth === 'content' && playRoute.perm === null &&
    playRoute.onMethodMismatch === undefined, 'play: GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 落到全局方法闸 405)');
  const plt = createRouteTable([playRoute]);
  ok(plt.resolve('/api/play', 'GET') === playRoute && plt.resolve('/api/play', 'HEAD') === playRoute && plt.resolve('/api/play', 'POST') === null && plt.resolve('/api/play', 'DELETE') === null, 'play: 表中仅 GET/HEAD 命中, POST/DELETE 不命中');

  const clone = (x) => JSON.parse(JSON.stringify(x));
  function mkPlay(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], serve: null, resolve: null, stat: false, probeAudio: 0, clamp: null, raw: null, target: null, reason: null, ensure: null, forgotSub: [], forgotAudio: [], touch: [], log: [], resOn: [], resRemoved: 0, forgetAudio: 0 };
    const jobMap = o.playJobs || new Map();
    const listeners = {};
    const res = {
      writableFinished: false,
      on: (ev, fn) => { calls.resOn.push(ev); (listeners[ev] = listeners[ev] || []).push(fn); return res; },
      removeListener: (ev, fn) => { calls.resRemoved++; const arr = listeners[ev] || []; const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); if (!arr.length) delete listeners[ev]; return res; },
    };
    const req = o.req || { headers: {} };
    const audios = o.audios || [{ codec: 'aac' }];
    const st = o.st || { isFile: () => true, size: 1000 };
    const abs = o.abs === undefined ? 'C:\\media\\v.mp4' : o.abs;
    const audioIdx = o.audioIdx === undefined ? 0 : o.audioIdx;
    const api = { calls, res, listeners, jobMap, state: { job: null, lastSeenBefore: 0 } };
    const ctx = {
      req, res, u: new URL('http://x/api/play' + (o.query || '')), user: o.user === undefined ? null : o.user,
      sendError: (r, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, clone(obj)]); return 'json'; },
      serveRaw: (rq, rs, file, dl) => { calls.serve = [rq, rs, file, dl]; return o.serveRet === undefined ? 'served' : o.serveRet; },
      resolvePath: (rel, usr) => { calls.resolve = [rel, usr]; return abs; },
      fsp: { stat: async () => { calls.stat = true; if (o.statErr) throw new Error('gone'); return st; } },
      kindOf: () => (o.kind === undefined ? 'video' : o.kind),
      probeAudioInfo: async (a, s) => { calls.probeAudio++; calls.probeArgs = [a, s]; return audios; },
      clampAudioIdx: (audio, auds) => { calls.clamp = [audio, auds]; return audioIdx; },
      rawPlayable: (a, s, idx) => { calls.raw = [a, s, idx]; return Boolean(o.raw); },
      playTarget: (a, s, idx, force) => { calls.target = [a, s, idx, force]; return o.jt || { key: 'KEYS', out: 'DEFAULT-OUT' }; },
      playJobs: jobMap,
      ensurePlayable: async (a, s, jopt) => {
        calls.ensure = [a, s, jopt];
        api.state.job = jopt.job;
        if (o.onEnsure) await o.onEnsure(jopt, api);
        if (o.ensureErr) throw o.ensureErr;
        return o.out === undefined ? 'C:\\cache\\play\\final.mp4' : o.out;
      },
      forgetSubInfo: (...a) => { calls.forgotSub.push(a); },
      forgetAudioInfo: (...a) => { calls.forgetAudio++; calls.forgotAudio.push(a); },
      playReason: (a, s, auds, idx) => { calls.reason = [a, s, auds, idx]; if (o.reasonThrows) throw new Error('reason fails'); return o.reason || { videoBad: false }; },
      ffmpegPath: () => (o.ff === undefined ? 'C:\\ff.exe' : o.ff),
      log: (...a) => { calls.log.push(a); },
      path,
      touchPlayCache: (out) => { calls.touch.push(out); if (o.touchErr) throw o.touchErr; },
    };
    api.run = () => playRoute.handler(ctx);
    api.setFinished = (v) => { res.writableFinished = v; };
    api.emit = (ev) => { for (const fn of (listeners[ev] || []).slice()) fn(); };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    api.out = out;
    return api;
  }

  let g = mkPlay({ abs: null, query: '?rel=secret' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这个文件不在列表里,或路径越界' && g.calls.resolve[0] === 'secret' && g.calls.probeAudio === 0, 'play: resolvePath 失败 -> 404 原文案, 不探音轨');
  g = mkPlay({ statErr: true });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '文件不存在' && g.calls.probeAudio === 0, 'play: stat 失败 -> 404 文件不存在');
  g = mkPlay({ st: { isFile: () => false, size: 1 } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这不是文件' && g.calls.probeAudio === 0, 'play: 非文件 -> 400 这不是文件');
  g = mkPlay({ kind: 'image' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这不是视频' && g.calls.probeAudio === 0, 'play: kindOf 非 video -> 400 这不是视频');

  g = mkPlay({ query: '?rel=v.mp4&audio=1&download=1', raw: true });
  ok(await g.run() === 'served' && g.calls.probeAudio === 1 && g.calls.clamp[0] === '1' && g.calls.raw[2] === 0 && g.calls.serve && g.calls.serve[0] === g.calls.serve[0] && g.calls.serve[2] === 'C:\\media\\v.mp4' && g.calls.serve[3] === true && g.calls.target === null && g.calls.ensure === null && g.calls.touch.length === 0 && g.calls.resOn.length === 0, 'play: 非 force 且 rawPlayable 真 -> serveRaw(req,res,abs,download===1), 不登记任务不 ensure 不 touch');
  g = mkPlay({ query: '?force=1', raw: true, onEnsure: async (jopt, api) => { api.state.before = jopt.job; } });
  await g.run();
  ok(g.calls.raw === null && g.calls.target[3] === true && g.calls.ensure[2].force === true && g.calls.ensure[2].key === 'KEYS', 'play: force=1 短路 rawPlayable 并以 force:true 进 playTarget/ensurePlayable');
  ok(g.state.job && g.state.job.kind === 'transcode', 'play: force=1 登记任务记录时写入 kind=transcode');

  const cancelledMap = new Map([['KEYS', { cancelled: '管理员已取消这次转封装', audioIdx: 0 }]]);
  g = mkPlay({ playJobs: cancelledMap });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 410 && g.calls.err[0][1] === '管理员已取消这次转封装' && g.calls.ensure === null && g.calls.resOn.length === 0 && g.calls.touch.length === 0, 'play: 同键 cancelled 记录存在且未带 retry=1 -> 410 cancelled 文案, 不 ensure 不注册 close');
  g = mkPlay({ playJobs: new Map([['KEYS', { cancelled: '管理员已取消' }]]), query: '?retry=1' });
  await g.run();
  ok(g.calls.ensure !== null && g.calls.serve !== null && g.calls.err.length === 0, 'play: retry=1 忽略同键 cancelled 记录重新 ensure');
  g = mkPlay({ playJobs: new Map([['OTHER', { cancelled: '别的键' }]]) });
  ok(await g.run() === 'served' && g.calls.err.length === 0 && g.calls.ensure !== null, 'play: 其他键的 cancelled 记录不影响本次 jt.key 判定');

  let map1 = new Map();
  g = mkPlay({ playJobs: map1, query: '?rel=v.mp4&download=1', jt: { key: 'K1', out: 'X' }, onEnsure: async (jopt, api) => {
    api.state.jobAtEnsure = jopt.job;
    api.state.jobRegistered = map1.get('K1') === jopt.job;
    api.state.lastSeenDuring = jopt.job.lastSeen;
    api.emit('close');
    api.setFinished(true);
    api.emit('close');
  } });
  const playRet = await g.run();
  const jrec = g.state.job;
  ok(playRet === 'served' && g.calls.ensure[2].key === 'K1' && g.calls.ensure[2].audioIdx === 0 && g.calls.ensure[2].force === false && g.state.jobRegistered === true && jrec.blocking === true && jrec.rel === 'v.mp4' && jrec.abs === 'C:\\media\\v.mp4' && jrec.audioIdx === 0 && jrec.force === false && jrec.kind === 'remux' && jrec.error === '' && jrec.cancelled === '' && typeof jrec.startedAt === 'number' && typeof jrec.lastSeen === 'number', 'play: 阻塞路径自登记 blocking 任务记录 (rel/abs/audioIdx/force/kind/error/cancelled/timestamps) 并传给 ensurePlayable, ownJob 时先 set 进 playJobs');
  ok(g.calls.resOn.join(',') === 'close' && g.calls.resRemoved === 1 && !g.listeners.close && map1.has('K1') === false, 'play: 注册 res close 监听并在 finally 移除; ownJob 任务结束后从 playJobs 删除');
  ok(g.calls.log.length === 1 && g.calls.log[0][0] === 'play 转封装:客户端断开,这次 v.mp4 会继续转完(按用户规则不自动取消)' && g.calls.touch[0] === 'C:\\cache\\play\\final.mp4' && g.calls.serve[2] === 'C:\\cache\\play\\final.mp4' && g.calls.serve[3] === true, 'play: 客户端断开仅记一条继续转日志 (writableFinished 后不再记), 成功 touchPlayCache 后 serveRaw(out, download===1)');

  const existingRec = { startedAt: 5, lastSeen: 6, error: '', cancelled: '', audioIdx: 2, blocking: false };
  const map2 = new Map([['KEYS', existingRec]]);
  g = mkPlay({ playJobs: map2, onEnsure: async (jopt) => { g.state.seenRec = jopt.job; g.state.seenLast = map2.get('KEYS').lastSeen; } });
  await g.run();
  ok(g.state.seenRec === existingRec && g.state.seenLast > 6 && map2.has('KEYS') && map2.get('KEYS') === existingRec && g.calls.resRemoved === 1 && g.calls.serve !== null, 'play: 已有任务记录 -> 复用同一对象并刷新 lastSeen, finally 不删除非 ownJob 记录');
  ok(existingRec.kind === 'remux', 'play: 已有记录缺 kind 时按 playReason 补齐 (本条 videoBad 假 -> remux)');
  g = mkPlay({ query: '?rel=v.mp4', reason: { videoBad: true }, jt: { key: 'KVID', out: 'X' } });
  await g.run();
  ok(g.state.job && g.state.job.kind === 'transcode', 'play: 阻塞路径 videoBad 真时登记 kind=transcode');

  g = mkPlay({ ensureErr: new Error('boom'), query: '?rel=v.mp4' });
  let r = await g.run();
  ok(r === 'json' && g.calls.json[0][0] === 500 && g.calls.json[0][1].error === 'boom' && g.calls.json[0][1].ffmpeg === true && g.calls.log[0][0] === 'play 转封装失败:' && g.calls.log[0][1] === 'v.mp4' && g.calls.log[0][2] === 'boom' && g.calls.forgotSub.length === 0 && g.calls.forgetAudio === 0 && g.calls.touch.length === 0 && g.calls.serve === null && g.calls.resRemoved === 1, 'play: ensurePlayable 抛一般异常 -> 日志 play 转封装失败: rel msg + 500 {error, ffmpeg}, 不 touch 不 serve, finally 清理监听');
  /* T-20261230-16 (M-11): 阻塞路径失败/取消记录不再 finally 立即删, 按 TTL 保留并写入原因 (与后台路径一致) */
  {
    const mFail = new Map();
    const gF = mkPlay({ playJobs: mFail, ensureErr: Object.assign(new Error('boom'), { status: 500 }), query: '?rel=v.mp4', jt: { key: 'KFAIL', out: 'X' } });
    await gF.run();
    const recF = mFail.get('KFAIL');
    ok(!!recF && recF.error === 'boom' && typeof recF.failedAt === 'number' && recF.cancelled === '', 'M-11 play: 阻塞路径失败后自建记录保留并写入 error/failedAt (TTL 后淘汰)', JSON.stringify(recF));
    const mCanc = new Map();
    const gC = mkPlay({ playJobs: mCanc, query: '?rel=v.mp4', jt: { key: 'KCANC', out: 'X' }, onEnsure: async (jopt) => {
      jopt.job.cancelled = '你在网页取消了这次的转封装';
      throw new Error('你在网页取消了这次的转封装');
    } });
    await gC.run();
    const recC = mCanc.get('KCANC');
    ok(!!recC && recC.cancelled === '你在网页取消了这次的转封装' && recC.error === '', 'M-11 play: 阻塞路径取消后记录保留 cancelled 原因 (不写 error), 供后续状态/取消查询', JSON.stringify(recC));
  }
  g = mkPlay({ ensureErr: Object.assign(new Error(''), { status: 501 }), ff: '' });
  r = await g.run();
  ok(r === 'json' && g.calls.json[0][0] === 501 && g.calls.json[0][1].error === '转封装失败' && g.calls.json[0][1].ffmpeg === false, 'play: ensurePlayable 抛 status 501 且空 message -> 501 转封装失败, ffmpeg false');
  g = mkPlay({ ensureErr: new Error('Stream map matches no streams') });
  await g.run();
  ok(g.calls.forgotSub.length === 1 && g.calls.forgotSub[0][0] === 'C:\\media\\v.mp4' && g.calls.forgetAudio === 1 && g.calls.forgotAudio[0][0] === 'C:\\media\\v.mp4' && g.calls.json[0][0] === 500, 'play: 异常消息命中 matches no streams -> forgetSubInfo 与 forgetAudioInfo 一起作废探针缓存');
  g = mkPlay({ ensureErr: new Error('does not contain any stream') });
  await g.run();
  ok(g.calls.forgotSub.length === 1 && g.calls.forgetAudio === 1, 'play: does not contain any stream 同样触发两个 forget');

  const refErr = Object.assign(new Error('cap full'), { refused: 'cap', status: 507, needBytes: 1000, capLimit: 500, playBytes: 200 });
  g = mkPlay({ ensureErr: refErr, reason: { videoBad: false }, query: '?rel=v.mp4' });
  r = await g.run();
  let j = g.out();
  ok(r === 'json' && g.calls.json[0][0] === 507 && j.rel === 'v.mp4' && j.audioIdx === 0 && j.ready === false && j.converting === false && j.kind === 'remux' && j.refused === true && j.refuseReason === 'cap' && j.error === 'cap full' && j.needBytes === 1000 && j.capLimit === 500 && j.playBytes === 200 && g.calls.reason[2].length === 0 && g.calls.reason[3] === 0 && g.calls.touch.length === 0 && g.calls.serve === null, 'play: ensurePlayable 抛 refused (非 force 且 reason.videoBad 假) -> 507 拒绝卡 kind remux, playReason 收空 audios 与 audioIdx, 不 touch/serve');
  g = mkPlay({ ensureErr: Object.assign(new Error('cap'), { refused: 'cap' }), reason: { videoBad: true } });
  r = await g.run();
  ok(g.calls.json[0][0] === 507 && g.out().kind === 'transcode' && g.out().refuseReason === 'cap', 'play: refused 且 reason.videoBad 真 -> 默认 507 且 kind transcode');
  g = mkPlay({ ensureErr: Object.assign(new Error('late'), { refused: 'disk', status: 509 }), force: true, reason: { videoBad: false }, query: '?rel=v.mp4&force=1' });
  await g.run();
  ok(g.calls.json[0][0] === 509 && g.out().kind === 'transcode' && g.out().refuseReason === 'disk', 'play: force=1 时 refused 卡即使 videoBad 假也标 kind transcode, status 取 e.status');
  g = mkPlay({ ensureErr: Object.assign(new Error('r'), { refused: 'cap' }), reasonThrows: true });
  await g.run();
  ok(g.calls.json[0][0] === 507 && g.out().kind === 'transcode', 'play: refused 卡内 playReason 抛错被吞, kind 保持 transcode');
  g = mkPlay({ ensureErr: Object.assign(new Error('does not contain any stream'), { refused: 'cap' }) });
  await g.run();
  ok(g.calls.forgotSub.length === 1 && g.calls.forgetAudio === 1 && g.calls.json[0][0] === 507 && g.out().refused === true, 'play: 异常消息命中流缺失且 refused -> 先 forget 两个缓存再回拒绝卡');

  g = mkPlay({ touchErr: Object.assign(new Error('late cap'), { refused: 'cap', status: 508, needBytes: 11, capLimit: 22, playBytes: 33 }), audioIdx: 4, query: '?rel=v.mp4' });
  r = await g.run();
  j = g.out();
  ok(r === 'json' && g.calls.json[0][0] === 508 && j.rel === 'v.mp4' && j.audioIdx === 4 && j.ready === false && j.converting === false && j.refused === true && j.refuseReason === 'cap' && j.error === 'late cap' && j.needBytes === 11 && j.capLimit === 22 && j.playBytes === 33 && j.kind === undefined, 'play: touchPlayCache 抛 refused -> 外层 catch 用已提升的 rel/audioIdx 回 508 拒绝卡 (无 kind 字段)');
  g = mkPlay({ touchErr: new Error('touch broken') });
  let thrown = null;
  try { await g.run(); } catch (e) { thrown = e; }
  ok(thrown && thrown.message === 'touch broken' && g.calls.json.length === 0 && g.calls.err.length === 0, 'play: 外层 catch 非 refused 异常原样重抛');
}

/* ---------- 4h. /file route ---------- */
{
  ok(fileRoute.path === '/file' && fileRoute.methods.join(',') === 'GET,HEAD' && fileRoute.auth === 'content' && fileRoute.perm === null &&
    fileRoute.onMethodMismatch === undefined, 'file: /file GET/HEAD, auth content, 未声明 onMethodMismatch (非 GET/HEAD 落到全局方法闸 405)');
  const ft = createRouteTable([fileRoute]);
  ok(ft.resolve('/file', 'GET') === fileRoute && ft.resolve('/file', 'HEAD') === fileRoute && ft.resolve('/file', 'POST') === null && ft.resolve('/file', 'DELETE') === null, 'file: 表中仅 /file 的 GET/HEAD 命中, POST/DELETE 不命中');
  function mkFile(opt) {
    const o = opt || {};
    const calls = { err: [], resolve: null, serve: null };
    const req = o.req || { headers: {} }, res = o.res || {};
    const ctx = {
      req, res, u: new URL('http://x/file' + (o.query || '')), user: o.user === undefined ? null : o.user,
      resolvePath: (rel, usr) => { calls.resolve = [rel, usr]; return o.abs === undefined ? 'C:\\media\\v.mp4' : o.abs; },
      sendError: (r, status, msg) => { calls.err.push([status, msg]); return 'err'; },
      serveRaw: (rq, rs, abs, dl) => { calls.serve = [rq, rs, abs, dl]; return o.serveRet === undefined ? 'served' : o.serveRet; },
    };
    return { calls, req, res, run: () => fileRoute.handler(ctx) };
  }
  let g = mkFile({ abs: null, query: '?rel=secret' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 404 && g.calls.err[0][1] === '这个文件不在列表里,或路径越界' && g.calls.resolve[0] === 'secret' && g.calls.serve === null, 'file: resolvePath 失败 -> 404 原文件夹文案, 不 serveRaw');
  g = mkFile({ query: '?rel=dir%2Fv.mp4', user: 'alice' });
  const r = await g.run();
  ok(r === 'served' && g.calls.resolve[0] === 'dir/v.mp4' && g.calls.resolve[1] === 'alice' && g.calls.serve[0] === g.req && g.calls.serve[1] === g.res && g.calls.serve[2] === 'C:\\media\\v.mp4' && g.calls.serve[3] === false && g.calls.err.length === 0, 'file: rel/user 透传 resolvePath, serveRaw(req,res,abs, download===1 false) 并返回其结果');
  g = mkFile({ query: '?download=1', serveRet: 'sent' });
  ok(await g.run() === 'sent' && g.calls.serve[3] === true, 'file: download=1 -> serveRaw 第四参 true, 透传返回值');
  g = mkFile({ query: '?download=2' });
  await g.run();
  ok(g.calls.serve[3] === false, 'file: download 非 1 -> 非下载模式');
}

/* ---------- 4i. /api/thumbcache POST route ---------- */
{
  ok(thumbcachePostRoute.path === '/api/thumbcache' && thumbcachePostRoute.methods.join(',') === 'POST' && thumbcachePostRoute.auth === 'content' && thumbcachePostRoute.perm === null &&
    thumbcachePostRoute.onMethodMismatch === undefined, 'thumbcache-post: POST, auth content, 未声明 onMethodMismatch (GET/HEAD 归 thumbcache GET 路由, 其他方法由全局 405 例外)');
  const both = createRouteTable([thumbcacheRoute, thumbcachePostRoute]);
  ok(both.resolve('/api/thumbcache', 'GET') === thumbcacheRoute && both.resolve('/api/thumbcache', 'HEAD') === thumbcacheRoute && both.resolve('/api/thumbcache', 'POST') === thumbcachePostRoute && both.resolve('/api/thumbcache', 'DELETE') === null, 'thumbcache: 同路径 GET/HEAD 命中 GET 路由, POST 命中 POST 路由, DELETE 不命中');

  const cloneTP = (x) => JSON.parse(JSON.stringify(x));
  const DEF_TCFG = { dir: 'C:\\cache', videoSecond: 3, auto: { img: { on: false, unit: 'month', value: 1 }, vid: { on: true, unit: 'day', value: 3 }, sub: { on: false, unit: 'month', value: 1 }, play: { on: false, unit: 'month', value: 1 } }, browseSource: 'thumb', maxSourceMB: 10, imageEngine: 'auto', thumbFormat: 'jpg', sharpPath: '', capMode: 'auto', capCeil: 10, capRatio: 20, capFixed: 5, prevDir: '' };
  function mkTP(opt) {
    const o = opt || {};
    const calls = { err: [], json: [], perm: [], read: 0, audit: [], getCfg: 0, update: 0, clear: [], stat: [], log: [], bcast: [], mkdir: null, access: null, exists: [], normPath: [], dirHasCache: [], invCache: 0, invPrev: 0, spawn: null, unref: 0, collect: null, copyBytes: null, start: null, clean: [], anyAuto: [], capState: 0, clamp: [], clearFail: 0, purge: [], thumbMax: 0, thumbInfo: 0, resetLegacy: 0, resetSharp: 0, inspect: null, load: [], samePath: [], sharpActive: 0, cfgErr: null, isSharpLike: 0 };
    const state = {
      cfg: cloneTP(o.cfg || DEF_TCFG),
      prevJob: o.prevJob === undefined ? null : cloneTP(o.prevJob),
      prevMoveReserved: Boolean(o.prevReserved),
      sharpMod: o.sharpMod === undefined ? null : o.sharpMod,
      sharpSource: o.sharpSource || '',
      sharpLoadedFrom: o.sharpLoadedFrom || '',
    };
    const req = o.req || { headers: {} }, res = {};
    const ctx = {
      req, res,
      requireAdmin: (r) => ({ ok: o.admOk === undefined ? true : Boolean(o.admOk) }),
      sendError: (r, status, msg, code) => { calls.err.push([status, msg, code]); return 'err'; },
      sendJson: (r, status, obj) => { calls.json.push([status, cloneTP(obj)]); return 'json'; },
      admPerm: (r, key) => { calls.perm.push(key); return o.perms ? Boolean(o.perms[key]) : false; },
      readJsonBody: async () => { calls.read++; if (o.bodyErr) throw new Error(o.bodyErr); return o.body === undefined ? {} : o.body; },
      auditToolPath: (...a) => { calls.audit.push(a); },
      getThumbCfg: () => { calls.getCfg++; return cloneTP(state.cfg); },
      updateThumbCfg: async (fn) => {
        calls.update++;
        if (o.updateErr) throw o.updateErr;
        if (o.updateSkipAll) return { skipped: true, next: cloneTP(state.cfg) };
        const d = cloneTP(state.cfg);
        const r = fn(d);
        const skipped = Boolean(r && r.skip);
        if (!skipped) state.cfg = d;
        return { skipped, before: cloneTP(state.cfg), next: cloneTP(d) };
      },
      getThumbPostRuntime: () => ({ prevJob: state.prevJob, prevMoveReserved: state.prevMoveReserved, sharpMod: state.sharpMod, sharpLoadedFrom: state.sharpLoadedFrom, sharpSource: state.sharpSource }),
      setPrevMoveReserved: (v) => { state.prevMoveReserved = Boolean(v); },
      setSharpSource: (v) => { state.sharpSource = v; },
      setPrevJobError: (msg) => { if (state.prevJob) { state.prevJob.state = 'error'; state.prevJob.error = msg; } },
      cacheDir: () => state.cfg.dir || 'C:\\default',
      prevSafe: () => (o.prevDir === undefined ? state.cfg.prevDir || '' : o.prevDir),
      clearCache: async (dir, scope) => { calls.clear.push([dir, scope]); return o.clearRes || { removed: 3, freed: 2048, removedMeta: 1, removedTmp: 2, removedPlay: 0 }; },
      CLEAR_SCOPES: new Set(['all', 'image', 'cover', 'sub', 'play', 'video']),
      cacheStatCached: async (dir) => { calls.stat.push(dir); return o.st || { files: 5, bytes: 50 }; },
      fmtBytes: (n) => 'FMT(' + n + ')',
      log: (...a) => { calls.log.push(a); },
      broadcastInvalidate: (keys) => { calls.bcast.push(keys); },
      indexStat: () => ({ size: 9, mtime: 8 }),
      fsp: {
        mkdir: async (p, opt2) => { calls.mkdir = [p, opt2]; if (o.mkdirErr) throw new Error('mkdir fail'); },
        access: async (p, mode) => { calls.access = [p, mode]; if (o.accessErr) throw new Error('access fail'); },
      },
      fs: { constants: { W_OK: 2 }, existsSync: (d) => { calls.exists.push(d); return o.exists === undefined ? true : o.exists; } },
      path,
      normalizePathKey: (p) => { calls.normPath.push(p); return String(p || '').toLowerCase(); },
      DEFAULT_CACHE_DIR: 'C:\\default',
      dirHasCache: async (d) => { calls.dirHasCache.push(d); return o.hasCache === undefined ? true : o.hasCache; },
      invalidateCacheStat: () => { calls.invCache++; },
      invalidatePrevStat: () => { calls.invPrev++; },
      isLocalPageRequest: () => (o.isLocal === undefined ? true : o.isLocal),
      spawn: (...a) => { calls.spawn = a; if (o.spawnErr) throw new Error('spawn fail'); return { unref: () => { calls.unref++; } }; },
      collectPrevFiles: async (dir) => { calls.collect = dir; if (o.collectErr) throw new Error('collect fail'); return o.list || ['f1', 'f2']; },
      cacheFreeBytes: () => (o.free === undefined ? 1000000 : o.free),
      prevCopyBytes: async (list) => { calls.copyBytes = list; return o.need === undefined ? 500 : o.need; },
      startPrevMove: (list) => {
        calls.start = list;
        if (o.onStart) o.onStart(state);
        return o.rejectStart ? Promise.reject(new Error('movefail')) : Promise.resolve();
      },
      AUTO_KEYS: ['img', 'vid', 'sub', 'play'],
      AUTO_LABELS: { img: '图片', vid: '视频封面', sub: '字幕', play: '转封装' },
      anyAutoOn: (auto) => { calls.anyAuto.push(cloneTP(auto)); return o.autoOn === undefined ? true : o.autoOn; },
      cleanOldThumbs: (reason) => { calls.clean.push(reason); return Promise.resolve(); },
      CAP_MODES: new Set(['unlimited', 'auto', 'manual']),
      readCapState: () => { calls.capState++; return o.cap || { mode: 'auto', limit: 12345, freeMissing: false, freeGB: 7 }; },
      PLAY_CACHE_MAX: o.playMax || 0,
      clampInt: (v, min, max, d) => { calls.clamp.push([v, min, max, d]); const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : d; },
      clearThumbFailures: () => { calls.clearFail++; },
      purgeVideoThumbs: async (reason) => { calls.purge.push(reason); return o.purgeRes || { removed: 4, freed: 400 }; },
      BROWSE_SOURCES: new Set(['thumb', 'auto', 'original']),
      SOURCE_MAX_MB_MIN: 1, SOURCE_MAX_MB_MAX: 200,
      thumbSourceMaxMB: () => { calls.thumbMax++; return o.thumbMaxVal === undefined ? 50 : o.thumbMaxVal; },
      IMAGE_ENGINES: new Set(['auto', 'sharp', 'legacy']),
      imageThumbsInfo: () => { calls.thumbInfo++; return o.thumbInfoVal || { engine: 'sharp' }; },
      resetLegacyUsable: () => { calls.resetLegacy++; },
      THUMB_FORMATS: new Set(['jpg', 'webp']),
      resetSharp: () => { calls.resetSharp++; return o.resetRes || { engine: 'sharp', sharpActive: 'C:\\sharp\\active', sharpVersion: '0.33', sharpSource: 'pin', sharpError: 'none' }; },
      inspectSharpCandidate: (raw, src) => { calls.inspect = [raw, src]; return o.ins || { ok: true, canonical: 'C:\\bin\\sharp', entry: 'C:\\bin\\sharp\\entry' }; },
      samePath: (a, b) => { calls.samePath.push([a, b]); if (o.samePathFn) return o.samePathFn(a, b); return String(a || '').toLowerCase() === String(b || '').toLowerCase(); },
      loadSharpFrom: (p, src) => { calls.load.push([p, src]); if (o.loadErr) throw new Error(o.loadErr); return o.loaded || { mod: { ok: true }, from: 'manual:' + p }; },
      isSharpLike: (mod) => { calls.isSharpLike++; return o.sharpLike === undefined ? true : o.sharpLike; },
      sharpActivePath: () => { calls.sharpActive++; return o.sharpActive === undefined ? 'C:\\sharp\\active' : o.sharpActive; },
      sendCfgSaveError: (r, e) => { calls.cfgErr = e; return 'cfgErr'; },
    };
    const out = () => (calls.json.length ? calls.json[calls.json.length - 1][1] : null);
    return { calls, state, out, run: () => thumbcachePostRoute.handler(ctx) };
  }

  let g = mkTP({ admOk: false });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)' && g.calls.perm.length === 0 && g.calls.read === 0, 'thumbcache-post: requireAdmin 失败 -> 403 原文案, 不查权限不读 body');
  g = mkTP({ perms: {} });
  ok(await g.run() === 'err' && g.calls.perm.join(',') === 'cache,sharpPath' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '未开放[缓存与清理]操作权限' && g.calls.read === 0 && g.calls.getCfg === 0, 'thumbcache-post: cache/sharpPath 权限皆无 -> 403 未开放[缓存与清理]操作权限, 不读 body');
  g = mkTP({ perms: { cache: true }, bodyErr: 'bad json' });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'bad json' && g.calls.getCfg === 0, 'thumbcache-post: readJsonBody 失败 -> 400 e.message');
  g = mkTP({ perms: { cache: true }, body: { action: 'clear', scope: 'image' } });
  let j = (await g.run(), g.out());
  ok(g.calls.clear.length === 1 && g.calls.clear[0][0] === 'C:\\cache' && g.calls.clear[0][1] === 'image' && g.calls.stat[0] === 'C:\\cache' && g.calls.log[0][0] === '已清空图片封面缓存:C:\\cache(3 个 / FMT(2048);另删配对 .meta 1 个 / 半成品 2 个)' && g.calls.bcast[0][0] === 'thumb' && g.calls.json[0][0] === 200 && j.removed === 3 && j.freed === 2048 && j.scope === 'image' && j.clearedDir === 'C:\\cache' && j.removedMeta === 1 && j.removedTmp === 2 && j.removedPlay === 0 && j.files === 5 && j.size === 9, 'thumbcache-post: clear image -> clearCache(dir,image), 清后重新统计, 日志与 broadcastInvalidate thumb, 200 汇总字段含 st/indexStat');
  g = mkTP({ perms: { cache: true }, body: { action: 'clear', dir: 'C:\\evil', scope: 'all' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个目录不是缓存目录, 不能从这里清' && g.calls.clear.length === 0, 'thumbcache-post: clear 显式 dir 不在 [当前缓存, 旧位置] -> 400 不能从这里清');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', body: { action: 'clear', dir: 'C:\\prev' } });
  await g.run();
  ok(g.calls.clear.length === 1 && g.calls.clear[0][0] === 'C:\\prev' && g.calls.clear[0][1] === 'all' && g.calls.json[0][1].scope === 'all', 'thumbcache-post: clear 显式 dir 等于 prevSafe 允许, scope 默认 all');
  g = mkTP({ perms: { cache: true }, body: { action: 'clear', scope: 'bogus' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'scope 只能是 all / image / cover / sub / play / video' && g.calls.clear.length === 0, 'thumbcache-post: clear scope 非法 -> 400 原文案');

  g = mkTP({ perms: { cache: true }, body: { action: 'setDir', dir: 'D:\\new' }, hasCache: true });
  j = (await g.run(), g.out());
  ok(g.calls.mkdir[0] === 'D:\\new' && g.calls.mkdir[1].recursive === true && g.calls.access[0] === 'D:\\new' && g.calls.access[1] === 2 && g.calls.update === 1 && g.calls.invCache === 1 && g.calls.invPrev === 1 && g.calls.stat[0] === 'D:\\new' && g.calls.log[0][0] === '缩略图缓存目录已改为:D:\\new(旧位置 C:\\cache 的缓存还在, 已提示用户)' && j.dir === 'D:\\new' && j.effectiveDir === 'D:\\new' && j.prevDir === 'C:\\cache' && j.files === 5, 'thumbcache-post: setDir 新目录 -> mkdir recursive + access W_OK, updater 记旧位置 prevDir=C:\\cache, 双 invalidate, 重新统计, 日志与 200 字段');
  g = mkTP({ perms: { cache: true }, cfg: Object.assign({}, DEF_TCFG, { dir: '', prevDir: '' }), body: { action: 'setDir', dir: '' } });
  j = (await g.run(), g.out());
  ok(g.calls.update === 1 && j.dir === '' && j.effectiveDir === 'C:\\default' && j.prevDir === '' && g.calls.log[0][0] === '缩略图缓存目录已改为:C:\\default', 'thumbcache-post: setDir 空串且当前即默认 -> 回落默认目录, 无旧位置日志后缀');
  g = mkTP({ perms: { cache: true }, body: { action: 'setDir', dir: 'D:\\new' }, accessErr: true });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个文件夹不能用:access fail' && g.calls.update === 0, 'thumbcache-post: setDir access 失败 -> 400 这个文件夹不能用:<msg>, 不更新配置');
  g = mkTP({ perms: { cache: true }, body: { action: 'setDir', dir: 'D:\\new' }, updateSkipAll: true });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 409 && g.calls.err[0][1] === '缓存目录正在被并发修改, 请重试' && g.calls.update === 4, 'thumbcache-post: setDir updater 持续 skip -> 重试 4 次后 409 并发修改文案');

  g = mkTP({ perms: { cache: true }, prevJob: { state: 'running' }, prevDir: 'C:\\prev', body: { action: 'prevClear' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 409 && g.calls.err[0][1] === '正在搬运, 等这一趟结束再操作' && g.calls.clear.length === 0, 'thumbcache-post: prevClear 搬运中 -> 409');
  g = mkTP({ perms: { cache: true }, prevDir: '', body: { action: 'prevClear' } });
  j = (await g.run(), g.out());
  ok(g.calls.json[0][0] === 200 && j.removed === 0 && j.freed === 0 && j.prevDir === '' && j.skipped === true && g.calls.clear.length === 0 && g.calls.update === 1, 'thumbcache-post: prevClear 无旧位置 -> update prevDir 空并回 200 skipped:true');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', body: { action: 'prevClear' }, cfg: Object.assign({}, DEF_TCFG, { prevDir: 'C:\\prev' }) });
  j = (await g.run(), g.out());
  ok(g.calls.clear.length === 1 && g.calls.clear[0][0] === 'C:\\prev' && g.calls.clear[0][1] === 'all' && g.calls.invPrev === 1 && g.calls.log[0][0] === '已删除旧位置的缓存:C:\\prev(3 个 / FMT(2048))' && j.removed === 3 && j.freed === 2048 && j.prevDir === '', 'thumbcache-post: prevClear 有旧位置 -> clearCache(prev,all), 清 prevDir 登记, invalidatePrevStat, 日志与 200');

  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', isLocal: false, body: { action: 'prevOpen' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '打开文件夹只能通过服务器本机管理通道操作' && g.calls.spawn === null, 'thumbcache-post: prevOpen 非本机页 -> 403');
  g = mkTP({ perms: { cache: true }, prevDir: '', body: { action: 'prevOpen' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '旧位置已经没有了', 'thumbcache-post: prevOpen 无旧位置 -> 400');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', exists: false, body: { action: 'prevOpen' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个文件夹已经不存在了' && g.calls.spawn === null, 'thumbcache-post: prevOpen 目录不存在 -> 400');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', body: { action: 'prevOpen' } });
  j = (await g.run(), g.out());
  ok(g.calls.spawn[0] === 'explorer' && g.calls.spawn[1][0] === 'C:\\prev' && g.calls.spawn[2].detached === true && g.calls.spawn[2].stdio === 'ignore' && g.calls.unref === 1 && j.dir === 'C:\\prev', 'thumbcache-post: prevOpen 成功 spawn explorer detached ignore 并 unref, 200 {dir}');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', spawnErr: true, body: { action: 'prevOpen' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 500 && g.calls.err[0][1] === '打不开: spawn fail', 'thumbcache-post: prevOpen spawn 抛错 -> 500 打不开:<msg>');

  g = mkTP({ perms: { cache: true }, prevDir: '', body: { action: 'prevMove' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '旧位置已经没有了' && g.calls.err[0][2] === 'prev_move_no_source', 'thumbcache-post: prevMove 无旧位置 -> 400 code=prev_move_no_source');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', prevReserved: true, body: { action: 'prevMove' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 409 && g.calls.err[0][1] === '已经在搬了, 等这一趟结束' && g.calls.err[0][2] === 'prev_move_busy' && g.calls.collect === null, 'thumbcache-post: prevMove prevMoveReserved -> 409 code=prev_move_busy');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', free: 100, need: 500, body: { action: 'prevMove' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '目标盘可用空间不够(需要 FMT(500), 只有 FMT(100)), 先清理或换更大的盘' && g.calls.err[0][2] === 'prev_move_no_space' && g.state.prevMoveReserved === false && g.calls.start === null, 'thumbcache-post: prevMove 空间前检不足 -> 400 原文案 code=prev_move_no_space, 释放 prevMoveReserved 不启动搬运');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', collectErr: true, body: { action: 'prevMove' } });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr && g.calls.cfgErr.message === 'collect fail' && g.state.prevMoveReserved === false && g.calls.start === null, 'thumbcache-post: prevMove collectPrevFiles 抛错 -> 释放 reserved 后交 sendCfgSaveError');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', onStart: (state) => { state.prevJob = { id: 'mj', state: 'running' }; }, body: { action: 'prevMove' } });
  j = (await g.run(), g.out());
  ok(g.calls.collect === 'C:\\prev' && g.calls.copyBytes.join(',') === 'f1,f2' && g.calls.start.join(',') === 'f1,f2' && g.state.prevMoveReserved === false && j.job.id === 'mj' && j.job.state === 'running', 'thumbcache-post: prevMove 成功 -> collect/prevCopyBytes/startPrevMove(list), 不 await 立即 200 {job: start 后最新 prevJob}');
  g = mkTP({ perms: { cache: true }, prevDir: 'C:\\prev', free: null, rejectStart: true, onStart: (state) => { state.prevJob = { id: 'mj', state: 'running' }; }, body: { action: 'prevMove' } });
  j = (await g.run(), g.out());
  await new Promise((res2) => setImmediate(res2));
  ok(j.job.id === 'mj' && g.calls.copyBytes === null && g.state.prevJob.state === 'error' && g.state.prevJob.error === 'movefail' && g.calls.log.length === 1 && g.calls.log[0][0] === '上一个缓存位置搬运失败:' && g.calls.log[0][1] === 'movefail', 'thumbcache-post: prevMove free=null 跳过容量计算; 搬运 Promise reject 后置 prevJob error 并记失败日志');

  g = mkTP({ perms: { cache: true }, body: { action: 'auto', auto: { img: { on: true, value: 2 } } } });
  j = (await g.run(), g.out());
  ok(g.state.cfg.auto.img.on === true && g.state.cfg.auto.img.value === 2 && g.state.cfg.auto.img.unit === 'month' && g.state.cfg.auto.vid.on === true && g.calls.log[0][0] === '自动清理缓存:开(图片 2 个月, 视频封面 3 天)' && g.calls.clean.join(',') === '刚开启' && j.auto.img.on === true, 'thumbcache-post: auto 逐类逐字段 patch (未带字段继承), 日志列出开启类别, anyAutoOn 真触发 cleanOldThumbs(刚开启), 200 auto/lastClean');
  g = mkTP({ perms: { cache: true }, autoOn: false, body: { action: 'auto', auto: { img: { on: false } } } });
  j = (await g.run(), g.out());
  ok(g.calls.log[0][0] === '自动清理缓存:关(四类全关)' && g.calls.clean.length === 0 && g.state.cfg.auto.img.on === false, 'thumbcache-post: auto 四类全关 -> 日志 关(四类全关), 不触发 cleanOldThumbs');

  g = mkTP({ perms: { cache: true }, body: { action: 'cap', capMode: 'bogus' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'capMode 只能是 unlimited / auto / manual' && g.calls.update === 0, 'thumbcache-post: cap 非法 capMode -> 400 原文案不更新');
  g = mkTP({ perms: { cache: true }, playMax: 100, cap: { mode: 'manual', limit: 8192, freeMissing: true, freeGB: 11 }, body: { action: 'cap', capMode: 'manual', capCeil: 20, capRatio: 25, capFixed: 8 } });
  j = (await g.run(), g.out());
  ok(j.capMode === 'manual' && j.capCeil === 20 && j.capRatio === 25 && j.capFixed === 8 && j.capLimit === 8192 && j.capModeEffective === 'manual' && j.capFreeMissing === true && j.capFreeGB === 11 && j.envLocked === true && g.calls.log[0][0] === '视频缓存上限:模式 manual, 生效值 FMT(8192)(最大值 20 GB / 比例 25% / 手动 8 GB)', 'thumbcache-post: cap 写入四项并回读生效上限/模式/缺空间/GB/envLocked, 日志格式正确');

  g = mkTP({ perms: { cache: true }, body: { action: 'video', seconds: '5' } });
  j = (await g.run(), g.out());
  ok(g.calls.clamp[0].join(',') === '5,0,3600,3' && g.calls.clearFail === 1 && g.calls.purge.join(',') === '秒数 3 -> 5' && g.calls.log[0][0] === '视频缩略图改为取第 5 秒的画面' && j.videoSecond === 5 && j.changed === true && j.purged === 4 && j.purgedBytes === 400, 'thumbcache-post: video 秒数变化 -> clampInt(5,0,3600,3), clearThumbFailures, purgeVideoThumbs 日志原因, 200 字段');
  g = mkTP({ perms: { cache: true }, body: { action: 'video' } });
  j = (await g.run(), g.out());
  ok(g.calls.purge.length === 0 && g.calls.log[0][0] === '视频缩略图改为取第 3 秒的画面(没变化)' && j.changed === false && j.videoSecond === 3 && g.calls.clearFail === 1, 'thumbcache-post: video 缺省秒数不变 -> 不 purge, 日志含 (没变化)');

  g = mkTP({ perms: { cache: true }, body: { action: 'browse', source: 'nope' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'source 只能是 thumb / auto / original' && g.calls.update === 0, 'thumbcache-post: browse 非法 source -> 400');
  g = mkTP({ perms: { cache: true }, body: { action: 'browse', maxSourceMB: 'NaN' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'maxSourceMB 必须是数字' && g.calls.update === 0, 'thumbcache-post: browse 非数字 maxSourceMB -> 400');
  const prevEnv = process.env.THUMB_SOURCE_MAX_MB;
  process.env.THUMB_SOURCE_MAX_MB = '10';
  g = mkTP({ perms: { cache: true }, body: { action: 'browse', source: 'auto', maxSourceMB: '2.5' } });
  j = (await g.run(), g.out());
  ok(g.calls.clamp[0].join(',') === '2.5,1,200,10' && g.state.cfg.browseSource === 'auto' && g.state.cfg.maxSourceMB === 2 && g.calls.log[0][0] === '浏览图源:auto(超过 50MB 的图片才用缩略图)' && j.source === 'auto' && j.maxSourceMB === 50 && j.maxSourceMBFromCfg === 2 && j.envLocked === true && j.changed === true, 'thumbcache-post: browse 修改 source 与 maxSourceMB (clampInt 1..200 默认 10), 返回生效值/配置值/envLocked (环境变量接管时 true)');
  if (prevEnv === undefined) delete process.env.THUMB_SOURCE_MAX_MB; else process.env.THUMB_SOURCE_MAX_MB = prevEnv;
  g = mkTP({ perms: { cache: true }, body: { action: 'browse' } });
  j = (await g.run(), g.out());
  ok(j.changed === false && g.calls.log[0][0] === '浏览图源:thumb(没变化)', 'thumbcache-post: browse 未带字段 -> changed false 日志含 (没变化)');

  g = mkTP({ perms: { cache: true }, body: { action: 'engine', engine: 'bogus' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'engine 只能是 auto / sharp / legacy' && g.calls.update === 0, 'thumbcache-post: engine 非法 -> 400');
  g = mkTP({ perms: { cache: true }, thumbInfoVal: { engine: 'legacy' }, body: { action: 'engine', engine: 'legacy' } });
  j = (await g.run(), g.out());
  ok(g.calls.clearFail === 1 && g.calls.resetLegacy === 1 && g.calls.log[0][0] === '图片缩略图引擎:legacy(实际生效:legacy)' && j.configured === 'legacy' && j.applied === 'legacy' && j.changed === true, 'thumbcache-post: engine 变更 -> clearThumbFailures + resetLegacyUsable + 日志与 200');
  g = mkTP({ perms: { cache: true }, body: { action: 'engine', engine: 'auto' } });
  j = (await g.run(), g.out());
  ok(j.changed === false && g.calls.clearFail === 0 && g.calls.resetLegacy === 0, 'thumbcache-post: engine 未变 -> 不清失败记录不 reset');

  g = mkTP({ perms: { cache: true }, body: { action: 'format', format: 'png' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'format 只能是 jpg / webp', 'thumbcache-post: format 非法 -> 400');
  g = mkTP({ perms: { cache: true }, body: { action: 'format', format: 'webp' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'webp 需要 sharp;当前 sharp 不可用, 缩略图只能生成 jpg' && g.calls.update === 0, 'thumbcache-post: format=webp 且 sharpMod 空 -> 400 原文案');
  g = mkTP({ perms: { cache: true }, sharpMod: { ok: true }, body: { action: 'format', format: 'webp' } });
  j = (await g.run(), g.out());
  ok(g.state.cfg.thumbFormat === 'webp' && g.calls.clearFail === 1 && j.format === 'webp' && j.changed === true && g.calls.log[0][0] === '图片缩略图输出格式:webp', 'thumbcache-post: format=webp sharp 可用 -> 写配置/清失败记录/200');

  g = mkTP({ perms: { cache: true }, body: { action: 'unknown' } });
  ok(await g.run() === 'err' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === 'action 只能是 clear / setDir / prevClear / prevOpen / prevMove / auto / video / browse / engine / format / sharp', 'thumbcache-post: 未知 action -> 400 原文案');
  g = mkTP({ perms: { cache: true }, body: { action: 'cap' }, updateErr: new Error('disk gone') });
  ok(await g.run() === 'cfgErr' && g.calls.cfgErr.message === 'disk gone', 'thumbcache-post: 动作内 updateThumbCfg 抛错 -> sendCfgSaveError');

  g = mkTP({ perms: { cache: true }, body: { action: 'sharp', path: 'C:\\x\\sharp' }, sharpMod: null });
  ok(await g.run() === 'err' && g.calls.audit.length === 1 && g.calls.audit[0][1] === 'sharp.path' && g.calls.audit[0][2] === 'C:\\x\\sharp' && g.calls.audit[0][3] === false && g.calls.audit[0][4] === 403 && g.calls.audit[0][5] === 'perm-denied' && g.calls.err[0][0] === 403 && g.calls.err[0][1] === '当前账号没有[Sharp 路径]操作权限, 请联系管理员开放' && g.calls.read === 1 && g.calls.getCfg === 0, 'thumbcache-post: action=sharp 但无 sharpPath 权限 -> 审计 perm-denied + 403 Sharp 路径文案, 不读配置');
  g = mkTP({ perms: { sharpPath: true }, body: { action: 'sharp', path: '' } });
  j = (await g.run(), g.out());
  ok(g.state.cfg.sharpPath === '' && g.calls.resetSharp === 1 && g.calls.log[0][0] === 'sharp 路径已清空,自动探测结果:0.33 来自 pin' && g.calls.audit[0][2] === '(auto)' && g.calls.audit[0][3] === true && g.calls.audit[0][4] === 200 && j.sharpPath === '' && j.active === 'C:\\sharp\\active' && j.engine === 'sharp' && j.auto === true, 'thumbcache-post: sharp 空 path -> 清配置/resetSharp/自动探测日志/审计 (auto)/200');
  g = mkTP({ perms: { sharpPath: true }, body: { action: 'sharp', path: 'C:\\bad' }, ins: { ok: false, reason: 'not candidate' } });
  ok(await g.run() === 'err' && g.calls.audit[0][2] === 'C:\\bad' && g.calls.audit[0][3] === false && g.calls.audit[0][4] === 400 && g.calls.audit[0][5] === 'not candidate' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个路径用不了:not candidate' && g.calls.update === 0, 'thumbcache-post: sharp inspectSharpCandidate 失败 -> 审计 raw false400 reason + 400 这个路径用不了:<reason>');
  g = mkTP({ perms: { sharpPath: true }, body: { action: 'sharp', path: 'C:\\bin\\sharp' }, cfg: Object.assign({}, DEF_TCFG, { sharpPath: 'C:\\bin\\sharp' }), sharpMod: { ok: true }, sharpLoadedFrom: 'C:\\bin\\sharp\\entry', sharpSource: 'pin', ins: { ok: true, canonical: 'C:\\bin\\sharp', entry: 'C:\\bin\\sharp\\entry' } });
  j = (await g.run(), g.out());
  ok(g.state.sharpSource === 'manual:C:\\bin\\sharp' && g.calls.load.length === 0 && g.calls.resetSharp === 0 && g.calls.update === 0 && g.calls.log[0][0] === 'sharp 路径没变,跳过重新加载:C:\\bin\\sharp' && g.calls.audit[0][2] === 'C:\\bin\\sharp' && g.calls.audit[0][3] === true && g.calls.audit[0][4] === 200 && g.calls.audit[0][5] === 'unchanged' && j.unchanged === true && j.sharpPath === 'C:\\bin\\sharp' && j.active === 'C:\\sharp\\active' && j.engine === 'sharp' && j.auto === false, 'thumbcache-post: sharp 同路径已加载 -> sharpSource 改 manual:, 跳过 load/reset/update, 审计 unchanged, 200 unchanged:true');
  g = mkTP({ perms: { sharpPath: true }, body: { action: 'sharp', path: 'C:\\bin\\sharp' }, cfg: Object.assign({}, DEF_TCFG, { sharpPath: 'C:\\bin\\sharp' }), sharpMod: { ok: true }, sharpLoadedFrom: 'C:\\other\\entry', ins: { ok: true, canonical: 'C:\\bin\\sharp', entry: 'C:\\bin\\sharp\\entry' }, loadErr: 'verify fail' });
  ok(await g.run() === 'err' && g.calls.load.length === 1 && g.calls.audit[0][2] === 'C:\\bin\\sharp' && g.calls.audit[0][3] === false && g.calls.audit[0][4] === 400 && g.calls.audit[0][5] === 'verify-failed' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个路径用不了:verify fail', 'thumbcache-post: sharp 同路径但 loadedFrom 不同 -> 重新 load; load 抛错审计 canonical verify-failed + 400');
  g = mkTP({ perms: { sharpPath: true }, body: { action: 'sharp', path: 'C:\\bin\\sharp' }, ins: { ok: true, canonical: 'C:\\bin\\sharp', entry: 'E' }, sharpLike: false });
  ok(await g.run() === 'err' && g.calls.isSharpLike === 1 && g.calls.audit[0][2] === 'C:\\bin\\sharp' && g.calls.audit[0][5] === 'not-sharp-like' && g.calls.err[0][0] === 400 && g.calls.err[0][1] === '这个路径能加载,但看着不是 sharp(读不到 libvips 版本)' && g.calls.update === 0, 'thumbcache-post: sharp load 成功但非 sharp-like -> 审计 not-sharp-like + 400 文案, 不写配置');
  g = mkTP({ perms: { sharpPath: true }, body: { action: 'sharp', path: 'C:\\bin\\sharp' }, ins: { ok: true, canonical: 'C:\\bin\\sharp', entry: 'E' }, resetRes: { engine: 'sharp', sharpActive: 'NEWACT' } });
  j = (await g.run(), g.out());
  ok(g.state.cfg.sharpPath === 'C:\\bin\\sharp' && g.calls.load[0][0] === 'C:\\bin\\sharp' && g.calls.load[0][1] === 'manual' && g.calls.resetSharp === 1 && g.calls.log[0][0] === 'sharp 路径已设为:C:\\bin\\sharp' && g.calls.audit[0][2] === 'C:\\bin\\sharp' && g.calls.audit[0][3] === true && g.calls.audit[0][5] === '' && j.sharpPath === 'C:\\bin\\sharp' && j.active === 'NEWACT' && j.engine === 'sharp' && j.auto === false, 'thumbcache-post: sharp 新路径加载成功 -> 写配置/resetSharp/审计 true 200/200 {sharpPath,active,engine,auto:false}');
  g = mkTP({ perms: { sharpPath: true }, body: { action: 'sharp', path: 'C:\\bin\\sharp' }, ins: { ok: true, canonical: 'C:\\bin\\sharp', entry: 'E' }, resetRes: { engine: 'legacy', sharpActive: '' } });
  j = (await g.run(), g.out());
  ok(j.active === 'manual:C:\\bin\\sharp' && j.engine === 'legacy', 'thumbcache-post: sharp reset 后 sharpActive 空 -> active 回落 loaded.from');
}
/* ---------- 4. handler behavior with stubs ---------- */
function invoke(method, opts) {
  const o = opts || {};
  const calls = { admPerm: [], list: [], json: [], mna: [] };
  const ctx = {
    req: o.req || { headers: {} },
    res: o.res || {},
    method,
    who: o.who === undefined ? { session: { sidHash: 'hash-1' }, user: 'root' } : o.who,
    admPerm: (req, key) => { calls.admPerm.push([req, key]); return o.seeAll; },
    listAdminSessions: (arg) => { calls.list.push(arg); return o.sessions || []; },
    sendJson: (res, status, obj) => { calls.json.push([status, obj]); return true; },
    sendMethodNotAllowed: (res, allow) => { calls.mna.push(allow); return true; },
  };
  const r = sessionsRoute.handler(ctx);
  return { r, calls };
}
{
  const a = invoke('GET', { seeAll: true, sessions: [{ sid: 'x' }] });
  ok(a.r === true && a.calls.json.length === 1 && a.calls.json[0][0] === 200, 'GET 回 200');
  ok(a.calls.json[0][1].sessions.length === 1 && a.calls.json[0][1].sessions[0].sid === 'x', '回包 { sessions } 原样');
  ok(a.calls.admPerm.length === 1 && a.calls.admPerm[0][1] === 'sessionsView', '权限按 sessionsView 查询 (按账号优先口径)');
  ok(a.calls.list[0].seeAll === true && a.calls.list[0].selfHash === 'hash-1', 'listAdminSessions 收到 seeAll 与自身 sidHash');
  const b = invoke('GET', { seeAll: false, who: null });
  ok(b.calls.list[0].seeAll === false && b.calls.list[0].selfHash === '', '无会话时 selfHash 为空串');
  const c = invoke('HEAD', { seeAll: false });
  ok(c.calls.json.length === 1 && c.calls.json[0][0] === 200 && c.calls.mna.length === 0, 'HEAD 归一为 GET 正常处理');
  const d = invoke('POST');
  ok(d.calls.mna.length === 1 && d.calls.mna[0].join(',') === 'GET,HEAD', '非 GET 返回 405 且 Allow: GET, HEAD');
  ok(d.calls.json.length === 0 && d.calls.list.length === 0, '405 不读取会话列表');
}

/* ---------- 5. server wiring points (source contract) ---------- */
{
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(src.includes("require('./src/route-table')") && src.includes("require('./src/routes/admin-sessions')") && src.includes("require('./src/routes/admin-logout')") && src.includes("require('./src/routes/admin-session')"), 'server 引用路由表与路由模块');
  ok(src.includes('const adminRouteTable = createRouteTable([adminSessionsRoute, adminLogoutRoute, adminSessionRoute, adminAuditClearRoute, adminAuditReadRoute, adminConfigRoute])'), 'server 创建 adminRouteTable (sessions + logout + session + audit clear + audit read + admin config)');
  ok(src.includes('const route = adminRouteTable.resolve(p, req.method);') && src.includes('route.handler({'), 'handleAdminApi 经路由表 resolve 分派');
  ok(src.includes("require('./src/routes/admin-config')") && src.includes('getAdminCfg, readJsonBody, updateAdminCfg, sendCfgSaveError, readUsersFile, ROLE_ADMIN,'), 'server 引用 admin-config 路由并注入配置读取/body 解析/更新器/保存错误/用户文件/角色常量');
  ok(src.includes('lookupUserPerms, normAdminPerms, permListDelta, clampAdminNum, normUiUnits, clearAdminSessions,') && src.includes('adminCfgDiff,'), 'adminRouteTable 分派注入权限合并/差异/钳制/单位归一/会话清理/配置差异摘要函数');
  ok(!/if \(p === '\/api\/admin\/config'\) \{/.test(src), '旧内联 /api/admin/config 分支已移除');
  ok(src.includes('admPerm, listAdminSessions, removeAdminSession, adminAudit,'), '分派上下文注入权限/会话/注销/审计函数');
  ok(src.includes('SID_PUB_RE, findSessionByPub, dropAdminSessions, dropUserSessions, dropContentSessionsFor, clientIp, log,'), '分派上下文注入 session 路由所需的查找/删除/日志函数');
  ok(!/if \(p === '\/api\/admin\/sessions'\) \{/.test(src), '旧内联 /api/admin/sessions 分支已移除');
  ok(!/if \(p === '\/api\/admin\/logout' && method === 'POST'\) \{/.test(src), '旧内联 /api/admin/logout 分支已移除');
  ok(!/if \(p === '\/api\/admin\/session' && method === 'DELETE'\) \{/.test(src), '旧内联 /api/admin/session DELETE 分支已移除');
  ok(src.includes("require('./src/routes/admin-audit-clear')") && src.includes('fsp, ADMIN_AUDIT_FILE, auditHealth, cleanLogText, diag, adminAuditStrict,'), 'server 引用 audit clear 路由并注入截断/健康/审计函数');
  ok(!/if \(p === '\/api\/admin\/audit' && method === 'DELETE'\) \{/.test(src), '旧内联 /api/admin/audit DELETE 分支已移除');
  ok(src.includes("require('./src/routes/admin-audit-read')") && src.includes('auditHealthInfo, clampInt, auditFmt, redactLogSecrets,'), 'server 引用 audit read 路由并注入格式化/健康函数');
  ok(!/if \(p === '\/api\/admin\/audit'\) \{/.test(src), '旧内联 /api/admin/audit GET 分支已移除');
  ok(src.includes("require('./src/routes/stats')") && src.includes("require('./src/stats-snapshot')"), 'server 引用 stats 路由与快照模块');
  ok(src.includes('const mainRouteTable = createRouteTable([statsRoute, playJobsRoute, playDoneRoute, browseoptsRoute, playAckRoute, coversRoute, playCancelRoute, playPlanRoute, coverRoute, dimsRoute, probeRoute, fileinfoRoute, thumbRoute, logRoute, playcfgRoute, searchcfgRoute, searchcfgPostRoute, subtitleRoute, subtitleExtRoute, subtitleExtFileRoute, subtitleFileRoute, usersRoute, browseRoute, configRoute, listRoute, searchRoute, playStatusRoute, playStartRoute, rootsRoute, thumbcacheRoute, playRoute, fileRoute, thumbcachePostRoute])'), 'server 创建 mainRouteTable (含 probe, fileinfo, thumb, log, playcfg, searchcfg, searchcfgPost, subtitle 家族, users, browse, config, list, search, playStatus, playStart, roots, thumbcache, play, file 与 thumbcachePost)');
  ok(src.includes('const statsSnapshot = createStatsSnapshot({') && src.includes('snapshot: statsSnapshot,') && src.includes('playJobsSnapshot, playDone, u,'), 'server 创建 statsSnapshot 并在分派时注入 playJobsSnapshot/playDone');
  ok(src.includes('const route = mainRouteTable.resolve(p, req.method);'), 'handle() 经 mainRouteTable.resolve 分派');
  ok(!/if \(p === '\/api\/stats'\) \{/.test(src), '旧内联 /api/stats 分支已移除');
  ok(src.includes("require('./src/routes/admin-challenge')") && src.includes("require('./src/routes/admin-login')"), 'server 引用 challenge/login 路由模块');
  ok(src.includes('const publicRouteTable = createRouteTable([adminChallengeRoute, adminLoginRoute])'), 'server 创建 publicRouteTable (challenge + login)');
  ok(src.includes('const route = publicRouteTable.resolve(p, method);') && src.includes('adminLoginVerify, noteAdminFail, clearAdminFail, createAdminSession, log,'), 'handleAdminApi 在 requireAdmin 前经 publicRouteTable.resolve 分派并注入认证函数');
  ok(src.includes('normAdminName, ADMIN_NAME_MAX,'), 'public 路由分派注入 normAdminName 与 ADMIN_NAME_MAX');
  ok(!/if \(p === '\/api\/admin\/challenge' && method === 'POST'\) \{/.test(src), '旧内联 /api/admin/challenge 分支已移除');
  ok(!/if \(p === '\/api\/admin\/login' && method === 'POST'\) \{/.test(src), '旧内联 /api/admin/login 分支已移除');
  ok(src.includes("require('./src/routes/logout')") && src.includes("require('./src/routes/play-jobs')") && src.includes("require('./src/routes/play-done')"), 'server 引用 logout/play-jobs/play-done 路由模块');
  ok(src.includes('const preAuthRouteTable = createRouteTable([contentLoginRoute, syncEventsRoute, logoutRoute, shutdownRoute])') && src.includes('const route = preAuthRouteTable.resolve(p, req.method);'), 'server 创建 preAuthRouteTable 并在 checkAuth 前分派 logout 与 shutdown');
  ok(src.includes('dropContentSession, CONTENT_COOKIE, sendJson, beginShutdown,'), 'preAuth 分派注入会话删除/cookie/sendJson/beginShutdown');
  ok(!/if \(p === '\/api\/logout' && req.method === 'POST'\) \{/.test(src), '旧内联 /api/logout 分支已移除');
  ok(!/if \(p === '\/api\/play\/jobs'\) \{/.test(src) && !/if \(p === '\/api\/play\/done'\) \{/.test(src), '旧内联 /api/play/jobs 与 /api/play/done 分支已移除');
  ok(src.includes("require('./src/routes/browseopts')") && src.includes("require('./src/routes/play-ack')"), 'server 引用 browseopts/play-ack 路由模块');
  ok(src.includes('admPerm, readJsonBody, updateBrowseOpts, sendCfgSaveError, getBrowseOpts,') && src.includes('resolvePath, user, kindOf, findPlayJob, playJobs, pathBasename:'), 'mainRouteTable 分派注入 browseopts 与 play/ack 所需上下文');
  ok(!/if \(p === '\/api\/browseopts'\) \{/.test(src) && !/if \(p === '\/api\/play\/ack' && req.method === 'POST'\) \{/.test(src), '旧内联 /api/browseopts 与 /api/play/ack 分支已移除');
  ok(src.includes("require('./src/routes/covers')") && src.includes("require('./src/routes/play-cancel')"), 'server 引用 covers/play-cancel 路由模块');
  ok(src.includes('getCovers, updateCovers, clampAudioIdx, probeAudioInfo, playProg, playTarget, cancelPlayJob, playStatus,'), 'mainRouteTable 分派注入 covers 与 play/cancel 所需上下文');
  ok(!/if \(p === '\/api\/covers'\) \{/.test(src) && !/if \(p === '\/api\/play\/cancel' && req.method === 'POST'\) \{/.test(src), '旧内联 /api/covers 与 /api/play/cancel 分支已移除');
  ok(src.includes("require('./src/routes/login')") && src.includes("require('./src/routes/sync-events')") && src.includes("require('./src/routes/play-plan')"), 'server 引用 login/sync-events/play-plan 路由模块');
  ok(src.includes('const preAuthRouteTable = createRouteTable([contentLoginRoute, syncEventsRoute, logoutRoute, shutdownRoute])') && src.includes('handleContentLogin, handleSyncEvents,'), 'server 扩展 preAuthRouteTable 并注入内容登录/SSE 处理函数');
  ok(src.includes('rawPlayable, playReason, playQueueInfo,') && src.includes('playPlanRoute, coverRoute, dimsRoute, probeRoute, fileinfoRoute, thumbRoute, logRoute, playcfgRoute, searchcfgRoute, searchcfgPostRoute, subtitleRoute, subtitleExtRoute, subtitleExtFileRoute, subtitleFileRoute, usersRoute, browseRoute, configRoute, listRoute, searchRoute, playStatusRoute, playStartRoute, rootsRoute, thumbcacheRoute, playRoute, fileRoute, thumbcachePostRoute])'), 'mainRouteTable 包含 playPlanRoute 并注入 rawPlayable/playReason/playQueueInfo');
  ok(!/if \(p === '\/api\/sync\/events' && req.method === 'GET'\) \{/.test(src) && !/if \(p === '\/api\/login' && req.method === 'POST'\) \{/.test(src) && !/if \(p === '\/api\/play\/plan'\) \{/.test(src), '旧内联 sync/events, login, play/plan 分支已移除');
  ok(src.includes("require('./src/routes/cover')") && src.includes("require('./src/routes/dims')") && src.includes('coverCached, readImageSizeCached,'), 'server 引用 cover/dims 路由并注入 coverCached/readImageSizeCached');
  ok(!/if \(p === '\/api\/cover'\) \{/.test(src) && !/if \(p === '\/api\/dims'\) \{/.test(src), '旧内联 /api/cover 与 /api/dims 分支已移除');
  ok(src.includes("require('./src/routes/probe')") && src.includes("require('./src/routes/fileinfo')"), 'server 引用 probe/fileinfo 路由模块');
  ok(src.includes('probeFile, ffmpegPath, mediaTracks, ffprobePath, probeVideoDims, probeDurationSec,') && src.includes('probeSubInfo, probeExtSubs, fileToken,'), 'mainRouteTable 分派注入 probe/fileinfo 所需上下文');
  ok(!/if \(p === '\/api\/probe'\) \{/.test(src) && !/if \(p === '\/api\/fileinfo'\) \{/.test(src), '旧内联 /api/probe 与 /api/fileinfo 分支已移除');
  ok(src.includes("require('./src/routes/thumb')") && src.includes('THUMB_SIZE, VIDEO_THUMB_SIZE, getThumbCfg, thumbFailed, thumbFailReason, ensureThumb,'), 'server 引用 thumb 路由并注入尺寸/配置/负缓存/生成函数');
  /* Q-06 C3: ensureThumb 已提取到 src/thumb-service.js, 其中透传 cancelToken 的 withGenSlot 契约不变. */
  const THUMB_SVC_Q = fs.readFileSync(path.join(ROOT, 'src', 'thumb-service.js'), 'utf8');
  ok(src.includes('cancelQueuedThumb: taskRegistry.cancelGenToken,') && THUMB_SVC_Q.includes('}, inKey, cancelToken).finally(() => inFlight.delete(inKey));') && THUMB_SVC_Q.includes('async function ensureThumb(rel, abs, kind, size, webpOk, cancelToken) {'), 'thumb 路由注入 cancelQueuedThumb 命令, ensureThumb 透传 cancelToken 给 withGenSlot');
  ok(src.includes('clientWantsWebp, getSharpFailed: () => sharpFailed, imageEngineFor, imageEngine, path,') && src.includes('evictOldest, THUMB_FAIL_TTL_MS, MIME_BY_THUMB_FMT, serveStatic,'), 'mainRouteTable 分派注入 thumb 所需上下文 (sharpFailed 走 getter 取最新值)');
  ok(!/if \(p === '\/api\/thumb'\) \{/.test(src), '旧内联 /api/thumb 分支已移除');
  ok(src.includes("require('./src/routes/log')") && src.includes('adminRedactLog, redactLogSecrets, LOG_FILES, LOG_DIR, clampInt,'), 'server 引用 log 路由并注入脱敏/日志文件表/夹取函数');
  ok(!/if \(p === '\/api\/log'\) \{/.test(src), '旧内联 /api/log 分支已移除');
  ok(src.includes("require('./src/routes/playcfg')") && src.includes('auditToolPath, TRANSCODERS, updateThumbCfg, hwProbe, ffmpegEncoderStatus, HW_ENCODERS,'), 'server 引用 playcfg 路由并注入审计/转码档位/配置更新/硬件预检依赖');
  ok(src.includes('hwProbeEncoder, inspectFfmpegCandidate, verifyFfmpegExe, resetFfmpeg,'), 'mainRouteTable 分派注入 playcfg 所需探测/校验/重置函数');
  ok(!/if \(p === '\/api\/playcfg' && req.method === 'POST'\) \{/.test(src), '旧内联 /api/playcfg POST 分支已移除');
  ok(src.includes("require('./src/routes/searchcfg')") && src.includes('getSearchRuntime: () => ({ searchScan: sSt().scan, searchIdxLoaded: sSt().loaded, searchEngineApplied, searchLast }),'), 'server 引用 searchcfg 路由并注入运行时状态 getter');
  ok(src.includes('getSearchCfg, SEARCH_CFG_DEFAULT, searchCfgEffective, SEARCH_ENV, SEARCH_CFG_FILE,') && src.includes('SEARCH_IDX_FILE, indexStat, getRoots, searchReady, searchIdxFresh, searchEngineMode,') && src.includes('rootsCoveredByIndex, evProbe, evApplyProbe, evStatus,'), 'mainRouteTable 分派注入 searchcfg 所需配置/探测/状态函数');
  ok(!/if \(p === '\/api\/searchcfg'\) \{/.test(src) && !/if \(p === '\/api\/searchcfg' && req.method === 'POST'\) \{/.test(src), '旧内联 /api/searchcfg GET 与 POST 分支均已移除');
  ok(src.includes("require('./src/routes/searchcfg-post')") && src.includes('reindexSearch, deleteSearchIdx, broadcastInvalidate, fmtBytes, updateSearchCfg, applySearchCfgChange,'), 'server 引用 searchcfg-post 路由并注入重建/删除索引/广播/字节格式化/配置更新函数');
  ok(src.includes("require('./src/routes/subtitle')") && src.includes('subToVtt, readSubCache, subCachePaths, extractSubtitle, forgetSubInfo,'), 'server 引用 subtitle 路由并注入字幕编码/缓存/抽取/遗忘函数');
  /* Q-06 C2: extractSubtitle 已提取到 src/subtitle-service.js, 使用注入的 attachSubtitleWaiter; server 仍 require 该模块. */
  ok(src.includes("require('./src/subtitle-job-waiters')") && src.includes("require('./src/subtitle-service')") && fs.readFileSync(path.join(ROOT, 'src', 'subtitle-service.js'), 'utf8').includes('return await attachSubtitleWaiter(job, onJob);'), 'server extractSubtitle 使用 per-waiter attachSubtitleWaiter');
  ok(!/if \(p === '\/api\/subtitle'\) \{/.test(src), '旧内联 /api/subtitle 分支已移除');
  ok(src.includes("require('./src/routes/subtitle-ext')") && src.includes("require('./src/routes/subtitle-ext-file')") && src.includes("require('./src/routes/subtitle-file')"), 'server 引用 subtitle-ext / subtitle-ext-file / subtitle-file 路由模块');
  ok(src.includes('checkExtSub, extractExtSubtitle, extSubCachePaths, serveRaw,'), 'mainRouteTable 分派注入外挂/内嵌字幕文件路由所需校验/转换/缓存/发送函数');
  ok(!/if \(p === '\/api\/subtitle\/ext' \|\| p === '\/api\/subtitle\/ext\/file'\) \{/.test(src) && !/if \(p === '\/api\/subtitle\/file'\) \{/.test(src), '旧内联 /api/subtitle/ext 与 /api/subtitle/file 分支已移除');
  ok(src.includes("require('./src/routes/shutdown')") && src.includes('evaluateSource, sendError, handleContentLogin, handleSyncEvents,') && src.includes('dropContentSession, CONTENT_COOKIE, sendJson, beginShutdown,'), 'server 引用 shutdown 路由并在 preAuth 分派注入 evaluateSource/sendError/sendJson/beginShutdown');
  ok(!/if \(p === '\/api\/shutdown'\) \{/.test(src), '旧内联 /api/shutdown 分支已移除');
  ok(src.includes("require('./src/routes/users')") && src.includes('publicUsers, getUsers, writeUsersFile, reloadUsers, dropUserSessions, updateAdminCfg, authCache,'), 'server 引用 users 路由并注入账号列表/读写/重载/下线/权限配置/认证缓存依赖');
  ok(src.includes('makeUserRecord, ROLE_ADMIN, ROLE_VIEWER,'), 'mainRouteTable 分派注入 users 所需记录构造与角色常量');
  ok(!/if \(p === '\/api\/users'\) \{/.test(src), '旧内联 /api/users 分支已移除');
  ok(src.includes("require('./src/routes/browse')") && src.includes('requireLocalPage, listDrives, isSysDirName, rootFor, isHiddenUnder,'), 'server 引用 browse 路由并注入本机页判定/盘符列表/系统目录/根归属/隐藏判定函数');
  ok(!/if \(p === '\/api\/browse'\) \{/.test(src), '旧内联 /api/browse 分支已移除');
  ok(src.includes("require('./src/routes/config')") && src.includes('getConfigRuntime: () => ({ rootsBroken, usersBroken, sharpMod }), principal,'), 'server 引用 config 路由并注入可变配置旗标 getter 与当前请求 principal');
  ok(src.includes('rootsFor, DATA_DIR_RELOCATED, DATA_DIR, APP_DIR_WRITABLE, APP_VERSION, PORT, THEME_MODES, THEME_FILE,') && src.includes('THUMB_BG, LIST_LIMIT, getOverrides, getAdminCfg, lookupUserPerms, imageThumbsInfo, thumbBrowseInfo,') && src.includes('getThemeCfg, taskRegistry, lanUrls,'), 'mainRouteTable 分派注入 config 所需配置/根过滤/引擎/主题/任务队列/局域网地址函数与常量');
  ok(!/if \(p === '\/api\/config'\) \{/.test(src), '旧内联 /api/config 分支已移除');
  ok(src.includes("const { route: listRoute, listEtagForBody } = require('./src/routes/list');") && src.includes('listRecursive, listRoots, sortEntries, listCacheKey, getRootsStamp: () => rootsStamp,'), 'server 引用 list 路由与内容 ETag 函数并注入递归/根列表/排序/缓存键/rootsStamp getter');
  ok(src.includes('markPhase, listCacheGet, listCachePut, listSingle, idxNoteDir, rootFor, toRel, RECURSIVE_LIMIT, LIST_LIMIT,'), 'mainRouteTable 分派注入 list 所需阶段计时/缓存读写/单层列目录/索引注记/路径转换/上限常量');
  ok(src.includes('return { body: hit.body, etag: hit.etag };') && /function listCachePut\(key, dirMtimeMs, body\) \{[\s\S]*?const etag = listEtag\(body\);/.test(src) && src.includes('listCache.set(key, { at: Date.now(), dirMtimeMs, body, bytes: listBytes, etag });'), 'server listCache 保存内容 ETag, 命中回传并存于记录; 未命中先按 body 计算 ETag');
  ok(!/if \(p === '\/api\/list'\) \{/.test(src), '旧内联 /api/list 分支已移除');
  ok(src.includes("require('./src/routes/search')") && src.includes('canAccess, logDenied, searchViaEverything, searchIndexed, searchEntryFromIndex,'), 'server 引用 search 路由并注入访问判定/拒绝日志/Everything 与内置索引搜索函数');
  ok(src.includes('evConfigured: () => fs.existsSync(EV_DLL) && fs.existsSync(EV_HELPER),') && src.includes('getSearchLive: () => ({ searchScan: sSt().scan, searchIdx: sSt().idx, evReady, evInfo, evDownUntil, evFailStreak }),'), 'mainRouteTable 分派注入 evConfigured 与搜索可变状态 getter');
  ok(src.includes('setEvFailStreak: (n) => { evFailStreak = n; },') && src.includes('setSearchLast: (v) => { searchLast = v; },'), 'mainRouteTable 分派注入搜索连续失败计数与 searchLast setter');
  ok(!/if \(p === '\/api\/search'\) \{/.test(src), '旧内联 /api/search 分支已移除');
  ok(src.includes("require('./src/routes/play-status')") && src.includes('const playStatusRoutes = require') && src.includes('const playStatusRoute = playStatusRoutes.route;') && src.includes('const playStartRoute = playStatusRoutes.startRoute;'), 'server 引用 play-status 模块并取 route/startRoute');
  ok(src.includes('admitPlay, cacheDir, PLAY_CACHE_SUB,'), 'mainRouteTable 分派注入 play/status 与 play/start 所需准入/缓存目录常量与函数');
  ok(!/if \(p === '\/api\/play\/status' \|\| p === '\/api\/play\/start'\) \{/.test(src), '旧内联 /api/play/status|start 合并分支已移除');
  ok(src.includes("require('./src/routes/roots')") && src.includes('normalizeRoots, normRelKey, normalizeOverrides, validOverrideKey, rootCmpKey, updateRootsCfg,'), 'server 引用 roots 路由并注入规范化/覆盖键校验/路径比较/配置更新函数');
  ok(src.includes('scheduleSearchRebuild, getRootsLive: () => roots,'), 'mainRouteTable 分派注入索引重建调度与 roots 实时 getter');
  ok(!/if \(p === '\/api\/roots'\) \{/.test(src), '旧内联 /api/roots 分支已移除');
  ok(src.includes("require('./src/routes/thumbcache')") && src.includes('anyAutoOn, STARTED_AT, CLEAN_BOOT_DELAY_MS, CLEAN_INTERVAL_MS, DEFAULT_CACHE_DIR, CACHE_ROOT_SOURCE,'), 'server 引用 thumbcache 路由并注入自动清理判定/时间常量/默认缓存目录/根来源');
  ok(src.includes('CACHE_ROOT, PLAY_CACHE_MAX, cacheStatCached, prevSafe, prevStatCached, readCapState, coverCacheStat,') && src.includes('effectiveThumbFormat,') && src.includes('getThumbcacheRuntime: () => ({ prevJob: taskRegistry.getPrevMoveJob(), lastTranscode: getLastTranscode(), ffmpegSource, ffmpegShadowed }),'), 'mainRouteTable 分派注入缓存统计/旧位置/容量状态/封面缓存/格式与 thumbcache 可变运行时 getter (prevJob 经 task-registry)');
  ok(!/if \(p === '\/api\/thumbcache'\) \{/.test(src) && !/if \(p === '\/api\/thumbcache' && req.method === 'POST'\) \{/.test(src), '旧内联 /api/thumbcache GET 与 POST 分支均已移除');
  ok(src.includes("require('./src/routes/play')") && src.includes('ensurePlayable, forgetAudioInfo, touchPlayCache,'), 'server 引用 play 路由并注入 ensurePlayable/forgetAudioInfo/touchPlayCache');
  ok(!/if \(p === '\/api\/play'\) \{/.test(src), '旧内联 /api/play 分支已移除');
  ok(src.includes("require('./src/routes/file')") && src.includes('fileTokenOk') && src.includes("/* /file 直出路由已迁移到 src/routes/file.js (Q-06); 启动前直链钥匙处理仍在上方. */"), 'server 引用 file 路由, 既有启动前 /file 直链钥匙处理保留');
  ok(!src.includes("return serveRaw(req, res, abs, u.searchParams.get('download') === '1');"), '旧内联 /file 直出分支已移除');
  ok(src.includes("require('./src/routes/thumbcache-post')") && src.includes('fs, spawn, clearCache, CLEAR_SCOPES, normalizePathKey, dirHasCache, invalidateCacheStat, invalidatePrevStat,'), 'server 引用 thumbcache-post 路由并注入 fs/spawn/清缓存/路径归一/缓存失效函数与常量');
  ok(src.includes('isLocalPageRequest, collectPrevFiles, cacheFreeBytes, prevCopyBytes, startPrevMove, AUTO_KEYS, AUTO_LABELS,') && src.includes('cleanOldThumbs, CAP_MODES, SOURCE_MAX_MB_MIN, SOURCE_MAX_MB_MAX, thumbSourceMaxMB, clearThumbFailures,') && src.includes('resetLegacyUsable, purgeVideoThumbs, BROWSE_SOURCES, IMAGE_ENGINES, THUMB_FORMATS, samePath, sharpActivePath,') && src.includes('inspectSharpCandidate, resetSharp, loadSharpFrom, isSharpLike,'), 'mainRouteTable 分派注入 thumbcache POST 旧位置/自动清理/上限/浏览/引擎/格式/sharp 依赖');
  ok(src.includes('setPrevMoveReserved: (v) => { taskRegistry.setPrevMoveReserved(v); },') && src.includes('setSharpSource: (v) => { sharpSource = v; },') && src.includes('setPrevJobError: (msg) => { taskRegistry.setPrevMoveJobError(msg); },') && src.includes('getThumbPostRuntime: () => ({ prevJob: taskRegistry.getPrevMoveJob(), prevMoveReserved: taskRegistry.isPrevMoveReserved(), sharpMod, sharpLoadedFrom, sharpSource }),'), 'mainRouteTable 分派注入 thumbcache POST 可变状态 getter 与三个 setter (prevMove 经 task-registry)');
  /* T-20261230-10 (A-05): audit coverage wiring and AUDIT_ACT labels. */
  ok(src.includes('dropContentSession, CONTENT_COOKIE, sendJson, beginShutdown,') && src.includes('adminAudit, clientIp, contentSessionFrom,'), 'preAuth 分派注入 adminAudit/clientIp/contentSessionFrom (logout 审计依赖)');
  ok(/sendJson, snapshot: statsSnapshot,\n\s+adminAudit, clientIp,\n\s+fsp, log,/.test(src), 'mainRouteTable 分派注入 adminAudit/clientIp (play start/cancel 审计依赖)');
  ok(src.includes('action: auditReq.__auditAction || auditPath.slice(5),') && src.includes("target: auditReq.__auditTarget || '',"), '通用审计钩子 action 用 __auditAction, target 用 __auditTarget (缺省 path 与空串)');
  ok(src.includes("'play/start': '开始播放任务'") && src.includes("'users.set': '设置账号'") && src.includes("'users.role': '改账号角色'") && src.includes("'users.delete': '删除账号'") && !/'play\/ack'\s*:/.test(src) && src.includes('ack 不审计'), 'AUDIT_ACT 增加 play/start 与 users.set/role/delete 标签, 删除 play/ack 并注明 ack 不审计');
  const loginBlock = /if \(!rec \|\| !\(await verifyUser\(list, name, password\)\)\) \{[\s\S]*?action: 'login', target: name,[\s\S]*?reason: 'bad-credentials', ok: false, status: 401,[\s\S]*?\}[\s\S]*?clearAuthFail\(ip\);[\s\S]*?action: 'login', target: rec\.name,[\s\S]*?ok: true, status: 200,/;
  ok(loginBlock.test(src), 'handleContentLogin: 401 写 login ok:false/target=登录名/reason=bad-credentials, 200 写 login ok:true/target=rec.name');
  /* T-20261230-20: A-07 本次返回值判定, A-09 满表降级 429, A-13 裸 IPv6 Host 归一化. */
  ok(src.includes('const wrote = adminAudit(rec, { noQueue: true });') && src.includes('if (wrote === false) {') && src.includes('const auditOk = adminAudit(rec, { noQueue: true });') && src.includes('if (auditOk === false && status < 400) {') && !src.includes('auditHealth.writeFails > before') && !src.includes('auditHealth.writeFails > failsBefore'), 'A-07: adminAuditStrict 与通用钩子按本次 adminAudit 返回值判定, 不再比较 writeFails 差值');
  ok(src.includes('const noted = noteAuthFail(ip);') && src.includes("if (noted === false) return sendJson(res, 429, { error: '尝试过于频繁, 请稍后再试' });"), 'A-09: 内容登录 noteAuthFail 返回 false (满表) 时降级 429');
  ok(src.includes("reason: noteAuthFail(ip) === false ? 'wait' : 'denied'"), 'A-09: Basic 校验路径 noteAuthFail 返回 false 时按 wait 返回 429');
  ok(src.includes('let stored = adminIpFails.note(ip);') && src.includes('if (un && adminUserFails.note(un) === false) stored = false;') && src.includes('return stored !== false;'), 'A-09: noteAdminFail 任一退避表满返回 false');
  ok(src.includes("else if ((host.match(/:/g) || []).length === 1) hostName = host.replace(/:\\d+$/, '');") && src.includes('const urlHost = rawHost.startsWith(\'[\') || (rawHost.match(/:/g) || []).length <= 1 ? rawHost : \'[\' + rawHost + \']\';'), 'A-13: Host 归一化仅单冒号去端口, 裸 IPv6 保留且 request URL base 补方括号');
  const loSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'logout.js'), 'utf8');
  ok(loSrc.includes('contentSessionFrom') && loSrc.includes("action: 'logout'") && loSrc.includes('dropContentSession') && loSrc.indexOf('contentSessionFrom') < loSrc.indexOf('dropContentSession'), 'logout 路由在 dropContentSession 前读内容会话并写 logout 审计');
  const psSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'play-status.js'), 'utf8');
  ok(psSrc.includes("action: 'play/start'") && psSrc.includes("auditStart('native', true)") && psSrc.includes("auditStart('refused:' + adm.reason, false)") && psSrc.includes('auditStart(kind, true)') && psSrc.includes('c.req.__auditDetail = true'), 'play-status startRoute 的 native/refused/正常三个 200 出口都写显式 play/start 审计并置 __auditDetail');
  const pcSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'play-cancel.js'), 'utf8');
  ok(pcSrc.includes("action: 'play/cancel'") && pcSrc.includes('c.req.__auditDetail = true'), 'play-cancel 200 出口写显式 play/cancel 审计并置 __auditDetail');
  const usSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'users.js'), 'utf8');
  ok(usSrc.includes("req.__auditAction = 'users.' + auditKind") && usSrc.includes('req.__auditTarget = name'), 'users 路由设置 __auditAction/__auditTarget 供通用钩子写目标账号与动作');
  /* T-20261230-23 (D-20..D-23). */
  const brSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'browse.js'), 'utf8');
  const pvSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'probe.js'), 'utf8');
  const svSrc = fs.readFileSync(path.join(ROOT, 'src', 'search-service.js'), 'utf8');
  ok((src.match(/getBrowseOpts\(\)\.hideSystem/g) || []).length === 2 && brSrc.includes('const hideSystem = c.getBrowseOpts().hideSystem;') && !brSrc.includes('c.getBrowseOpts().hideSystem && isSys'), 'D-22: listSingle/listRecursive/browse 每批只取一次 getBrowseOpts, 不在条目循环内重复 statSync');
  ok(pvSrc.includes('const getTracks = () =>') && (pvSrc.match(/c\.mediaTracks\(/g) || []).length === 1 && pvSrc.includes("const isAdmin = (typeof c.requireAdmin === 'function' && c.req)") && pvSrc.includes("ffmpeg: isAdmin ? (ff || '') : ''"), 'D-22/D-23: probe mediaTracks 只调用一处 (缓存复用), 非管理员对 ffmpeg 路径置空');
  ok(svSrc.includes('const SYS_DIR_NAMES = new Set([') && !svSrc.includes("name.startsWith('$')") && svSrc.includes('visitedReal.add(') && svSrc.includes('it.isSymbolicLink()') && svSrc.includes('underAny(linkReal, cur.rootIdx)'), 'D-20: 扫描索引时 junction/符号链接目录跟随 + realpath 环检测 + 根边界, 不再无条件跳过 $ 开头条目');
  ok(src.includes("const dirKey = (p) => (process.platform === 'win32' ? String(p).toLowerCase() : String(p));") && src.includes('const seenDirs = new Set([dirKey(baseReal)]);') && src.includes('owner: rootFor(abs) || owner'), 'D-21: listRecursive seenDirs 预置 baseReal, 子目录 owner 按当前层 rootFor 重算 (嵌套根 hidden)');
  /* T-20261230-24 (M-16/M-13). */
  ok(src.includes('const PLAY_CONCURRENCY_MAX = 16;') && src.includes('if (!Number.isFinite(n) || n < 1) return 1;') && src.includes('return Math.min(PLAY_CONCURRENCY_MAX, Math.floor(n));'), 'M-16: PLAY_CONCURRENCY 夹到 [1, 16] 整数, 非法值回退 1 (0/负数不再让队列停滞)');
  {
    const m13Sweep = src.split('\n').find((l) => l.includes('await wipe(subCacheDir(),'));
    const m13Clear = src.split('\n').find((l) => l.includes('是写盘残留'));
    ok(Boolean(m13Sweep) && m13Sweep.includes('/\\.(vtt|json)\\.tmp$/i.test(n)') && Boolean(m13Clear) && src.includes('字幕侧 writeFileAtomic 的半成品'), 'M-13: 字幕 .vtt.tmp/.json.tmp 纳入 sweepCacheTmps 与 clearCache');
  }
}

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
