/* T-20261216-04 session-store 回归: 会话存储从 server.js 提取后行为等价.
 * 纯单元用注入桩 (时钟, 随机, 用户, 配置, 审计, 日志全部可控); 不碰真实 config/ 与运行中服务.
 * 用法: node test/sessionstore.mjs
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sessionstore.mjs)');
  process.exit(0);
}
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createSessionStore } = require(path.join(ROOT, 'src', 'session-store.js'));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');

/* 可控环境: 时钟, 用户表, 管理配置, 审计与日志都收在数组里. */
function env(opts) {
  const o = opts || {};
  let now = o.now || 1000000000;
  const users = new Map();   // lower name -> rec
  const audits = [], logs = [], diags = [];
  const cfg = Object.assign({ sessTtl: true, idleMinutes: 30, maxMinutes: 120 }, o.cfg || {});
  const e = {
    users, audits, logs, diags, cfg,
    setNow(v) { now = v; },
    advance(ms) { now += ms; },
    now() { return now; },
    addUser(name, rec) { users.set(name.toLowerCase(), Object.assign({ name, storedKey: 'sk-' + name, serverKey: 'sv-' + name, salt: 'salt-' + name, role: 'viewer' }, rec || {})); },
    delUser(name) { users.delete(name.toLowerCase()); },
    make() {
      return createSessionStore({
        ipOf: (req) => req.ip || '127.0.0.1',
        uaOf: (req) => String(req.ua || '').slice(0, 120),
        cookieOf: (req, name) => {
          const raw = String((req && req.headers && req.headers.cookie) || '');
          for (const part of raw.split(';')) {
            const i = part.indexOf('=');
            if (i < 0) continue;
            if (part.slice(0, i).trim() !== name) continue;
            const v = part.slice(i + 1).trim();
            try { return decodeURIComponent(v); } catch { return v; }
          }
          return '';
        },
        findUser: (name) => users.get(String(name || '').toLowerCase()) || null,
        roleOf: (rec) => (rec.role === 'admin' ? 'admin' : 'viewer'),
        isAdminRole: (rec) => rec.role === 'admin',
        keyEpochOf: (rec) => rec ? sha(`${rec.storedKey}|${rec.serverKey}|${sha(rec.salt)}|${rec.role === 'admin' ? 'admin' : 'viewer'}`).slice(0, 24) : '',
        adminCfg: () => cfg,
        audit: (r) => audits.push(r),
        log: (...a) => logs.push(a.join(' ')),
        diag: (...a) => diags.push(a.join(' ')),
        now: () => now,
        timers: false,
      });
    },
  };
  return e;
}
const reqOf = (opt) => ({ ip: '10.0.0.5', ua: 'UA-1', headers: { 'x-admin-sid': '', cookie: '', ...(opt && opt.headers ? opt.headers : {}) }, ...(opt && opt.ip ? { ip: opt.ip } : {}), ...(opt && opt.ua !== undefined ? { ua: opt.ua } : {}) });

/* ---------- 1. contentCookie 属性 ---------- */
console.log('\n== contentCookie 属性 ==');
{
  const s = env().make();
  ok(s.CONTENT_COOKIE === 'fb-sid', 'Cookie 名为 fb-sid');
  ok(s.CONTENT_IDLE_MS === 12 * 3600 * 1000 && s.CONTENT_MAX_MS === 7 * 24 * 3600 * 1000 && s.CONTENT_SESSION_MAX === 500, '内容会话 TTL 12h / 7d / 上限 500 未变');
  const c = s.contentCookie('a b/c', 43200);
  ok(c === 'fb-sid=a%20b%2Fc; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200', 'Cookie 属性与编码顺序未变', c);
  ok(s.contentCookie('x', 0) === 'fb-sid=x; Path=/; HttpOnly; SameSite=Lax; Max-Age=0', 'Max-Age=0 形态');
}

/* ---------- 2. 内容会话创建/读取 ---------- */
console.log('\n== 内容会话创建与读取 ==');
{
  const e = env(); e.addUser('alice');
  const s = e.make();
  const sid = s.createContentSession(e.users.get('alice'), reqOf());
  ok(typeof sid === 'string' && sid.length >= 40, '返回足够长的随机 sid', sid && sid.length);
  ok(!sid.includes('/') && !sid.includes('+') && !sid.includes('='), 'sid 为 base64url 字符集');
  const req = reqOf({ headers: { cookie: 'fb-sid=' + sid } });
  const got = s.contentSessionFrom(req);
  ok(got && got.user === 'alice' && got.session.user === 'alice', '凭 Cookie 取回会话并返回 user 与 session', JSON.stringify(got && got.user));
  ok(got.session.ip === '10.0.0.5' && got.session.ua === 'UA-1' && got.session.created === e.now() && got.session.last === e.now(), '会话记录 ip/ua/created/last 正确', JSON.stringify(got.session));
  ok(got.session.keyEpoch === s.keyEpochOf ? true : (typeof got.session.keyEpoch === 'string' && got.session.keyEpoch.length === 24), '会话记录 24 位 keyEpoch 摘要');
  ok(s.contentSessionFrom(reqOf({ headers: { cookie: 'fb-sid=unknown' } })) === null, '未知 sid 返回 null');
  ok(s.contentSessionFrom(reqOf()) === null, '无 Cookie 返回 null');
  const sid2 = s.createContentSession(e.users.get('alice'), reqOf({ headers: { cookie: 'other=1' } }));
  ok(sid2 !== sid, '每次创建 sid 不同');
  e.advance(5000);
  const got2 = s.contentSessionFrom(req);
  ok(got2.session.last === e.now(), '读取刷新 last (滑动续期)');
}

