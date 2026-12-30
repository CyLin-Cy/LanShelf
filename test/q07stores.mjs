/* T-20261218-10 (Q-07 D1/D2/D3): explicit domain stores (public/sp-stores.js) and
   host shell helpers (public/sp-shell.js) unit tests. Pure Node, no browser.
   Covers:
     - createSpDomains apply/reset/signature for config/cache/search/admin/folders/users/audit;
     - identity reset clears identity-derived fields and keeps remoteEnabled/me.viaLocal;
     - resolveHost + firstFailure labels; createShell notice/clear with a tiny fake DOM.
   Usage: node test/q07stores.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createSpDomains, resetSpecHadData } = require(path.join(ROOT, 'public', 'sp-stores.js'));
const { resolveHost, firstFailure, createShell } = require(path.join(ROOT, 'public', 'sp-shell.js'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 300)); }
};

const merge = (slot, patch) => {
  if (!slot || !patch) return slot;
  for (const k of Object.keys(patch)) {
    if (k === 'auto' && patch.auto && typeof patch.auto === 'object' && slot.auto && typeof slot.auto === 'object') {
      for (const kk of Object.keys(patch.auto)) slot.auto[kk] = Object.assign({}, slot.auto[kk] || {}, patch.auto[kk] || {});
    } else slot[k] = patch[k];
  }
  return slot;
};
const stable = (v, domain, skip, pfx) => {
  if (v === null || v === undefined) return '~';
  if (Array.isArray(v)) return '[' + v.map((x) => stable(x, domain, skip, pfx)).join(',') + ']';
  if (typeof v === 'object') {
    const out = [];
    for (const k of Object.keys(v).sort()) {
      const child = pfx ? pfx + '.' + k : k;
      if (skip && skip.has(domain + ':' + child)) continue;
      out.push(JSON.stringify(k) + ':' + stable(v[k], domain, skip, child));
    }
    return '{' + out.join(',') + '}';
  }
  return String(v);
};
const skip = new Set(['everything:checkedAt']);

function freshSp() {
  return { cfg: null, admin: false, sec: 'cue', thumb: {}, search: null, audit: { health: null }, adm: null, sess: [], admTarget: '', admUnit: '' };
}

console.log('== 1. config / cache / search / admin / folders / users / audit stores ==');
{
  const sp = freshSp();
  const D = createSpDomains({ sp, merge, stable, skip: () => skip });
  ok(Object.keys(D).join(',') === 'config,cache,search,admin,folders,users,audit,identity', 'eight domain stores exported', Object.keys(D).join(','));

  D.config.applyCfg({ folders: [], overrides: {} });
  D.config.setAdmin(true);
  ok(sp.cfg && sp.admin === true && D.config.getCfg() === sp.cfg, 'config store writes cfg/admin');

  D.cache.applyThumb({ a: 1, auto: { thumb: { on: true, value: 2 }, cover: { on: false } } });
  D.cache.applyThumb({ auto: { thumb: { value: 5 } } });
  ok(sp.thumb.a === 1 && sp.thumb.auto.thumb.on === true && sp.thumb.auto.thumb.value === 5 && sp.thumb.auto.cover.on === false, 'cache.applyThumb deep-merges auto per class and keeps siblings');
  D.cache.applyPlaycfg({ transcoder: 'software' });
  ok(sp.thumb.transcoder === 'software' && sp.playcfg.transcoder === 'software', 'cache.applyPlaycfg writes thumb and playcfg');
  D.cache.applyCovercfg({ covers: ['a.jpg'], auto: true });
  ok(sp.cfg.covers.join(',') === 'a.jpg' && sp.cfg.coverAuto === true && sp.covercfg.auto === true, 'cache.applyCovercfg writes cfg.covers/coverAuto and covercfg');
  D.cache.applyJobs({ jobs: [{ rel: 'x.mp4', pct: 10 }] });
  D.cache.applyConv({ convActive: 2 });
  ok(Array.isArray(sp.jobs) && sp.jobs.length === 1 && sp.jobs[0].rel === 'x.mp4', 'cache.applyJobs writes jobs slot');
  ok(sp.thumb.convActive === 2 && sp.thumb.a === 1, 'cache.applyConv writes convActive and keeps sibling thumb fields');
  ok(D.cache.signature('thumb') !== D.cache.signature('jobs') && D.cache.signature('conv') === D.cache.signature('thumb'), 'cache signatures are per key (jobs separate, conv tracks thumb)');

  D.search.applySearchCfg({ resultMax: 100 });
  ok(sp.search && sp.search.resultMax === 100 && sp.search.status && sp.searchCfgSig.resultMax === 100, 'search.applySearchCfg creates search slot/status and sig');
  D.search.applySridx({ scanning: true });
  ok(sp.search.status.scanning === true, 'search.applySridx merges into status');
  D.search.applyEverything({ ready: true, checkedAt: 1 });
  ok(sp.search.status.everything.ready === true && sp.search.status.everything.checkedAt === 1, 'search.applyEverything merges everything sub-slot');
  ok(D.search.signature('everything').indexOf('checkedAt') < 0, 'search.skip path omits everything:checkedAt from signature', D.search.signature('everything'));
  D.search.reset();
  ok(sp.search === null && sp.searchCfgSig === undefined, 'search.reset restores initial');

  D.admin.applyAdm({ remoteEnabled: true });
  D.admin.applySess({ sessions: [{ sid: 's1' }] });
  ok(sp.adm.remoteEnabled === true && sp.sess.length === 1 && sp.sess[0].sid === 's1', 'admin store writes adm/sess');

  D.folders.applyRoots({ folders: [{ path: 'G:\\' }], overrides: { 'G:\\': {} } });
  ok(sp.cfg.folders.length === 1 && sp.cfg.overrides && sp.foldersSig.folders.length === 1, 'folders.applyRoots writes cfg.folders/overrides and foldersSig');
  D.folders.applyBrowse({ hideSystem: true });
  ok(sp.hideSystem === true && sp.browseSig.hideSystem === true, 'folders.applyBrowse writes hideSystem and browseSig');

  D.users.apply({ users: [{ name: 'u1' }] });
  ok(sp.cfg.users.length === 1 && sp.usersSig.users.length === 1, 'users.apply writes cfg.users and usersSig');

  D.audit.applyHealth({ fails: 2 });
  ok(sp.audit.health.fails === 2, 'audit.applyHealth writes health snapshot');
  D.audit.reset();
  ok(sp.audit.health === null, 'audit.reset clears only health');
}

console.log('== 2. identity store reset matches spAuthClear semantics ==');
{
  const sp = freshSp();
  sp.auth = { sid: 'x', user: 'alice' };
  sp.admin = true;
  sp.adm = { remoteEnabled: true, userPerms: { a: true } };
  sp.sess = [{ sid: 'x' }];
  sp.admTarget = 'bob';
  sp.admUnit = { idle: 'minute' };
  sp.audit.health = { fails: 0 };
  sp.cfg = { admin: { remoteEnabled: true, remotePerms: { a: true } }, me: { viaLocal: true, user: 'alice', role: 'admin', admin: true }, folders: [{ path: 'G:\\' }] };
  const D = createSpDomains({ sp, merge, stable });
  D.identity.reset();
  ok(sp.auth === null && sp.admin === false && sp.adm === null && sp.sess.length === 0 && sp.admTarget === '' && sp.admUnit === '', 'identity fields cleared');
  ok(sp.audit.health === null, 'audit health cleared with identity');
  ok(sp.cfg.admin.remoteEnabled === true && Object.keys(sp.cfg.admin).join(',') === 'remoteEnabled', 'cfg.admin keeps only remoteEnabled');
  ok(sp.cfg.me.user === null && sp.cfg.me.role === null && sp.cfg.me.admin === false && sp.cfg.me.viaLocal === true, 'cfg.me keeps viaLocal and clears user/role/admin');
  ok(sp.cfg.folders.length === 1, 'non-identity cfg fields kept');
}

console.log('== 3. shell helpers (public/sp-shell.js) ==');
{
  ok(resolveHost(true) === 'settings' && resolveHost(false) === 'home', 'resolveHost maps settings flag to explicit host name');
  ok(firstFailure(false).kind === 'error' && firstFailure(true).kind === 'stale', 'firstFailure distinguishes first failure and refresh failure');
  ok(firstFailure(true).label.indexOf('上次') >= 0 && firstFailure(false).label.indexOf('失败') >= 0, 'labels describe stale data vs failure');

  // tiny fake DOM
  const nodes = new Map();
  function mkEl(tag) {
    const el = { tagName: tag.toUpperCase(), id: '', className: '', dataset: {}, attributes: {}, children: [], hidden: false, _text: '', parentNode: null,
      setAttribute(k, v) { this.attributes[k] = v; }, getAttribute(k) { return this.attributes[k]; },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      insertBefore(c, ref) { c.parentNode = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); if (c && c.id) nodes.set(c.id, c); return c; },
      get firstChild() { return this.children[0] || null; }, get nextSibling() { if (!this.parentNode) return null; const a = this.parentNode.children; return a[a.indexOf(this) + 1] || null; },
      set textContent(v) { this._text = String(v); this.children = []; }, get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
      addEventListener() {},
    };
    return el;
  }
  const doc = { createElement: (t) => mkEl(t), createTextNode: (s) => ({ textContent: String(s), children: [] }), getElementById: (id) => nodes.get(id) || null };
  const sections = {};
  for (const sec of ['search', 'folders']) {
    const wrap = mkEl('section');
    const head = mkEl('div'); head.className = 'sp-sechd';
    const body = mkEl('div'); body.id = 'sp' + sec + 'Body';
    wrap.appendChild(head); wrap.appendChild(body);
    const el = mkEl('div'); el.id = sec + 'Wrap';
    wrap.querySelector = (sel) => (sel === '.sp-sechd' ? head : null);
    sections[sec] = wrap;
  }
  let retried = [];
  const shell = createShell({ doc, getSectionEl: (sec) => sections[sec] || null, retry: (sec) => retried.push(sec) });
  shell.notice('search', '加载失败: boom', 'error');
  const el = nodes.get('secNotice-search');
  ok(el && el.hidden === false && el.dataset.kind === 'error' && el.className.indexOf('sp-sec-notice') >= 0, 'notice inserts #secNotice-<sec> after header');
  ok(el.textContent.indexOf('加载失败: boom') >= 0, 'notice text contains label and message', el.textContent);
  ok(el.textContent.indexOf('undefined') < 0, 'notice text has no undefined label prefix (D2-1 regression)', el.textContent);
  const btn = el.children[el.children.length - 1];
  ok(btn && btn.tagName === 'BUTTON' && btn.textContent === '重试', 'notice has retry button');
  btn.onclick();
  ok(retried.join(',') === 'search' && el.hidden === true && !shell.secState('search'), 'clicking retry clears notice and calls retry callback');
  shell.notice('folders', '刷新失败: x', 'stale');
  ok(nodes.get('secNotice-folders').dataset.kind === 'stale' && nodes.get('secNotice-folders').hidden === false, 'stale notice painted on another section');
  ok(nodes.get('secNotice-folders').textContent.indexOf('undefined') < 0 && nodes.get('secNotice-folders').textContent.indexOf('刷新失败') >= 0, 'stale notice uses refresh-failure label without undefined', nodes.get('secNotice-folders').textContent);
  shell.clear('folders');
  ok(nodes.get('secNotice-folders').hidden === true && shell.secState('folders') === null, 'clear hides notice');
  // index.html / server wiring static checks
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  ok(html.indexOf('<script src="/sp-stores.js"></script>') > 0 && html.indexOf('<script src="/sp-shell.js"></script>') > 0, 'index.html loads sp-stores.js and sp-shell.js');
  ok(html.indexOf('const SP_DOMAINS = createSpDomains(') > 0 && html.indexOf('const SHELL = createShell(') > 0 && html.indexOf('const HOST = resolveHost(SET_DOC)') > 0, 'index.html wires SP_DOMAINS/SHELL/HOST');
  ok(html.indexOf('SP_DOMAINS.identity.reset();') > 0, 'spAuthClear routes identity reset through store');
  ok(html.indexOf('SP.thumb = spSyncMerge(SP.thumb || {}, patch)') < 0, 'spec apply bodies no longer write SP directly');
  ok(html.indexOf('SP_DOMAINS.cache.applyJobs(patch)') > 0 && html.indexOf('SP_DOMAINS.cache.applyConv(patch)') > 0, 'jobs and conv specs route through cache store');
  ok(html.indexOf('SP.jobs = patch.jobs') < 0 && html.indexOf('SP.thumb.convActive = patch.convActive') < 0, 'jobs and conv specs no longer write SP directly');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(srv.indexOf("'/sp-stores.js'") > 0 && srv.indexOf("'/sp-shell.js'") > 0 && srv.indexOf('<script src="/sp-stores.js"></script>') > 0 && srv.indexOf('<script src="/sp-shell.js"></script>') > 0, 'server.js serves and injects new scripts');
  const pkg = fs.readFileSync(path.join(ROOT, 'tools', 'dev', 'package.mjs'), 'utf8');
  ok(pkg.indexOf("'public/sp-stores.js'") > 0 && pkg.indexOf("'public/sp-shell.js'") > 0, 'package whitelist includes new public scripts');
}

/* Q-07 D2 续: 身份清理同时复位 SyncBus spec 的 hadData, 新身份首次失败不复用旧身份状态. */
{
  console.log('\n7. resetSpecHadData (identity cleanup clears hadData)');
  const specs = { config: { hadData: true, fail: { msg: 'x' }, other: 1 }, search: { fail: null }, audit: { hadData: false } };
  const n = resetSpecHadData(specs);
  ok(n === 2 && !Object.prototype.hasOwnProperty.call(specs.config, 'hadData') && !Object.prototype.hasOwnProperty.call(specs.audit, 'hadData'), 'resetSpecHadData deletes hadData from every spec', JSON.stringify({ n, keys: Object.keys(specs.config) }));
  ok(specs.config.fail && specs.config.fail.msg === 'x' && specs.config.other === 1 && specs.search.fail === null, 'resetSpecHadData keeps other spec fields');
  ok(resetSpecHadData(null) === 0 && resetSpecHadData({}) === 0 && resetSpecHadData({ a: null }) === 0, 'resetSpecHadData tolerates empty/non-object input');
  const htmlH = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  ok(htmlH.indexOf('resetSpecHadData(SyncBus.specs);') > 0, 'spAuthClear calls resetSpecHadData(SyncBus.specs) on identity cleanup');
}

