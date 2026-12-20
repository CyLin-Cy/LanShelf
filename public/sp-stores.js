/* LanShelf 前端显式域 store (T-20261218-10 Q-07 D1 第 1 步).
   纯数据层模块: 为主要数据域声明字段与初值, 提供读取, 字段级 apply(服务端 patch 写回),
   reset(域/身份清理) 与 signature(稳定签名). 不触达 DOM, 不发请求, 不调度定时器;
   调度/去重/生命周期仍归 SyncBus. 由 public/index.html 在主脚本前经经典 script 载入,
   Node 测试可直接 require (文件末尾有 module.exports 守卫).
   依赖注入: deps.sp (SP 对象), deps.merge (与 spSyncMerge 同语义的字段级合并),
   deps.stable (稳定序列化, 可选; 缺省 signature 返回 ''), deps.skip (返回易变字段排除集的函数, 可选). */
'use strict';

/* Q-07 D2 续 (残留 hadData 不随身份清理重置): 身份切换/退出时删除 SyncBus 各 spec 上的
   hadData 标记, 使新身份的首次加载失败仍按首次失败提示, 不复用上一身份的已加载状态.
   只删 hadData, 不改 fail/seq/busy 等调度状态; 返回被清除的 spec 数. */
function resetSpecHadData(specs) {
  if (!specs || typeof specs !== 'object') return 0;
  let n = 0;
  for (const k of Object.keys(specs)) {
    const s = specs[k];
    if (s && typeof s === 'object' && Object.prototype.hasOwnProperty.call(s, 'hadData')) { delete s.hadData; n++; }
  }
  return n;
}

/* Q-09 A2 (T-20261218-08): SyncBus default state factory extracted from index.html so
   tests can require the real initial state instead of slicing the inline literal.
   Each call returns an independent plain object with the same key order and defaults. */
function createSyncBus() {
  return {
    specs: {},        // key -> spec 注册表
    gen: 0,           // 全局作废号, 切分区(无参 leave)/关页(stop) +1
    timer: 0,         // 唯一心跳句柄 (幂等单实例, 每文档一份)
    tickMs: 250,      // 心跳周期
    dedup: {},        // 本轮请求级去重缓存 (URL -> Promise), tick 入口替换引用
    testFreeze: false,// 测试冻结: true 时 run 入口早退, 供注入式断言隔离总线
    conn: null,       // SSE AbortController, 文档级单连接
    connState: 'closed', // connecting / open / closed / auth / shutdown, 只供测试读取, 不进 sig
    stopped: false,   // 2026-12-15: 收到服务端关闭帧 {reason:'shutdown'} 后置真, 不再重连 (刷新页面才清)
    connSeq: 0,       // 连接代次, 断连与重连都 +1, 旧响应回来直接作废
    retryMs: 1000,    // 重连退避当前值, 成功收到事件后回到 1000
    retryTimer: 0,    // 重连定时器, 由 spSyncDisconnect 统一清掉
    renderQ: {},      // 分区级 render 合并 (16 轮 R6): sec -> {timer, seq, held}
    dirtyAt: {},      // dirty 节点首打标时间 (30s 超时兜底)
  };
}