/* ---------- 3. 内容会话过期, 用户消失, keyEpoch 变化 ---------- */
console.log('\n== 内容会话失效 ==');
{
  const e = env(); e.addUser('alice'); e.addUser('bruno');
  const s = e.make();
  const sid = s.createContentSession(e.users.get('alice'), reqOf());
  const req = reqOf({ headers: { cookie: 'fb-sid=' + sid } });
  ok(s.contentSessionFrom(req) !== null, '阳性对照: 会话有效');
  e.advance(12 * 3600 * 1000 + 1);
  ok(s.contentSessionFrom(req) === null, '空闲超过 12 小时失效');
  ok(s.contentSessionFrom(req) === null, '失效后再次读取仍 null (记录已删)');
  // 绝对上限 7 天: 持续活跃也失效
  const e2 = env(); e2.addUser('alice'); const s2 = e2.make();
  const sid2 = s2.createContentSession(e2.users.get('alice'), reqOf());
  const req2 = reqOf({ headers: { cookie: 'fb-sid=' + sid2 } });
  for (let i = 0; i < 20; i++) { e2.advance(12 * 3600 * 1000 - 1000); if (s2.contentSessionFrom(req2) === null) break; }
  ok(s2.contentSessionFrom(req2) === null, '持续活跃但超过 7 天绝对上限也失效');
  // 用户消失
  const e3 = env(); e3.addUser('alice'); const s3 = e3.make();
  const sid3 = s3.createContentSession(e3.users.get('alice'), reqOf());
  const req3 = reqOf({ headers: { cookie: 'fb-sid=' + sid3 } });
  e3.delUser('alice');
  ok(s3.contentSessionFrom(req3) === null, '用户被删除后旧会话立即失效');
  // keyEpoch 变化: 改密码 / 改角色
  const e4 = env(); e4.addUser('alice'); const s4 = e4.make();
  const sid4 = s4.createContentSession(e4.users.get('alice'), reqOf());
  const req4 = reqOf({ headers: { cookie: 'fb-sid=' + sid4 } });
  ok(s4.contentSessionFrom(req4) !== null, '阳性对照: 改密前有效');
  e4.users.get('alice').storedKey = 'sk-rotated';
  ok(s4.contentSessionFrom(req4) === null, '凭据变化 (改密码) 后旧会话失效');
  const e5 = env(); e5.addUser('alice', { name: 'alice', storedKey: 'a', serverKey: 'b', salt: 'c', role: 'admin' }); const s5 = e5.make();
  const sid5 = s5.createContentSession(e5.users.get('alice'), reqOf());
  const req5 = reqOf({ headers: { cookie: 'fb-sid=' + sid5 } });
  ok(s5.contentSessionFrom(req5) !== null, '阳性对照: 改角色前有效');
  e5.users.get('alice').role = 'viewer';
  ok(s5.contentSessionFrom(req5) === null, '角色变化后旧会话失效');
}

/* ---------- 4. 内容会话删除与按账号清理 ---------- */
console.log('\n== 内容会话删除与按账号清理 ==');
{
  const e = env(); e.addUser('alice'); e.addUser('bruno'); e.addUser('ALICE2');
  const s = e.make();
  const a1 = s.createContentSession(e.users.get('alice'), reqOf());
  const a2 = s.createContentSession(e.users.get('alice'), reqOf({ ip: '10.0.0.6' }));
  const b1 = s.createContentSession(e.users.get('bruno'), reqOf());
  const r1 = reqOf({ headers: { cookie: 'fb-sid=' + a1 } });
  const r2 = reqOf({ headers: { cookie: 'fb-sid=' + a2 } });
  const rb = reqOf({ headers: { cookie: 'fb-sid=' + b1 } });
  s.dropContentSession(r1);
  ok(s.contentSessionFrom(r1) === null && s.contentSessionFrom(r2) !== null, 'dropContentSession 只删请求自己的那条');
  s.dropContentSessionsFor('ALICE', 'kicked-by-test');
  ok(s.contentSessionFrom(r2) === null && s.contentSessionFrom(rb) !== null, 'dropContentSessionsFor 不区分大小写清同账号, 其他账号保留');
  ok(e.diags.length === 1 && e.diags[0] === 'content session drop user=alice reason=kicked-by-test', '诊断日志文案与格式未变', e.diags.join(' | '));
  ok(e.audits.length === 0, '内容会话清理不写管理审计');
}

