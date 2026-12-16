#!/usr/bin/env node
/* 按钮档位一致性检查(2026-11-02): 静态扫 public/index.html, 不起服务不开浏览器.
   背景: 一次性人工盘点发现 7 颗按钮的类名档位与弹窗档位错位(clear-all 漏 3 档,
   kick/ovdel/perm-reset 挂着 2 档红却弹 1 档窗...), 说明"按钮类 == 弹窗 lv"这条
   契约缺一道闸, 靠眼睛盯必然再漂. 本脚本就是那道闸.

   契约(与 index.html 里 .sp-btn.lv* 的注释块同文):
     凡弹提醒窗的按钮, 类名档位必须 == 弹窗档位(spPermAsk 的 lv); 同名按钮必须同档.
       无 lv 类 = 1 档提醒  /  .lv2 = 2 档危险  /  .lv3 = 3 档致命.
     不弹窗的 .sp-btn 不许带 lv2/lv3(红在预告一个不会来的确认).
     .sp-btn 上不许再出现 .dgr(它只属于 .sp-menu 与弹窗确认键两套部件).

   检查四件事:
     A. EXPECT 表里每个 data-a 的按钮类档位 == 表里的档位;
     B. 每处 spPermAsk(lv) 直接挂在 a === 'X' 分支里的, lv == EXPECT[X](有分支没进表
        也报, 防止新增弹窗按钮忘了登记);
     C. 帮助函数里包着的 spPermAsk(askBackToDefault / spSharpReset / spFfAuto),
        lv == HELPER 表; EXPECT 里走帮助函数的那几颗靠这条间接对上;
     D. .pri(实底蓝)只许挂在"提交类"按钮上(PRI_ACT / PRI_ID 白名单), 且白名单项
        必须真的带着 .pri -- 蓝是页面上最强的信号, 挂到[复制路径]这种辅助动作上,
        真正该突出的[保存]就被压成灰的了(2026-11-02 就是这么错的);
     E. 实底版(.solid)的暗色覆盖必须接住通用规则的抢位(2026-11-14, 红底粉字那次的闸门);
     F. 实底版的使用面: 必须同时带 lv3, 且全站只许一处(形态契约: 只给卡片背面的唯一主操作).

   用法: node test/tierlint.mjs   (runall.mjs 已挂, 不用单独跑) */
import fs from 'node:fs';

/* TIERLINT_SRC 是守卫自测入口(2026-11-14): 指向一份旧备份, 用来验证新增的 E 段
   确实咬得住回归 -- 一条永远绿的检查等于没有. 平日不设, 走正常的 public/index.html.

   ---- 2026-12-10: 为"样式表将来抽出去"预留拼接口 ----
   现在全部规则都在 index.html 的 <style> 里, 只读那一个文件就够.
   2026-12-10 曾把 4396 行 CSS 抽成独立文件试过一次, 那次因为别的断言大量依赖
   CSS 与 HTML 同处一个文件而**整体回滚**了 (见桌面计划里的 T7). 但"哪天再抽"
   这个方向没被否决, 所以这里留一个拼接口: 同目录下有那份样式文件就读进来拼上,
   没有就只扫 HTML.
   ⚠ 拼接顺序不影响判据 -- 这一支只做选择器与属性的静态匹配, 不依赖规则先后. */
const HTML_SRC = process.env.TIERLINT_SRC || new URL('../public/index.html', import.meta.url);
const srcHtml = fs.readFileSync(HTML_SRC, 'utf8');
let srcCss = '';
try {
  /* 同目录下的样式文件 (抽出去之后才会存在). 读不到就空串, 不影响当前行为. */
  srcCss = fs.readFileSync(new URL('./app.css', HTML_SRC), 'utf8');
} catch (_) { srcCss = ''; }
const src = srcHtml + '\n' + srcCss;
/* T-20261216-16: 纯工具函数 spFsBar / spMoreIcon 已迁到 public/sp-util.js (与 index.html 同目录).
   spFsBar 的元检查要在新文件里找函数体; 旧备份自测 (TIERLINT_SRC 指向不存在此文件的目录) 时 utilSrc 为空,
   自动退回 srcHtml 里找. 不把 utilSrc 拼进 src, 避免影响 A-F 各段的行号与按钮扫描口径. */