/* Q-07 C-35: per-key store signatures are wired into SyncBus specs as the single signature source. */
{
  console.log('\n8. per-key store signatures and runtime spec wiring');
  const sp = {
    thumb: { a: 1 }, playcfg: { transcoder: 'software' }, covercfg: { covers: ['a.jpg'], auto: true }, jobs: [{ rel: 'a.mp4' }],
    search: { status: { scanning: true, everything: { checkedAt: 1, ready: true } } }, searchCfgSig: { engine: 'index' },
    adm: { remoteEnabled: true }, sess: ['s1'], foldersSig: { folders: [1] }, browseSig: { hideSystem: true }, usersSig: { users: [1] },
  };
  const D = createSpDomains({ sp, merge, stable, skip: () => skip });
  ok(D.cache.signature('thumb') !== D.cache.signature('playcfg') && D.cache.signature('playcfg') !== D.cache.signature('covercfg'), 'cache signatures isolate thumb/playcfg/covercfg');
  const beforePlay = D.cache.signature('playcfg');
  sp.thumb.a = 999;
  ok(D.cache.signature('playcfg') === beforePlay, 'playcfg signature does not change with thumb mutation');
  ok(D.search.signature('searchcfg') !== D.search.signature('sridx') && D.search.signature('sridx') !== D.search.signature('everything'), 'search signatures isolate searchcfg/sridx/everything');
  ok(D.search.signature('everything').indexOf('checkedAt') < 0, 'everything signature still skips checkedAt');
  ok(D.admin.signature('adm') !== D.admin.signature('sess'), 'admin/sess signatures are separate');
  const beforeAdm = D.admin.signature('adm');
  sp.sess.push('s2');
  ok(D.admin.signature('adm') === beforeAdm, 'adm signature does not change with sess mutation');
  ok(D.folders.signature('roots') !== D.folders.signature('browse'), 'roots/browse signatures are separate');
  const beforeRoots = D.folders.signature('roots');
  sp.browseSig.hideSystem = false;
  ok(D.folders.signature('roots') === beforeRoots, 'roots signature does not change with browse mutation');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const pairs = [
    ['cache', 'cleancfg'], ['cache', 'thumb'], ['cache', 'covercfg'], ['cache', 'playcfg'], ['cache', 'jobs'], ['cache', 'conv'],
    ['search', 'searchcfg'], ['search', 'sridx'], ['search', 'everything'], ['admin', 'adm'], ['admin', 'sess'],
    ['folders', 'roots'], ['folders', 'browse'], ['users', 'users'],
  ];
  for (const [domain, key] of pairs) ok(html.includes("sig: () => SP_DOMAINS." + domain + ".signature('" + key + "')"), 'spec uses store signature: ' + key);
  ok(html.indexOf("state: () => SP.covercfg") < 0 && html.indexOf("state: () => SP.playcfg") < 0 && html.indexOf("state: () => SP.jobs") < 0, 'migrated specs no longer derive sig from inline state');
}