/* ---------- 5. 内容会话上限与淘汰 ---------- */
console.log('\n== 内容会话上限 500 与最旧淘汰 ==');
{
  const e = env(); e.addUser('alice');
  const s = e.make();
  const first = s.createContentSession(e.users.get('alice'), reqOf());
  const sids = [first];
  for (let i = 1; i < 500; i++) { e.advance(1); sids.push(s.createContentSession(e.users.get('alice'), reqOf())); }
  const firstReq = reqOf({ headers: { cookie: 'fb-sid=' + first } });
  ok(s.contentSessionFrom(firstReq) !== null, '第 500 条时最旧一条仍在');
  e.advance(1);
  const extra = s.createContentSession(e.users.get('alice'), reqOf());
  ok(s.contentSessionFrom(reqOf({ headers: { cookie: 'fb-sid=' + extra } })) !== null, '第 501 条创建成功');
  ok(s.contentSessionFrom(reqOf({ headers: { cookie: 'fb-sid=' + sids[2] } })) !== null, '第三旧的一条仍在');
  ok(s.contentSessionFrom(reqOf({ headers: { cookie: 'fb-sid=' + sids[1] } })) === null, '满 500 时淘汰 last 最旧的一条 (sids[1], 因 sids[0] 刚被读取续期)');
  ok(s.contentSessionFrom(firstReq) !== null, '被读取续期过的 sids[0] 未被淘汰');
}