let utilSrc = '';
try {
  utilSrc = fs.readFileSync(new URL('./sp-util.js', HTML_SRC), 'utf8');
} catch (_) { utilSrc = ''; }
const lines = src.split('\n');
let n = 0, fail = 0;
const ok = (c, msg, detail) => {
  n++;
  if (!c) { fail++; console.log('  XX  ' + msg + '  -> ' + detail); }
};

/* 档位契约表: data-a -> 弹窗档位. 新增弹窗按钮必须登记, 否则 B 会报. */
const EXPECT = {
  'prev-move': 1, 'sr-default': 1, 'perm-reset': 1, 'kick': 1, 'ovdel': 1,
  'kickothers': 1,
  'cache-reset': 2, 'sharp-reset': 2, 'ff-auto': 2, 'sr-reindex': 2,
  'au-clear': 2, 'job-cancel': 2, 'role': 2,
  'prev-clear': 3, 'sr-del': 3, 'clear-all': 3, 'del': 3,
};

/* 前缀分支 `a.startsWith('X-')` 的档位表(2026-12-13 新增).
   与 EXPECT 分开, 理由: A 段拿 EXPECT 的每个键去 index.html 找 `data-a="键"`,
   而前缀分支的键(`clear-`)不是真实按钮名, 放进去会报"找不到按钮标记".
   目前只有一处:
     clear-   缓存那组五档(img / cover / sub / play / all)共用一处 spPermAsk(lv3),
              按钮各自的 data-a 是 clear-all / clear-img 这类完整名,
              类档位由 A 段按 EXPECT['clear-all'] 验. */
const PREFIX_BRANCH = { 'clear-': 3 };
/* 弹窗藏在帮助函数里的: 名字 -> 档位(与函数体里的 spPermAsk 实参对账). */
const HELPER = { 'askBackToDefault': 2, 'spSharpReset': 2, 'spFfAuto': 2 };
/* 不归 .sp-btn 体系管的分支(触发物是 seg 开关或 .sp-menu 菜单项, 菜单有自己的 dgr 词汇):
   remote=频道页 seg 开关 / ovmenuundo,rootreset=封面菜单项 / sessttl=会话时限 seg 开关
   (2026-11-16 新增, 与 remote 同一形态: 触发物是 [关闭|开启] 分段, 没有 .sp-btn 也没有 lv 类). */
const BRANCH_EXEMPT = { 'remote': 1, 'ovmenuundo': 1, 'rootreset': 1, 'sessttl': 1 };

/* D 的白名单: 只有"提交/创建/确认"这类主操作配得上实底蓝.
   辅助动作(复制路径/选择目录/恢复默认/查看)一律中性 -- 否则一行里蓝色落在旁枝上,
   该提交的那颗(保存/应用)反而看不出是主角.
   PRI_ID 是带 id 的对话框确认键(tierlint 的 A 段扫不到它们, 单列). */
const PRI_ACT = {
  'sr-save': 1,                 // 搜索与索引 [应用]
  'cache-save': 1, 'sharp-save': 1, 'ff-save': 1,   // 三处路径行 [保存]
  'add': 1,                     // 文件夹 [+ 添加文件夹]
  /* 2026-11-14: 空态卡里那颗"添加文件夹". 它与 add 是同一个动作, 只是出现在
     "一个文件夹都没有"时的卡片里; 空态卡的主按钮本来就该是实底蓝 --
     [用户与账号] 那张 .sp-uempty 里的"添加第一个账号"就是 .pri, 两处同构.
     挂在 add-empty 而不是 add, 是因为 #spFolders [data-a="add"] 那条 CSS 给标题行那颗
     调过尺寸, 同名会把卡片里这颗一起改小. */
  'add-empty': 1,
  'seldone': 1,                 // 选文件夹弹窗 [完成]
};
const PRI_ID = { 'spAskOk': 1, 'spAddOk': 1, 'spPickOk': 1, 'spUserAdd': 1 };