/* T-20261230-17 (F-03/F-04/F-05) and T-20261230-27 (F-09..F-12): host frontend contract checks. */
{
  console.log('\n9. T17/T27 host sync and escaping contracts');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const shell = fs.readFileSync(path.join(ROOT, 'public', 'sp-shell.js'), 'utf8');
  const sliceFn = (name) => {
    const i = html.indexOf('function ' + name + '(');
    if (i < 0) return '';
    const rest = html.slice(i + 10);
    const m = rest.search(/\n(?:async )?function |\n\/\* -+ /);
    return m < 0 ? rest : rest.slice(0, m);
  };
  const loadSec = sliceFn('spLoadSec');
  const authClear = sliceFn('spAuthClear');
  const syncRun = sliceFn('spSyncRun');
  const clearFieldsFn = sliceFn('spSyncClearDirtyFields');
  const secRender = sliceFn('spSecRender');
  ok(loadSec.includes("if (spSyncHoldOnLoad('thumb')) return;") && loadSec.includes("if (spSyncHoldOnLoad('cache')) return;") && loadSec.includes("if (!spSyncHoldOnLoad('play')) spSecRender('play');") && loadSec.includes("if (spSyncHoldOnLoad('search')) return;"), 'F-03: spLoadSec gates thumb/cache/play/search through held check');
  ok(secRender.includes('spSyncHoldOnLoad(sec)') && secRender.includes('spRenderThumb()') && secRender.includes('spRenderCache()') && secRender.includes('spRenderPlay()') && secRender.includes('spRenderSearch()'), 'F-03: spSecRender checks held before direct section renders');
  ok(clearFieldsFn.includes('data-sync-dirty="1"') && clearFieldsFn.includes('data-sk') && html.includes('spSyncClearDirtyFields(clearSec, clearFields)'), 'F-04: per-field dirty clear helper is wired into spFetch');
  ok(html.includes("clearFields = ['spFfmpegPath']") && html.includes("clearFields = ['spf_name', 'spf_p1', 'spf_p2']") && html.includes("clearFields = '*'"), 'F-04: ffmpeg/users/defaults clear only their own fields');
  ok(authClear.includes('q.held = false') && authClear.includes('spSyncClearAllDirty()') && authClear.indexOf('q.held = false') < authClear.indexOf('spSyncClearAllDirty()'), 'F-05: spAuthClear releases held before clearing dirty marks');
  ok(syncRun.includes('let committed = false') && syncRun.includes('committed = true') && syncRun.includes('&& committed) spec.hadData = true'), 'F-09: hadData only set after spec.apply committed');
  ok(html.includes('firstFailure(prior)') && loadSec.includes('sp2.hadData') && loadSec.includes('if (!prior)') && loadSec.includes('SHELL.notice(sec, cls.label'), 'F-10: spLoadSec catch picks stale/error from prior hadData');
  const hashIdx = html.indexOf("addEventListener('hashchange'");
  const hashSeg = hashIdx < 0 ? '' : html.slice(hashIdx, hashIdx + 260);
  ok(hashSeg.includes("if (HOST !== 'home') return;"), 'F-11: hashchange handler returns early outside home host');
  ok(html.includes("const cssUrlEsc = (u) => String(u || '').replace(/'/g, '%27')"), 'F-12: cssUrlEsc helper defined');
  ok(html.includes('cssUrlEsc(thumbUrl(cover.rel, COVER_BG_W))') && html.includes('cssUrlEsc(u)') && html.includes('cssUrlEsc(job.url)') && !html.includes("backgroundImage = `url('${job.url}')") && !html.includes("background-image:url('${u}')"), 'F-12: CSS url sites all escape quotes and parentheses');
  ok(shell.includes("thumb: () => r.spRenderThumb()") && shell.includes("thumb: ['#spThumbBody']") && shell.includes("cache: ['#spCacheBody']"), 'T17: sp-shell keeps thumb render and container separate from cache');
}
console.log(`\nq07stores: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
