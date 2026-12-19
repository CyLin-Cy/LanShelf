'use strict';

/* T-20261218-12 (Q-06): GET/HEAD /api/admin/audit (incremental audit reader).
   Migrated from the inline branch in server.js handleAdminApi.
   Behavior kept identical:
     - non-GET/HEAD -> 405 + Allow: GET, HEAD, DELETE;
     - requires the audit permission before touching file state (no missing/size leak);
     - missing file -> 200 { size:0, off:0, next:0, text:'', rotated:false, missing:true, audit };
     - maxKB clamped 8..2048 (default 256), off clamped, off > size -> rotated fallback;
     - reads one extra byte before off to decide whether off is mid-line; mid-line drops
       the partial first line; trailing partial line is not consumed (unless single line
       fills the whole window);
     - JSONL lines formatted via auditFmt, bad lines redacted/cleaned;
     - response { size, off, next, text, rotated, more, audit }. */

const route = {
  path: '/api/admin/audit',
  methods: ['GET', 'HEAD'],
  onMethodMismatch: '405',
  auth: 'admin',
  perm: 'audit',
  note: 'incremental admin audit reader with byte offset and audit health snapshot',
  async handler(ctx) {
    const c = ctx || {};
    const req = c.req, res = c.res, u = c.u;
    if (c.method !== 'GET') return c.sendMethodNotAllowed(res, ['GET', 'HEAD', 'DELETE']);
    if (!c.admPerm(req, 'audit')) return c.sendError(res, 403, '未开放[管理审计]查看权限');
    let size = 0;
    try {
      const st = await c.fsp.stat(c.ADMIN_AUDIT_FILE);
      size = st.size;
    } catch {
      return c.sendJson(res, 200, { size: 0, off: 0, next: 0, text: '', rotated: false, missing: true, audit: c.auditHealthInfo() });
    }
    const max = c.clampInt(u.searchParams.get('maxKB'), 8, 2048, 256) * 1024;
    let off = u.searchParams.has('off')
      ? c.clampInt(u.searchParams.get('off'), 0, Number.MAX_SAFE_INTEGER, 0)
      : Math.max(0, size - max);
    let rotated = false;
    if (off > size) { off = Math.max(0, size - max); rotated = true; }

    const len = Math.min(max, size - off);
    if (len <= 0) return c.sendJson(res, 200, { size, off, next: off, text: '', rotated, audit: c.auditHealthInfo() });

    const back = off > 0 ? 1 : 0;
    const buf = Buffer.alloc(len + back);
    let fh = null;
    try {
      fh = await c.fsp.open(c.ADMIN_AUDIT_FILE, 'r');
      await fh.read(buf, 0, len + back, off - back);
    } catch (e) {
      return c.sendError(res, 500, '读审计失败:' + e.message);
    } finally {
      if (fh) { try { await fh.close(); } catch { /* ignore */ } }
    }
    const prevIsNl = back === 0 || buf[0] === 0x0a;
    const body = back ? buf.subarray(back) : buf;

    let raw = body.toString('utf8');
    if (off > 0 && !prevIsNl) {
      const nl = raw.indexOf('\n');
      if (nl >= 0) { off += Buffer.byteLength(raw.slice(0, nl + 1), 'utf8'); raw = raw.slice(nl + 1); }
    }
    let keep = raw;
    if (!keep.endsWith('\n')) {
      const i = keep.lastIndexOf('\n');
      keep = i >= 0 ? keep.slice(0, i + 1) : '';
      if (!keep && len >= max) keep = raw;
    }
    const next = off + Buffer.byteLength(keep, 'utf8');
    const text = keep.split('\n').filter((l) => l.trim()).map((l) => {
      try { return c.auditFmt(JSON.parse(l)); } catch { return c.redactLogSecrets(c.cleanLogText(l, 1000)); }
    }).join('\n');
    return c.sendJson(res, 200, {
      size, off, next, text: text ? text + '\n' : '', rotated, more: next < size, audit: c.auditHealthInfo(),
    });
  },
};

module.exports = { route };