/* 收集所有 .sp-btn 按钮的类与 data-a(含 JS 模板串, 静态源码即真相) */
const btnRe = /class="(sp-btn[^"]*)"\s*data-a="([a-zA-Z-]+)"/g;
const btnTier = {};   // data-a -> { cls, line }
for (const m of src.matchAll(btnRe)) {
  const cls = m[1], act = m[2];
  const line = src.slice(0, m.index).split('\n').length;
  if (!/lv\d|dgr|pri|act\b|sp-/.test(cls) && act in EXPECT === false) continue;
  /* 重复登记只在"带档或进了契约表"的按钮上才算错 -- 普通中性按钮(如 more)
     本来就允许在多个组件里重名. */
  if (btnTier[act] && (/lv\d|dgr/.test(cls) || act in EXPECT)) {
    ok(false, '带档按钮 data-a 重复登记: ' + act, btnTier[act].cls + ' @' + btnTier[act].line);
  }
  btnTier[act] = { cls, line };
}
/* 动态拼接的 data-a(分桶清除): 单独认 */
for (const m of src.matchAll(/class="(sp-btn[^"]*)" data-a="' \+ act \+ '"/g)) {
  const cls = m[1], line = src.slice(0, m.index).split('\n').length;
  if (cls.includes('dgr')) ok(false, 'sp-btn 上的 .dgr 必须退役(分桶清除 @' + line + ')', cls);
  ok(/^sp-btn( lv3)?$/.test(cls), '分桶清除(3 档致命)类必须是 sp-btn lv3', cls + ' @' + line);
}

/* A. EXPECT 每一项的按钮类档位 */
const tierOf = (cls) => cls.includes('lv3') ? 3 : cls.includes('lv2') ? 2
  : (cls.includes('dgr') || cls.includes('risk')) ? -1 : 1;
for (const [act, lv] of Object.entries(EXPECT)) {
  const b = btnTier[act];
  if (!b) { ok(false, 'EXPECT[' + act + '] 找不到按钮标记', 'data-a="' + act + '" 不存在于 index.html'); continue; }
  const t = tierOf(b.cls);
  ok(t === lv, '按钮[' + act + ']类档位 == 弹窗档位 ' + lv + ' 档',
    '类="' + b.cls + '" @' + b.line);
}
/* A2. 不在 EXPECT 里却带 lv2/lv3 的按钮 = 没登记的新红按钮 */
for (const [act, b] of Object.entries(btnTier)) {
  const t = tierOf(b.cls);
  if ((t === 2 || t === 3) && !(act in EXPECT)) {
    ok(false, '带档按钮未登记进 EXPECT: ' + act, '类="' + b.cls + '" @' + b.line);
  }
}
/* A3. sp-btn 上 .dgr 必须退役(菜单/弹窗键两套部件除外) */
for (const [act, b] of Object.entries(btnTier)) {
  ok(!b.cls.includes('dgr'), 'sp-btn[' + act + ']不得带 .dgr', b.cls + ' @' + b.line);
}

/* B. 直接挂在分支里的 spPermAsk: 向上找最近的 a === 'X', 对 EXPECT 对账 */
const askRe = /spPermAsk\(/g;
for (const m of src.matchAll(askRe)) {
  const i = m.index, line = src.slice(0, i).split('\n').length;
  /* lv 是第 5 参: 数逗数太脆, 直接抓调用片段里 ', N,' 模式(2/3 都是单数字) */
  const seg = src.slice(i, i + 400);
  const lvM = seg.match(/,\s*([123])\s*(?:,|\))/);
  if (!lvM) continue;
  const lv = Number(lvM[1]);
  let branch = null, inHelper = false;
  for (let j = line - 1; j >= Math.max(0, line - 40); j--) {
    /* 先撞上帮助函数定义 = 这次调用在函数体里, 归 C 管, B 跳过(否则会把
       askBackToDefault 的 lv 错记到 40 行外某个 a === 'acc' 头上).
       j 从 line-1 起含本行: const askBackToDefault = () => spPermAsk(...) 写在同一行. */
    if (Object.keys(HELPER).some((h) => new RegExp('function ' + h + '\\b|const ' + h + ' =').test(lines[j]))) {
      inHelper = true; break;
    }
    /* 认两种分支写法:
         a === 'X'            精确分支
         a.startsWith('X-')   前缀分支(2026-12-13 补)
       为什么必须认第二种: 缓存那组按钮用的是 `a.startsWith('clear-')`, 里面按
       kind 分五档(img / cover / sub / play / all), 共用一处 spPermAsk(lv3).
       不认的话会一路向上撞到 36 行外的 `if (a === 'capq')`(那颗 ? 说明按钮),
       报成"spPermAsk 挂在 capq 但 EXPECT 没登记" -- 一条看着像漏登记,
       实际是检测器认不出的假红. 2026-12-13 实测就是这个现象.
       前缀分支的档位查 PREFIX_BRANCH, 不查 EXPECT(理由见那张表的注释). */
    const b = lines[j].match(/a === '([a-zA-Z-]+)'/)
      || lines[j].match(/a\.startsWith\('([a-zA-Z-]+)'\)/);
    if (b) { branch = b[1]; break; }
  }
  if (inHelper) continue;
  if (!branch) continue;   // 帮助函数里的, 归 C 管
  if (branch in BRANCH_EXEMPT) continue;
  /* 'del' 重名: 菜单的[移除文件夹](lv2, .sp-menu 部件)与账号卡的[删除账号](lv3).
     账号卡那颗由 A 按类名钉死, 这里只放走菜单那条 -- 认弹窗正文开头的标题词. */
  if (branch === 'del' && seg.includes("'移除文件夹'")) continue;
  if (branch in PREFIX_BRANCH) {
    ok(PREFIX_BRANCH[branch] === lv, "前缀分支 '" + branch + "*' 的弹窗档 == 契约",
      '弹窗 lv=' + lv + ', 契约=' + PREFIX_BRANCH[branch] + ' @' + line);
    continue;
  }
  if (!(branch in EXPECT)) {
    ok(false, "spPermAsk 挂在分支 '" + branch + "' 但 EXPECT 没登记", 'lv=' + lv + ' @' + line);
    continue;
  }
  ok(EXPECT[branch] === lv, "分支 '" + branch + "' 的弹窗档 == 契约",
    '弹窗 lv=' + lv + ', 契约=' + EXPECT[branch] + ' @' + line);
}