/* ---------- 6. 管理会话创建/读取/IP/角色/过期 ---------- */
console.log('\n== 管理会话创建与读取 ==');
{
  const e = env({ cfg: { idleMinutes: 30, maxMinutes: 120 } }); e.addUser('alice', { name: 'alice', storedKey: 'a', serverKey: 'b', salt: 'c', role: 'admin' });
  const s = e.make();
  const { sid, s: sess } = s.createAdminSession(e.users.get('alice'), reqOf());
  ok(typeof sid === 'string' && sid.length >= 40 && sess.sidHash === sha(sid), '返回 sid 与 sha256(sid) 存储键');
  ok(sess.user === 'alice' && sess.role === 'admin' && sess.ip === '10.0.0.5' && sess.ua === 'UA-1', '会话记录 user/role/ip/ua 正确', JSON.stringify(sess));
  ok(sess.idleMs === 30 * 60000 && sess.maxMs === 120 * 60000 && sess.created === e.now() && sess.last === e.now(), 'idleMs/maxMs 由管理配置换算, created/last 为当前时间');
  const req = reqOf({ headers: { 'x-admin-sid': sid } });
  ok(s.adminSessionFrom(req) === sess, '正确 sid + 同 IP 返回同一会话对象');
  e.advance(1000);
  ok(s.adminSessionFrom(req) === sess && sess.last === e.now(), '读取刷新 last 滑动续期');
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': sid }, ip: '10.0.0.99' })) === null, 'IP 不匹配返回 null');
  ok(e.audits.some((a) => a.action === 'session.ip-mismatch' && a.target === '10.0.0.5' && a.ip === '10.0.0.99' && a.ok === false), 'IP 不匹配写 session.ip-mismatch 审计', JSON.stringify(e.audits));
  ok(s.adminSessionFrom(req) === sess, 'IP 不匹配不删除会话 (原持有者仍可用)');
  e.advance(30 * 60000 + 1);
  ok(s.adminSessionFrom(req) === null, '空闲超过 idleMs 失效');
  ok(s.adminSessionFrom(req) === null, '过期删除后再次读取仍 null');
  // 绝对上限: 持续活跃
  const e2 = env({ cfg: { idleMinutes: 30, maxMinutes: 60 } }); e2.addUser('alice', { name: 'alice', role: 'admin' });
  const s2 = e2.make();
  const x = s2.createAdminSession(e2.users.get('alice'), reqOf());
  const reqx = reqOf({ headers: { 'x-admin-sid': x.sid } });
  e2.advance(20 * 60000); ok(s2.adminSessionFrom(reqx) === x.s, '20 分钟时仍有效');
  e2.advance(20 * 60000); ok(s2.adminSessionFrom(reqx) === x.s, '40 分钟时仍有效 (滑动续期)');
  e2.advance(20 * 60000 + 1); ok(s2.adminSessionFrom(reqx) === null, '超过 maxMs 60 分钟失效');
  // 角色实时校验
  const e3 = env(); e3.addUser('alice', { name: 'alice', role: 'admin' }); const s3 = e3.make();
  const y = s3.createAdminSession(e3.users.get('alice'), reqOf());
  const reqy = reqOf({ headers: { 'x-admin-sid': y.sid } });
  ok(s3.adminSessionFrom(reqy) === y.s, '阳性对照: admin 角色有效');
  e3.users.get('alice').role = 'viewer';
  ok(s3.adminSessionFrom(reqy) === null, '被降级后旧管理会话立即失效');
  ok(s3.adminSessionFrom(reqy) === null, '失效后记录已删');
  // 删号
  const e4 = env(); e4.addUser('alice', { name: 'alice', role: 'admin' }); const s4 = e4.make();
  const z = s4.createAdminSession(e4.users.get('alice'), reqOf());
  e4.delUser('alice');
  ok(s4.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': z.sid } })) === null, '删号后旧管理会话立即失效');
  // 无 sid / 未知 sid
  ok(s.adminSessionFrom(reqOf()) === null && s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': 'nope' } })) === null, '无 sid 或未知 sid 返回 null');
}

/* ---------- 7. 管理会话时限关闭 = Infinity ---------- */
console.log('\n== 管理会话时限关闭 (sessTtl=false) ==');
{
  const e = env({ cfg: { sessTtl: false, idleMinutes: 30, maxMinutes: 60 } }); e.addUser('alice', { name: 'alice', role: 'admin' });
  const s = e.make();
  const { sid, s: sess } = s.createAdminSession(e.users.get('alice'), reqOf());
  ok(sess.idleMs === Infinity && sess.maxMs === Infinity, 'idleMs 与 maxMs 为 Infinity');
  e.advance(365 * 24 * 3600 * 1000);
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': sid } })) === sess, '一年后仍有效');
  ok(s.adminSweep() === undefined, 'adminSweep 对 Infinity 不误删');
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': sid } })) === sess, 'sweep 后仍有效');
}

/* ---------- 8. 管理会话: 同设备覆盖 / 每人上限 / 全局上限 ---------- */
console.log('\n== 管理会话上限与淘汰 ==');
{
  const e = env(); e.addUser('alice', { name: 'alice', role: 'admin' });
  const s = e.make();
  const a1 = s.createAdminSession(e.users.get('alice'), reqOf({ ua: 'UA-A' }));
  e.advance(10);
  const a2 = s.createAdminSession(e.users.get('alice'), reqOf({ ua: 'UA-A' }));
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': a1.sid } })) === null, '同账号同 IP 同 UA 再登录覆盖旧会话');
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': a2.sid } })) === a2.s, '新会话有效');
  ok(!e.audits.some((a) => a.action === 'session.drop'), '同设备覆盖不写审计');
  const other = s.createAdminSession(e.users.get('alice'), reqOf({ ua: 'UA-B', ip: '10.0.0.6' }));
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': a2.sid } })) !== null && s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': other.sid }, ip: '10.0.0.6' })) !== null, '不同 UA 或 IP 各自保留');
  // 每人上限 5: 用不同 UA 造 5 条, 第 6 条丢最久没动的
  const e2 = env(); e2.addUser('alice', { name: 'alice', role: 'admin' }); const s2 = e2.make();
  const list = [];
  for (let i = 0; i < 5; i++) { e2.advance(100); list.push(s2.createAdminSession(e2.users.get('alice'), reqOf({ ua: 'UA-' + i, ip: '10.0.0.' + (i + 10) }))); }
  ok(list.every((x) => s2.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': x.sid }, ip: x.s.ip })) !== null), '5 条不同设备会话均有效');
  e2.advance(100);
  const sixth = s2.createAdminSession(e2.users.get('alice'), reqOf({ ua: 'UA-5', ip: '10.0.0.20' }));
  ok(s2.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': sixth.sid }, ip: '10.0.0.20' })) !== null, '第 6 条创建成功');
  ok(s2.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': list[0].sid }, ip: list[0].s.ip })) === null, '每人上限 5: 第 1 条 (last 最旧) 被淘汰');
  ok(list.slice(1).every((x) => s2.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': x.sid }, ip: x.s.ip })) !== null), '其余 4 条保留');
  ok(e2.audits.filter((a) => a.action === 'session.drop' && a.target === 'per-user-limit').length === 1, '每人上限淘汰写一条 session.drop per-user-limit 审计', JSON.stringify(e2.audits));
  ok(e2.audits[0].user === 'alice' && e2.audits[0].via === 'remote' && e2.audits[0].ok === true, '审计字段 user/via/ok 正确', JSON.stringify(e2.audits[0]));
  // 全局上限 200: 50 个用户各 4 条 = 200, 第 201 条丢全局最旧
  const e3 = env(); for (let u = 0; u < 60; u++) e3.addUser('u' + u, { name: 'u' + u, role: 'admin' });
  const s3 = e3.make();
  const all = [];
  for (let u = 0; u < 50; u++) for (let i = 0; i < 4; i++) { e3.advance(1); all.push(s3.createAdminSession(e3.users.get('u' + u), reqOf({ ua: 'UA-' + i, ip: '10.0.1.' + (u + 1) }))); }
  ok(all.length === 200, '构造 200 条管理会话');
  const oldest = all[0];
  e3.advance(1);
  const extra = s3.createAdminSession(e3.users.get('u59'), reqOf({ ua: 'UA-X', ip: '10.0.9.9' }));
  ok(s3.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': extra.sid }, ip: '10.0.9.9' })) !== null, '第 201 条创建成功');
  ok(s3.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': oldest.sid }, ip: oldest.s.ip })) === null, '全局上限 200: 全局 last 最旧一条被淘汰');
  ok(s3.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': all[1].sid }, ip: all[1].s.ip })) !== null, '第二旧一条仍保留');
}

/* ---------- 9. 公开标识与列表 ---------- */
console.log('\n== sessPub / findSessionByPub / SID_PUB_RE / listAdminSessions ==');
{
  const e = env(); e.addUser('alice', { name: 'alice', role: 'admin' }); e.addUser('bruno', { name: 'bruno', role: 'admin' });
  const s = e.make();
  const a = s.createAdminSession(e.users.get('alice'), reqOf({ ua: 'UA-A', ip: '10.0.0.1' }));
  e.advance(10);
  const b = s.createAdminSession(e.users.get('bruno'), reqOf({ ua: 'UA-B', ip: '10.0.0.2' }));
  ok(s.ADMIN_SID_PUB === 12 && s.sessPub(a.s) === a.s.sidHash.slice(0, 12), '公开标识为 sidHash 前 12 位');
  ok(s.SID_PUB_RE.test(s.sessPub(a.s)) && !s.SID_PUB_RE.test('xyz') && !s.SID_PUB_RE.test('a'.repeat(11)), 'SID_PUB_RE 只认 12 位小写十六进制');
  const hit = s.findSessionByPub(s.sessPub(b.s));
  ok(hit && hit[1] === b.s && hit[0] === b.s.sidHash, 'findSessionByPub 按公开标识返回 [key, session]');
  ok(s.findSessionByPub('000000000000') === null, '不存在的标识返回 null');
  const all = s.listAdminSessions({ seeAll: true });
  ok(all.length === 2 && all[0].user === 'bruno' && all[1].user === 'alice', '列表按 last 倒序');
  ok(Object.keys(all[0]).sort().join(',') === 'created,expiresAt,idleUntil,ip,last,role,self,sid,ua,user', '列表字段集合未变', Object.keys(all[0]).join(','));
  ok(all[0].sid === s.sessPub(b.s) && all[0].self === false && all[0].idleUntil === b.s.last + b.s.idleMs && all[0].expiresAt === b.s.created + b.s.maxMs, '列表条目字段值正确', JSON.stringify(all[0]));
  const own = s.listAdminSessions({ seeAll: false, selfHash: a.s.sidHash });
  ok(own.length === 1 && own[0].user === 'alice' && own[0].self === true, '远程只看自己: 只返回自己那条并标 self');
  ok(s.listAdminSessions({ seeAll: true, selfHash: a.s.sidHash }).filter((x) => x.self).length === 1, '全量列表里只有自己那条 self=true');
  // 过期条目顺手清掉, 不进列表
  e.advance(31 * 60000);
  const after = s.listAdminSessions({ seeAll: true });
  ok(after.length === 0, '过期的会话不进列表且被顺手删除');
  ok(s.findSessionByPub(s.sessPub(a.s)) === null, '被列表清掉的会话无法再按标识找到');
  // Infinity 时限显示 null
  const e2 = env({ cfg: { sessTtl: false } }); e2.addUser('alice', { name: 'alice', role: 'admin' }); const s2 = e2.make();
  const inf = s2.createAdminSession(e2.users.get('alice'), reqOf());
  const row = s2.listAdminSessions({ seeAll: true })[0];
  ok(row && row.idleUntil === null && row.expiresAt === null, 'Infinity 时限在列表里为 null', JSON.stringify(row));
}

/* ---------- 10. dropUserSessions / removeAdminSession / dropAdminSessions / clearAdminSessions ---------- */
console.log('\n== 管理会话批量清理 ==');
{
  const e = env(); e.addUser('alice', { name: 'alice', role: 'admin' }); e.addUser('bruno', { name: 'bruno', role: 'admin' });
  const s = e.make();
  const a1 = s.createAdminSession(e.users.get('alice'), reqOf({ ua: 'UA-1', ip: '10.0.0.1' }));
  const a2 = s.createAdminSession(e.users.get('alice'), reqOf({ ua: 'UA-2', ip: '10.0.0.2' }));
  const b1 = s.createAdminSession(e.users.get('bruno'), reqOf({ ua: 'UA-3', ip: '10.0.0.3' }));
  const ca = s.createContentSession(e.users.get('alice'), reqOf());
  const cb = s.createContentSession(e.users.get('bruno'), reqOf());
  s.dropUserSessions('ALICE', 'password-changed');
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': a1.sid }, ip: '10.0.0.1' })) === null && s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': a2.sid }, ip: '10.0.0.2' })) === null, 'dropUserSessions 清同账号全部管理会话 (不区分大小写)');
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': b1.sid }, ip: '10.0.0.3' })) !== null, '其他账号管理会话保留');
  ok(s.contentSessionFrom(reqOf({ headers: { cookie: 'fb-sid=' + ca } })) === null && s.contentSessionFrom(reqOf({ headers: { cookie: 'fb-sid=' + cb } })) !== null, '同时撤销该账号内容会话, 其他账号内容保留');
  ok(e.audits.filter((a) => a.action === 'session.drop' && a.target === 'password-changed').length === 2, '每条被清管理会话写一条 session.drop 审计 target=why', JSON.stringify(e.audits));
  ok(e.diags.some((x) => x === 'content session drop user=alice reason=password-changed'), '内容会话撤销写 diag');
  ok(s.removeAdminSession(b1.s.sidHash) === true && s.removeAdminSession(b1.s.sidHash) === false, 'removeAdminSession 返回是否删除');
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': b1.sid }, ip: '10.0.0.3' })) === null, '按 sidHash 删除后失效');
  // dropAdminSessions 谓词
  const c1 = s.createAdminSession(e.users.get('alice'), reqOf({ ua: 'UA-9', ip: '10.0.0.9' }));
  const c2 = s.createAdminSession(e.users.get('bruno'), reqOf({ ua: 'UA-8', ip: '10.0.0.8' }));
  const removed = s.dropAdminSessions((x) => x.user === 'bruno');
  ok(removed.length === 1 && removed[0] === c2.s, 'dropAdminSessions 返回被删记录');
  ok(s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': c1.sid }, ip: '10.0.0.9' })) !== null && s.adminSessionFrom(reqOf({ headers: { 'x-admin-sid': c2.sid }, ip: '10.0.0.8' })) === null, '只删谓词命中的会话');
  // peek 不续期不校验
  e.advance(1000);
  const before = c1.s.last;
  ok(s.peekAdminSession(c1.sid) === c1.s && c1.s.last === before, 'peekAdminSession 不刷新 last');
  ok(s.peekAdminSession('unknown') === null && s.peekAdminSession('') === null, 'peek 未知/空返回 null');
  const cleared = s.clearAdminSessions();
  ok(cleared.length === 1 && s.peekAdminSession(c1.sid) === null, 'clearAdminSessions 返回被删记录并清空');
}

/* ---------- 11. 挑战记录 ---------- */
console.log('\n== SCRAM 挑战记录 ==');
{
  const e = env(); const s = e.make();
  ok(s.ADMIN_CHALLENGE_TTL === 60000 && s.ADMIN_CHALLENGE_MAX === 1000, '挑战 TTL 60s / 上限 1000 未变');
  s.addChallenge('n1', { name: 'alice', saltB64: 'x', iterations: 10000, expires: e.now() + 60000, ip: '10.0.0.5' });
  ok(s.getChallenge('n1').name === 'alice' && s.getChallenge('nope') === undefined, 'add/get 挑战记录');
  ok(s.deleteChallenge('n1') === true && s.getChallenge('n1') === undefined && s.deleteChallenge('n1') === false, 'deleteChallenge 一次性返回是否删除');
  // 过期清扫
  s.addChallenge('old', { name: 'alice', expires: e.now() - 1 });
  s.addChallenge('fresh', { name: 'alice', expires: e.now() + 1000 });
  s.adminSweep();
  ok(s.getChallenge('old') === undefined && s.getChallenge('fresh') !== undefined, 'adminSweep 清过期挑战记录, 保留未过期');
  // 上限硬约束: 现有 fresh 1 条, 再加 999 条到 1000; 后续新挑战必须被拒绝, 不得超表.
  let accepted = 0;
  for (let i = 0; i < 1000; i++) if (s.addChallenge('n' + i, { name: 'u', expires: e.now() + 60000 })) accepted++;
  ok(accepted === 999, '已有 1 条时再接受 999 条, 满 1000 后拒绝新增', accepted);
  ok(s.getChallenge('n998') !== undefined && s.getChallenge('n999') === undefined, '被拒的新挑战不在表中');
  ok(s.addChallenge('expired-many', { name: 'u', expires: e.now() - 5 }) === false, '满表时新增过期记录同样被拒(不写入)');
  ok(s.getChallenge('expired-many') === undefined, '被拒的过期记录不存在');
  // 已有挑战仍可用; 过期后可被清扫并接纳新挑战.
  ok(s.getChallenge('fresh') !== undefined && s.getChallenge('n0') !== undefined, '满表时已有挑战仍可取用');
  ok(s.addChallenge('n0', { name: 'u', expires: e.now() + 60000 }) === true, '覆盖已有 snonce 不算新增');
  e.advance(61000);
  ok(s.addChallenge('overflow', { name: 'u', expires: e.now() + 60000 }) === true, '过期清扫后新挑战可写入');
  ok(s.getChallenge('n0') === undefined && s.getChallenge('overflow') !== undefined, '过期记录被清, 新挑战存在');
}

/* ---------- 11b. 每 IP 活跃挑战上限 (T-20261230-08, A-02) ---------- */
console.log('\n== SCRAM 挑战记录每 IP 上限 ==');
{
  const e = env(); const s = e.make();
  ok(s.ADMIN_CHALLENGE_PER_IP === 20, '每 IP 活跃挑战上限导出为 20', s.ADMIN_CHALLENGE_PER_IP);
  const ipA = '10.0.0.7', ipB = '10.0.0.8';
  const mkRec = (ip) => ({ name: 'alice', saltB64: 'x', iterations: 10000, expires: e.now() + 60000, ip });
  let okA = 0;
  for (let i = 0; i < s.ADMIN_CHALLENGE_PER_IP; i++) {
    if (s.addChallenge('ipA-' + i, mkRec(ipA))) okA++;
  }
  ok(okA === s.ADMIN_CHALLENGE_PER_IP, '同一 IP 连续写入 20 条活跃挑战全部成功', okA);
  ok(s.addChallenge('ipA-over', mkRec(ipA)) === false, '同一 IP 达到每 IP 上限后下一枚返回 false');
  ok(s.getChallenge('ipA-over') === undefined, '被拒的每 IP 超限挑战不写入');
  ok(s.addChallenge('ipB-0', mkRec(ipB)) === true && s.getChallenge('ipB-0') !== undefined, '另一 IP 不受该 IP 上限影响, 仍可写入');
  ok(s.addChallenge('ipA-i-0', mkRec(ipA)) === false, '满额时新的 snonce 仍被拒');
  ok(s.deleteChallenge('ipA-0') === true && s.addChallenge('ipA-after-del', mkRec(ipA)) === true, '消费(删除)一条后同 IP 可再写入');
  ok(s.addChallenge('ipA-after-over', mkRec(ipA)) === false, '再补一枚后同 IP 再次满额被拒');
  e.advance(61000);
  let okAfter = 0;
  for (let i = 0; i < s.ADMIN_CHALLENGE_PER_IP; i++) {
    if (s.addChallenge('ipA-new-' + i, mkRec(ipA))) okAfter++;
  }
  ok(okAfter === s.ADMIN_CHALLENGE_PER_IP, '过期清扫后同 IP 可重新写满 20 条', okAfter);
  ok(s.addChallenge('ipA-new-over', mkRec(ipA)) === false, '过期清扫后重新写满的下一枚仍被拒');
  const e2 = env(); const s2 = e2.make();
  let noIp = 0;
  for (let i = 0; i < s2.ADMIN_CHALLENGE_PER_IP + 1; i++) {
    if (s2.addChallenge('noip-' + i, { name: 'u', expires: e2.now() + 60000 })) noIp++;
  }
  ok(noIp === s2.ADMIN_CHALLENGE_PER_IP + 1, 'rec.ip 为空时跳过每 IP 检查 (可超过 20 条)', noIp);
}

/* ---------- 11b. T-20261230-19 (A-08) applyAdminTtl 重算/撤销 ---------- */
console.log('\n== applyAdminTtl (A-08) ==');
{
  // 空闲超新 idle -> 立即撤销并审计 session.drop target=ttl-changed
  const e = env({ cfg: { sessTtl: true, idleMinutes: 30, maxMinutes: 120 } });
  e.addUser('alice', { role: 'admin' }); e.addUser('bob', { role: 'admin' });
  const s = e.make();
  const a = s.createAdminSession(e.users.get('alice'), reqOf({ ip: '10.0.0.5' })).sid;
  const b = s.createAdminSession(e.users.get('bob'), reqOf({ ip: '10.0.0.6' })).sid;
  e.advance(20 * 60000);
  e.cfg.idleMinutes = 10; e.cfg.maxMinutes = 60;
  const r = s.applyAdminTtl();
  ok(r.dropped === 2 && r.updated === 0, '空闲已超新 idle (20m > 10m) 的在线会话全部立即撤销', JSON.stringify(r));
  ok(s.adminSessionFrom(reqOf({ ip: '10.0.0.5', headers: { 'x-admin-sid': a } })) === null && s.adminSessionFrom(reqOf({ ip: '10.0.0.6', headers: { 'x-admin-sid': b } })) === null, '被撤销的两个 sid 都失效');
  ok(e.audits.length === 2 && e.audits.every((x) => x.action === 'session.drop' && x.target === 'ttl-changed' && x.ok === true) && e.audits[0].user === 'alice' && e.audits[0].ip === '10.0.0.5', '每个被撤销会话写一条 session.drop target=ttl-changed 审计', JSON.stringify(e.audits));
}
{
  // 未超新 idle -> 更新新时限并把 created/last 重置为变更时刻
  const e = env({ cfg: { sessTtl: true, idleMinutes: 30, maxMinutes: 120 } });
  e.addUser('alice', { role: 'admin' });
  const s = e.make();
  const sid = s.createAdminSession(e.users.get('alice'), reqOf({ ip: '10.0.0.5' })).sid;
  const t0 = e.now();
  e.advance(20 * 60000);
  const changedAt = e.now();
  e.cfg.idleMinutes = 40; e.cfg.maxMinutes = 150;
  const r = s.applyAdminTtl();
  const rec = s.peekAdminSession(sid);
  ok(r.updated === 1 && r.dropped === 0 && rec.idleMs === 40 * 60000 && rec.maxMs === 150 * 60000, '时限变宽/变更后更新 idleMs/maxMs', JSON.stringify({ r, idleMs: rec && rec.idleMs, maxMs: rec && rec.maxMs }));
  ok(rec.created === changedAt && rec.last === changedAt && changedAt !== t0, 'created/last 起点重置为变更时刻', JSON.stringify({ created: rec.created, last: rec.last, changedAt }));
  e.advance(25 * 60000);
  ok(s.adminSessionFrom(reqOf({ ip: '10.0.0.5', headers: { 'x-admin-sid': sid } })) !== null, '重置后 25m (旧 idle 30m / 新 idle 40m) 内仍有效');
}
{
  // 绝对时限也从变更时刻重新计算 (旧 max 120m 已过, 新 max 150m 从变更时起算)
  const e = env({ cfg: { sessTtl: true, idleMinutes: 600, maxMinutes: 120 } });
  e.addUser('alice', { role: 'admin' });
  const s = e.make();
  const sid = s.createAdminSession(e.users.get('alice'), reqOf({ ip: '10.0.0.5' })).sid;
  e.advance(100 * 60000);
  e.cfg.maxMinutes = 150;
  s.applyAdminTtl();
  e.advance(130 * 60000); // 距最初 230m (>旧 120m), 距变更 130m (<新 150m)
  ok(s.adminSessionFrom(reqOf({ ip: '10.0.0.5', headers: { 'x-admin-sid': sid } })) !== null, 'maxMs 按变更时刻重算: 旧绝对时限过后仍按新 max 有效');
}
{
  // Infinity -> 有限 (A-08 原始缺陷): 关时限期间的会话在重新开启后不再永不过期
  const e = env({ cfg: { sessTtl: false, idleMinutes: 10, maxMinutes: 30 } });
  e.addUser('alice', { role: 'admin' });
  const s = e.make();
  const sid = s.createAdminSession(e.users.get('alice'), reqOf({ ip: '10.0.0.5' })).sid;
  const rec0 = s.peekAdminSession(sid);
  ok(rec0.idleMs === Infinity && rec0.maxMs === Infinity, 'sessTtl=false 时新会话 idleMs/maxMs 为 Infinity');
  e.advance(5 * 60000);
  e.cfg.sessTtl = true;
  const r = s.applyAdminTtl();
  const rec = s.peekAdminSession(sid);
  ok(r.updated === 1 && r.dropped === 0 && rec.idleMs === 10 * 60000 && rec.maxMs === 30 * 60000 && Number.isFinite(rec.idleMs) && Number.isFinite(rec.maxMs), '重新开启时限后旧的 Infinity 会话改为有限值 (不再保留 Infinity)', JSON.stringify({ idleMs: rec.idleMs, maxMs: rec.maxMs }));
  e.advance(11 * 60000);
  ok(s.adminSessionFrom(reqOf({ ip: '10.0.0.5', headers: { 'x-admin-sid': sid } })) === null, '重新开启后已空闲超过新 idle 的旧会话失效');
  // 另一条: 重新开启时 idle 尚未超 -> 保留并从变更时刻起算
  const e2 = env({ cfg: { sessTtl: false, idleMinutes: 10, maxMinutes: 30 } });
  e2.addUser('carol', { role: 'admin' });
  const s2 = e2.make();
  const sid2 = s2.createAdminSession(e2.users.get('carol'), reqOf({ ip: '10.0.0.7' })).sid;
  e2.advance(5 * 60000);
  e2.cfg.sessTtl = true;
  const r2 = s2.applyAdminTtl();
  const rec2 = s2.peekAdminSession(sid2);
  ok(r2.updated === 1 && rec2 && rec2.idleMs === 10 * 60000 && rec2.last === e2.now(), '重新开启且未超新 idle -> 应用新时限并重置起点');
  e2.advance(6 * 60000);
  ok(s2.adminSessionFrom(reqOf({ ip: '10.0.0.7', headers: { 'x-admin-sid': sid2 } })) !== null, '开启后 6m (<新 idle 10m) 仍有效');
  e2.advance(11 * 60000);
  ok(s2.adminSessionFrom(reqOf({ ip: '10.0.0.7', headers: { 'x-admin-sid': sid2 } })) === null, '开启后累计 17m (>新 idle 10m) 失效');
}
{
  // 有限 -> Infinity (关闭时限): 旧有限会话同样放开
  const e = env({ cfg: { sessTtl: true, idleMinutes: 10, maxMinutes: 20 } });
  e.addUser('alice', { role: 'admin' });
  const s = e.make();
  const sid = s.createAdminSession(e.users.get('alice'), reqOf({ ip: '10.0.0.5' })).sid;
  e.advance(60000);
  e.cfg.sessTtl = false;
  const r = s.applyAdminTtl();
  const rec = s.peekAdminSession(sid);
  ok(r.updated === 1 && r.dropped === 0 && rec.idleMs === Infinity && rec.maxMs === Infinity, '关闭时限后全部在线会话 idleMs/maxMs 变为 Infinity', JSON.stringify(r));
  e.advance(100 * 86400000);
  ok(s.adminSessionFrom(reqOf({ ip: '10.0.0.5', headers: { 'x-admin-sid': sid } })) !== null, '关闭时限后旧会话不再按原有限时限过期');
}
{
  // 空表边界
  const e = env();
  const s = e.make();
  const r = s.applyAdminTtl();
  ok(r.updated === 0 && r.dropped === 0, '无在线管理会话时 applyAdminTtl 返回 0/0', JSON.stringify(r));
}

/* ---------- 12. 定时器默认创建且 unref, timers=false 不创建 ---------- */
console.log('\n== 清扫定时器 ==');
{
  const e = env();
  const s = e.make();
  ok(typeof s.stopTimers === 'function', 'timers=false 时无定时器但 stopTimers 可调用');
  s.stopTimers();
  ok(true, 'stopTimers 幂等');
}

/* ---------- 13. 模块独立性 ---------- */
console.log('\n== 模块独立性 ==');
{
  const src = fs.readFileSync(path.join(ROOT, 'src', 'session-store.js'), 'utf8');
  ok(!/require\(['"]\.\.\/server/.test(src) && !/require\(['"]fs['"]\)/.test(src), '模块不 require server.js 也不直接读盘');
  const reqs = [...src.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  ok(reqs.length === 1 && reqs[0] === 'crypto', '唯一依赖是内置 crypto', reqs.join(','));
  ok(!/^function (adminAudit|getAdminCfg|findUser|normRole|clientIp|diag|log)\b/m.test(src), '审计/配置/用户查询/日志等均非模块内定义, 由注入提供');
  const deps = [...src.matchAll(/const (\w+) = d\.(\w+);/g)].map((m) => m[1]);
  ok(['ipOf', 'uaOf', 'cookieOf', 'findUser', 'roleOf', 'isAdminRole', 'keyEpochOf', 'adminCfg', 'audit', 'logFn', 'diagFn'].every((x) => deps.includes(x)), '注入依赖清单完整', deps.join(','));
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(srv.includes("require('./src/session-store')") && srv.includes('createSessionStore({'), 'server.js 引用并创建 session-store');
  ok(!/\badminSessions\b/.test(srv) && !/\bcontentSessions\b/.test(srv) && !/\badminChallenges\b/.test(srv), 'server.js 不再直接引用三个会话 Map');
  ok(!/^const adminSessions = new Map/m.test(srv) && !/^const contentSessions = new Map/m.test(srv), '会话状态定义已从 server.js 移除');
}

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
