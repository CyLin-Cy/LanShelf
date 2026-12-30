/* LanShelf 前端显式宿主外壳辅助 (T-20261218-10 Q-07 D2/D3 第 1 步).
   纯工厂, DOM 与重试回调由调用方注入, 便于 Node 单测. 由 index.html 在主脚本前以经典 script 载入.
   - resolveHost(settingsFlag): 显式宿主标识 'settings' | 'home'.
   - createShell({ doc, byId, getSectionEl, retry }):
       notice(sec, text, kind)  在某分区顶部显示状态条 (kind: 'error' | 'stale');
       clear(sec)               清除该分区状态条;
       secState(sec)            当前状态文本 (无则 '');
     状态条元素 id 为 secNotice-<sec>, class 'sp-warn sp-sec-notice', role='status'.
     每个状态条带一个 [重试] 按钮, 文案与回调由调用方提供.
   - firstFailure(priorHadData): 首次失败(false) 与 刷新失败(true) 的文案/类型判定. */
'use strict';

function resolveHost(settingsFlag) {
  return settingsFlag ? 'settings' : 'home';
}

function firstFailure(priorHadData) {
  return priorHadData
    ? { kind: 'stale', label: '刷新失败, 显示的是上次数据' }
    : { kind: 'error', label: '加载失败' };
}

/* Q-09 A2 (T-20261218-08): SyncGate / SyncWiring factories extracted from index.html.
   They are pure data/wiring factories: getAdmin and render implementations are injected,
   so tests can require the real module instead of slicing index.html source text. */
function createSyncGate(getAdmin) {
  if (typeof getAdmin !== 'function') throw new TypeError('createSyncGate: missing getAdmin');
  return { isAdmin: () => !!getAdmin() };
}

const SYNC_WIRING_FNS = [
  'spRenderCache', 'spRenderThumb', 'spRenderSearch', 'spRenderPlay', 'spRenderAdmin',
  'spRenderLog', 'spBgChipRender', 'spFoldersSyncRefresh', 'spRenderUsers',
];

function createSyncWiring(renderImpl) {
  const r = renderImpl || {};
  for (const name of SYNC_WIRING_FNS) {
    if (typeof r[name] !== 'function') throw new TypeError('createSyncWiring: missing ' + name);
  }
  return {
    render: {
      /* T-20261230-17 (F-04): cache 与 thumb 独立容器/独立挂起; cache 域重画时 thumb 若被 dirty 挂起则跳过. */
      cache: () => { r.spRenderCache(); if (typeof spSyncRenderHeld !== 'function' || !spSyncRenderHeld('thumb')) r.spRenderThumb(); },
      thumb: () => r.spRenderThumb(),
      search: () => r.spRenderSearch(),
      play: () => r.spRenderPlay(),
      admin: () => r.spRenderAdmin(),
      log: () => r.spRenderLog(),
      global: () => r.spBgChipRender(),
      folders: () => r.spFoldersSyncRefresh(),
      users: () => r.spRenderUsers(),
    },
    containers: {
      cache: ['#spCacheBody'],
      thumb: ['#spThumbBody'],
      search: ['#spSearchBody'], play: ['#spPlayBody'],
      admin: ['#spAdminBody'], log: ['#spLogBody'],
      folders: ['#spFoldersBody'], users: ['#spUsersBody'],
    },
  };
}

function createShell(deps) {
  const d = deps || {};
  const doc = d.doc;
  const getSectionEl = typeof d.getSectionEl === 'function' ? d.getSectionEl : () => null;
  const retry = typeof d.retry === 'function' ? d.retry : () => {};
  const state = {};

  function ensureNotice(sec) {
    let el = doc.getElementById('secNotice-' + sec);
    if (!el) {
      const box = getSectionEl(sec);
      if (!box) return null;
      el = doc.createElement('div');
      el.id = 'secNotice-' + sec;
      el.className = 'sp-warn sp-sec-notice';
      el.setAttribute('role', 'status');
      const head = box.querySelector('.sp-sechd');
      if (head && head.nextSibling) box.insertBefore(el, head.nextSibling);
      else if (head) box.appendChild(el);
      else box.insertBefore(el, box.firstChild);
    }
    return el;
  }

  function paint(el, rec) {
    el.textContent = '';
    el.hidden = false;
    el.dataset.kind = rec.kind;
    /* Q-07 P2 复验修正 (D2-1): rec 自带 label, 不会出现 "undefined: ..." 文本.
       调用方可以只传原始消息, 也可以传带前缀的完整文案 (已含 label+': ' 时不重复拼). */
    const body = rec.msg.indexOf(rec.label + ': ') === 0 ? rec.msg : rec.label + ': ' + rec.msg;
    el.appendChild(doc.createTextNode(body + ' '));
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'sp-btn';
    btn.textContent = '重试';
    btn.onclick = () => { clear(rec.sec); retry(rec.sec); };
    el.appendChild(btn);
  }

  function notice(sec, text, kind) {
    if (!sec) return;
    const k = kind === 'stale' ? 'stale' : 'error';
    /* label 由 kind 决定并对调用方友好: 首次加载失败 -> 加载失败; 有旧数据时刷新失败 -> 刷新失败提示. */
    const rec = { sec: sec, msg: String(text || ''), kind: k, label: firstFailure(k === 'stale').label };
    state[sec] = rec;
    const el = ensureNotice(sec);
    if (el) paint(el, rec);
  }

  function clear(sec) {
    delete state[sec];
    const el = doc.getElementById('secNotice-' + sec);
    if (el) { el.hidden = true; el.textContent = ''; }
  }

  function secState(sec) { return state[sec] || null; }

  return { notice: notice, clear: clear, secState: secState, ensureNotice: ensureNotice };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { resolveHost, firstFailure, createSyncGate, createSyncWiring, createShell };