/* C. 帮助函数里的 spPermAsk 对 HELPER 表 */
for (const [fn, lv] of Object.entries(HELPER)) {
  const def = src.match(new RegExp('(function ' + fn + '\\b|const ' + fn + ' =)'));
  if (!def) { ok(false, 'HELPER.' + fn + ' 找不到定义', fn); continue; }
  const seg = src.slice(def.index, def.index + 1200);
  const lvM = seg.match(/spPermAsk\([\s\S]{0,200}?,\s*([123])\s*(?:,|\))/);
  ok(!!lvM && Number(lvM[1]) === lv, '帮助函数 ' + fn + ' 的弹窗档 == ' + lv,
    lvM ? '实际 lv=' + lvM[1] : '函数体里没找到 spPermAsk');
}

/* D. .pri 白名单: 蓝只许给提交类动作, 且白名单项不得空挂 */
const priSeen = { act: {}, id: {} };
for (const m of src.matchAll(/class="(sp-btn[^"]*)"/g)) {
  if (!/(^|\s)pri(\s|$)/.test(m[1])) continue;
  const line = src.slice(0, m.index).split('\n').length;
  const tag = src.slice(src.lastIndexOf('<', m.index), src.indexOf('>', m.index));
  const actM = tag.match(/data-a="([a-zA-Z-]+)"/);
  const idM = tag.match(/id="([a-zA-Z0-9]+)"/);
  if (actM && actM[1] in PRI_ACT) { priSeen.act[actM[1]] = line; continue; }
  if (idM && idM[1] in PRI_ID) { priSeen.id[idM[1]] = line; continue; }
  ok(false, '.pri(实底蓝)挂在了非提交类按钮上',
    (actM ? 'data-a="' + actM[1] + '"' : idM ? 'id="' + idM[1] + '"' : '无 data-a/id')
    + ' @' + line + ' -- 辅助动作请用中性 .sp-btn');
}
for (const act of Object.keys(PRI_ACT)) {
  ok(!!priSeen.act[act], '白名单里的 [' + act + '] 必须真的带 .pri(提交键不能掉蓝)',
    '没在 index.html 里找到带 pri 的 data-a="' + act + '"');
}
for (const id of Object.keys(PRI_ID)) {
  ok(!!priSeen.id[id], '白名单里的 #' + id + ' 必须真的带 .pri(确认键不能掉蓝)',
    '没在 index.html 里找到带 pri 的 id="' + id + '"');
}

/* 元检查(2026-11-12): spFsBar 把 data-a 改成了运行时拼接(k + '-copy'), 上面的 btnRe
   只认字面量, 日志/审计工具条那批按钮因此扫不进 btnTier -- 静默失效比报错更危险.
   这里正面钉住约束: spFsBar 只许产出中性按钮; 要加红键必须像 clearBtn 那样在调用方
   以字面量传进来, 否则会绕过"按钮档位 == 弹窗档位"的对账. */