function createSpDomains(deps) {
  const d = deps || {};
  const sp = d.sp;
  if (!sp || typeof sp !== 'object') throw new TypeError('createSpDomains: 缺少 sp 对象');
  const merge = typeof d.merge === 'function' ? d.merge : (slot, patch) => {
    if (!slot || !patch) return slot;
    for (const k of Object.keys(patch)) slot[k] = patch[k];
    return slot;
  };
  function signatureOf(value, domain) {
    if (typeof d.stable !== 'function') return '';
    const skip = typeof d.skip === 'function' ? d.skip() : d.skip;
    return d.stable(value, domain, skip || null, '');
  }
  function searchSlot() {
    if (!sp.search) sp.search = {};
    if (!sp.search.status) sp.search.status = {};
    return sp.search;
  }

  /* config: 设置页引导配置与管理员态. 字段/初值与 SP 字面量一致. */
  const config = {
    fields: ['cfg', 'admin'],
    initial() { return { cfg: null, admin: false }; },
    getCfg() { return sp.cfg; },
    applyCfg(cfg) { sp.cfg = cfg; },
    setAdmin(v) { sp.admin = !!v; },
    state() { return { cfg: sp.cfg, admin: sp.admin }; },
    signature(key) { return signatureOf(config.state(), key || 'config'); },
    reset() { const i = config.initial(); sp.cfg = i.cfg; sp.admin = i.admin; },
  };

  /* cache: 缓存分区与缩略图/封面/播放配置. 写回语义与 SyncBus 各 spec 的 apply 逐一对应. */
  const cache = {
    fields: ['thumb', 'playcfg', 'covercfg', 'jobs'],
    initial() { return { thumb: {}, playcfg: undefined, covercfg: undefined, jobs: undefined }; },
    applyThumb(patch) { sp.thumb = merge(sp.thumb || {}, patch); },
    applyPlaycfg(patch) { sp.thumb = merge(sp.thumb || {}, patch); sp.playcfg = patch; },
    applyCovercfg(patch) { sp.cfg = sp.cfg || {}; sp.cfg.covers = patch.covers; sp.cfg.coverAuto = patch.auto; sp.covercfg = patch; },
    applyJobs(patch) { sp.jobs = patch.jobs; },
    applyConv(patch) { sp.thumb = sp.thumb || {}; sp.thumb.convActive = patch.convActive; },
    state() { return sp.thumb || {}; },
    signature(key) {
      const k = key || 'thumb';
      if (k === 'covercfg') return signatureOf(sp.covercfg || {}, k);
      if (k === 'playcfg') return signatureOf(sp.playcfg || {}, k);
      if (k === 'jobs') return signatureOf(sp.jobs || [], k);
      if (k === 'conv') return signatureOf(sp.thumb || {}, k);
      return signatureOf(sp.thumb || {}, k);
    },
    reset() { const i = cache.initial(); sp.thumb = i.thumb; sp.playcfg = i.playcfg; sp.covercfg = i.covercfg; sp.jobs = i.jobs; },
  };

  /* search: 搜索配置与两项状态子槽 (sridx / everything). */
  const search = {
    fields: ['search', 'searchCfgSig'],
    initial() { return { search: null, searchCfgSig: undefined }; },
    applySearchCfg(patch) { merge(searchSlot(), patch); sp.searchCfgSig = patch; },
    applySridx(patch) { merge(searchSlot().status, patch); },
    applyEverything(patch) { const st = searchSlot().status; merge(st.everything || (st.everything = {}), patch); },
    state() { return sp.search || {}; },
    /* 与 SyncBus 的域签名同口径: everything 域只看 status.everything 子槽 (路径 'checkedAt'),
       sridx 域看 status; 其它键回落到整个 search 槽. */
    signature(key) {
      const k = key || 'sridx';
      if (k === 'searchcfg') return signatureOf(sp.searchCfgSig || {}, 'searchcfg');
      if (k === 'everything') return signatureOf((sp.search && sp.search.status && sp.search.status.everything) || {}, 'everything');
      if (k === 'sridx') return signatureOf((sp.search && sp.search.status) || {}, 'sridx');
      return signatureOf(sp.search || {}, k);
    },
    reset() { const i = search.initial(); sp.search = i.search; sp.searchCfgSig = i.searchCfgSig; },
  };

  /* admin: 远程管理配置快照, 会话清单与管理员页的界面选择态. */
  const admin = {
    fields: ['adm', 'sess', 'admTarget', 'admUnit'],
    initial() { return { adm: null, sess: [], admTarget: '', admUnit: '' }; },
    applyAdm(patch) { sp.adm = merge(sp.adm || {}, patch); },
    applySess(patch) { sp.sess = patch.sessions; },
    state() { return { adm: sp.adm || {}, sess: sp.sess || [] }; },
    signature(key) {
      const k = key || 'adm';
      if (k === 'sess') return signatureOf(sp.sess || [], 'sess');
      return signatureOf(sp.adm || {}, 'adm');
    },
    reset() { const i = admin.initial(); sp.adm = i.adm; sp.sess = i.sess; sp.admTarget = i.admTarget; sp.admUnit = i.admUnit; },
  };

  /* folders: 共享文件夹清单/覆盖规则与系统项隐藏开关. */
  const folders = {
    fields: ['foldersSig', 'browseSig', 'hideSystem'],
    initial() { return { foldersSig: undefined, browseSig: undefined, hideSystem: undefined }; },
    applyRoots(patch) { sp.cfg = sp.cfg || {}; sp.cfg.folders = patch.folders; sp.cfg.overrides = patch.overrides; sp.foldersSig = patch; },
    applyBrowse(patch) { sp.hideSystem = patch.hideSystem; sp.browseSig = patch; },
    state() { return { foldersSig: sp.foldersSig || {}, browseSig: sp.browseSig || {} }; },
    signature(key) {
      const k = key || 'roots';
      if (k === 'browse') return signatureOf(sp.browseSig || {}, 'browse');
      return signatureOf(sp.foldersSig || {}, 'roots');
    },
    reset() { const i = folders.initial(); sp.foldersSig = i.foldersSig; sp.browseSig = i.browseSig; sp.hideSystem = i.hideSystem; },
  };

  /* users: 账号清单 (写回 cfg.users). */
  const users = {
    fields: ['usersSig'],
    initial() { return { usersSig: undefined }; },
    apply(patch) { sp.cfg = sp.cfg || {}; sp.cfg.users = patch.users; sp.usersSig = patch; },
    state() { return sp.usersSig || {}; },
    signature() { return signatureOf(sp.usersSig || {}, 'users'); },
    reset() { sp.usersSig = undefined; },
  };

  /* audit: 管理审计流状态; 健康快照是身份派生数据, reset 时清空. */
  const audit = {
    fields: ['audit.health'],
    initial() { return { health: null }; },
    applyHealth(h) { sp.audit.health = h; },
    getHealth() { return sp.audit.health; },
    state() { return sp.audit || {}; },
    signature() { return signatureOf(sp.audit || {}, 'audit'); },
    reset() { sp.audit.health = null; },
  };

  /* identity: 跨域身份清理 (等价于 spAuthClear 原先逐字段清理; sessionStorage 仍由调用方处理). */
  const identity = {
    fields: ['auth', 'admin', 'adm', 'sess', 'audit.health', 'admTarget', 'admUnit', 'cfg.admin', 'cfg.me'],
    initial() { return { auth: null, admin: false, adm: null, sess: [], health: null, admTarget: '', admUnit: '' }; },
    reset() {
      sp.auth = null;
      sp.admin = false;
      sp.adm = null;
      sp.sess = [];
      sp.audit.health = null;
      sp.admTarget = '';
      sp.admUnit = '';
      /* 只丢弃身份派生的权限快照; remoteEnabled 是登录表单能否出现的公共配置, 不随身份清掉. */
      if (sp.cfg && sp.cfg.admin) sp.cfg.admin = { remoteEnabled: Boolean(sp.cfg.admin.remoteEnabled) };
      /* me 也是身份快照; 保留 viaLocal 传输属性, 清掉上一身份的 user/role/admin. */
      if (sp.cfg && sp.cfg.me) sp.cfg.me = Object.assign({}, sp.cfg.me, { user: null, role: null, admin: false });
    },
  };

  return { config: config, cache: cache, search: search, admin: admin, folders: folders, users: users, audit: audit, identity: identity };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createSpDomains, resetSpecHadData, createSyncBus };