const fsBarBody = (() => {
  /* T-20261216-16: spFsBar 已迁到 sp-util.js; 优先在新文件找, 找不到再退回 index.html (旧备份自测). */
  const fromUtil = utilSrc.indexOf('function spFsBar(');
  if (fromUtil >= 0) {
    const j = utilSrc.indexOf('\nfunction spMoreIcon', fromUtil);
    return utilSrc.slice(fromUtil, j > fromUtil ? j : fromUtil + 4000);
  }
  const i = src.indexOf('function spFsBar(');
  if (i < 0) return null;
  const j = src.indexOf('\nfunction spRenderLog', i);
  return src.slice(i, j > i ? j : i + 4000);
})();
ok(fsBarBody !== null, '能定位 spFsBar 函数体(拼接 data-a 的按钮都在这里)');
if (fsBarBody) {
  /* 剔除注释再看: 说明文字里会提到档位类名, 那不是代码 */
  const fsBarCode = fsBarBody
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  ok(!/\blv[23]\b|\bdgr\b/.test(fsBarCode),
    'spFsBar 不得产出带档按钮 -- 拼接的 data-a 扫不进档位对账表, 带档就是静默漏检');
}

/* E. 实底版暗色覆盖完整性(2026-11-14).
   起因: 账号卡[删除账号]在亮色下与"致命"徽标一模一样(实心红+白字), 暗色下却变成红底粉字.
   机制不是漏设计, 是特异性反超 -- 通用规则 html[data-theme="dark"] .sp-btn.lv3 带 html
   元素选择器, (0,3,1) 压过当时写法的 .u-acts .sp-btn.lv3(0,3,0), 把 color/border-color 抢走.
   亮色没有那个前缀, 所以只有暗色分叉, 肉眼极难在评审里发现; 兄弟档 lv2 当初补了暗色覆盖,
   lv3 漏了, 于是只有它坏.
   2026-11-14 晚按形态契约把实底版改成显式 .solid(容器不再决定长相), 本条判据随之从
   ".u-acts" 换成 ".solid" -- 否则改个容器名这道闸门就静默失效了.
   判据(不猜颜色, 只查"该补的有没有补"):
     通用暗色规则覆盖了某档的哪些属性 -> 实底版若也设了这些属性 -> 暗色实底版必须同样设到.
   为什么不要求"每档都写暗色": lv1 的橙色走 var(--warn), 本来就随主题变, 没有通用暗色规则,
   genericDark 为空 -> 天然免检. 这条只抓"通用规则会抢,实底版没接"的那一类. */
/* E 只看 CSS 规则本身, 先把注释剥掉: 两条规则之间的注释块会被下面的正则粘进
   紧随其后的选择器里, 而本段用 ^ 锚定选择器开头, 粘一个注释就整条失配(静默漏检). */
const cssSrc = src.replace(/\/\*[\s\S]*?\*\//g, '');
const cssRules = [...cssSrc.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  sel: m[1].replace(/\s+/g, ' ').trim(),
  body: m[2],
}));
const propsOf = (body) => body.split(';')
  .map((kv) => kv.split(':')[0].trim())
  .filter(Boolean);
/* 一条规则的选择器组里, 找出符合 pattern 的那些部分 */
const partsOf = (sel) => sel.split(',').map((s) => s.trim().replace(/\s+/g, ' '));
const collect = (pick) => {
  const out = {};   // lv -> state -> Set(props)
  for (const r of cssRules) {
    for (const p of partsOf(r.sel)) {
      const hit = pick(p);
      if (!hit) continue;
      const k = hit.lv + '|' + hit.state;
      out[k] = out[k] || new Set();
      for (const pr of propsOf(r.body)) out[k].add(pr.toLowerCase());
    }
  }
  return out;
};
/* 三条采集都按"前缀 + 伪类"认, 不用 $ 锚定尾部:
   真实选择器带 :not(:disabled) / [aria-disabled="true"] 这类尾巴, 写死尾部会让整组
   静默漏采(本站踩过一次: 悬停组没采到, eChecked 只剩 1, 靠那条元检查才发现). */
const lvOf = (p) => { const m = p.match(/\.sp-btn\.lv([123])\b/); return m ? m[1] : null; };
const stateOf = (p) => (/:hover|:focus-visible/.test(p) ? 'hover' : 'base');
const isSolid = (p) => /\.solid\b/.test(p);
/* 实底版的暗色覆盖(2026-11-14 起判据由 .u-acts 容器改成显式 .solid 类):
   容器不再决定长相, 所以"实底"在 CSS 里也必须是一个能点名的东西, 否则这道闸门
   会随容器改名而静默失效. */
const darkU = collect((p) => {
  if (!p.startsWith('html[data-theme="dark"] .sp-btn.lv') || !isSolid(p)) return null;
  return { lv: lvOf(p), state: stateOf(p) };
});
/* 通用暗色档(不带 .solid) */
const genericDark = collect((p) => {
  if (!p.startsWith('html[data-theme="dark"] .sp-btn.lv') || isSolid(p)) return null;
  return { lv: lvOf(p), state: stateOf(p) };
});
/* 实底版的亮色基准(不带主题前缀) */
const baseU = collect((p) => {
  if (p.startsWith('html[data-theme=')) return null;
  if (!/^\.sp-btn\.lv[123]\.solid/.test(p)) return null;
  return { lv: lvOf(p), state: stateOf(p) };
});
let eChecked = 0;
for (const [k, gProps] of Object.entries(genericDark)) {
  const bProps = baseU[k];
  if (!bProps) continue;                       // 这档没有实底版, 与 E 无关
  const mustCover = [...bProps].filter((pr) => gProps.has(pr));
  if (!mustCover.length) continue;             // 通用暗色没碰实底版设过的属性, 免检
  eChecked++;
  const dProps = darkU[k] || new Set();
  const miss = mustCover.filter((pr) => !dProps.has(pr));
  const [lv, state] = k.split('|');
  ok(miss.length === 0,
    '实底版 lv' + lv + ' ' + (state === 'hover' ? '悬停态' : '常态') + ' 的暗色覆盖必须接住通用规则的抢位(' + mustCover.join('/') + ')',
    miss.length ? '缺少暗色覆盖的属性: ' + miss.join(' / ') + ' -- 通用 html[data-theme="dark"] .sp-btn.lv'
      + lv + ' 会把这些属性抢走, 实底键在暗色下会与亮色分叉'
      : 'ok');
}
ok(eChecked >= 2, 'E 至少对账到 2 组"通用暗色 vs 实底版"(否则说明选择器改过,本段静默失效)',
  'eChecked=' + eChecked);

/* F. 实底版的使用面(2026-11-14): 把"形态契约(2)"落成闸门.
   实底是例外形态, 只给"卡片背面的唯一主操作"用, 所以全站应当只有一处.
   这里不判"该不该用", 只判两件可机检的事:
     ① .solid 必须同时带 lv3 -- 实底是给致命档的, 挂到 lv1/lv2 上等于把轻动作说成不可逆;
     ② 全站只有一处 -- 加第二处必须来改这条数字, 让"又加了一个实底键"变成需要决定的动作,
        而不是顺手写个类. 这条故意写得"脆": 宁可被一次正常改动撞红, 也不要静默长出新形态. */
const solidBtns = [...src.matchAll(/class="([^"]*\bsolid\b[^"]*)"/g)]
  .map((m) => ({ cls: m[1], line: src.slice(0, m.index).split('\n').length }));
ok(solidBtns.length > 0, 'F 能扫到 .solid 按钮(扫不到说明类名或模板改法变了)',
  '一处都没扫到');
ok(solidBtns.every((b) => /\blv3\b/.test(b.cls)), '实底版只给 3 档致命(.solid 必须同时带 lv3)',
  solidBtns.filter((b) => !/\blv3\b/.test(b.cls)).map((b) => b.cls + ' @' + b.line).join('; '));
ok(solidBtns.length === 1, '实底版全站只许一处(形态契约: 卡片背面的唯一主操作)',
  '实测 ' + solidBtns.length + ' 处: ' + solidBtns.map((b) => '@' + b.line).join(', ')
  + ' -- 确实要加第二处, 请先改 index.html 里"按钮的风险档"那段契约注释再改本条数字');

console.log((fail ? '[XX] ' : '[ok] ') + 'tierlint   ' + (n - fail) + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
