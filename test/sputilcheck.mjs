/* sp-util.js 迁移回归 (T-20261216-16 第 1 片 + T-20261216-17 第 2 片 + T-20261216-21 第 3 片 + T-20261216-22 第 4 片, 批次 A).
   钉住三件事:
     1. 迁出的单元在 public/sp-util.js 中, 输出与迁移前基线的 SHA-256 对拍一致:
        第 1 片 6 函数 + NAME_JUNK; 第 2 片 30 个纯变换; 第 3 片 3 个函数 (subCodecName / audioCodecText / spUsersBrief) + 1 个 const 箭头 (spEsc) + 2 个 const 查找表 (SUB_CODEC_NAME / AUDIO_CODEC_NAME);
        第 4 片 11 个函数 (subLabel / unsupToastText / unsupTitleText / langName / subLangName / zhHintFromTitle / langHintOfLabel / audioLabelOf / audioTrackParts / audioBadges / pickInitialAudio) + 3 个 const (LANG_NAME / ZH_HANS_RE / ZH_HANT_RE);
        sp-util.js 现有 52 个 function 声明 + 1 个 const 箭头 (spEsc) + 5 个 const 集合/查找表 (NAME_JUNK / SUB_CODEC_NAME / AUDIO_CODEC_NAME / LANG_NAME / SP_NUM_SPECS) + 2 个 const 正则 (ZH_HANS_RE / ZH_HANT_RE) = 60 个顶层名字 (前三片 43 个 + 第 4 片 14 个 + T-20261218-01 的 2 函数与 1 规格表);
     2. public/index.html 不再定义这些名字, 主脚本前有 <script src="/sp-util.js"></script>;
     3. 结构不变量: sp-util.js 不触达 DOM / SP / 全局状态; analyze() 顶层函数 711 -> 705 -> 675 -> 672 -> 661 -> 659 -> 658, parts.json 同步.
   基线 SHA-256 由迁移前实现 (T-17 快照 public__index.html, SHA-256 E665CA71...563E2C) 在 vm 中算出并内嵌;
   不依赖备份目录存在, 不启动服务, 不开浏览器.
   用法: node test/sputilcheck.mjs */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sputilcheck.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { analyze, tokenize } from '../tools/dev/parts.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const HTML = path.join(ROOT, 'public', 'index.html');
const UTIL = path.join(ROOT, 'public', 'sp-util.js');
const PARTS = path.join(ROOT, 'public', 'parts.json');
const MOVED = ['prettyName', 'commonNamePrefix', 'extSubLabels', 'spCacheAgo', 'spFsBar', 'spMoreIcon'];
/* 第 2 片 (T-20261216-17): 30 个闭包干净的纯变换函数. */
const MOVED2 = [
  'fmtSize', 'fmtTime', 'fmtDur', 'parentOf', 'truncMid', 'fileExt', 'unsupWhat', 'audioBitrateText',
  'spBgChipPick', 'spSearchCfgPick', 'spSridxPick', 'spEverythingPick', 'spAdmPick', 'spThumbPick',
  'spUsersText', 'spSize', 'spSkeletonHtml', 'spUsersShort', 'spTagKind', 'spWhoExc', 'spAutoOn',
  'spCacheSource', 'spFfmpegSource', 'spJobLine', 'spFollowBtn', 'spPermsOf', 'spUaLabel', 'spWhen',
  'spUnitShow', 'spUnitMinutes',
];
/* 第 3 片 (T-20261216-21): 3 个函数 + spEsc (const 箭头) 及其依赖的 2 个 const 查找表. */
const MOVED3_FN = ['subCodecName', 'audioCodecText', 'spUsersBrief'];
const MOVED3_CONST = ['SUB_CODEC_NAME', 'AUDIO_CODEC_NAME', 'spEsc'];
const MOVED3 = MOVED3_FN.concat(MOVED3_CONST);
/* 第 4 片 (T-20261216-22): 11 个语言/音频标签函数 + 3 个 const (语言表 + 2 条简繁正则). */
const MOVED4_FN = ['subLabel', 'unsupToastText', 'unsupTitleText', 'langName', 'subLangName', 'zhHintFromTitle',
  'langHintOfLabel', 'audioLabelOf', 'audioTrackParts', 'audioBadges', 'pickInitialAudio'];
const MOVED4_CONST = ['LANG_NAME', 'ZH_HANS_RE', 'ZH_HANT_RE'];
const MOVED4 = MOVED4_FN.concat(MOVED4_CONST);
const ALL_MOVED = MOVED.concat(MOVED2, MOVED3, MOVED4);

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').toUpperCase();

const html = fs.readFileSync(HTML, 'utf8');
const util = fs.readFileSync(UTIL, 'utf8');

/* ---------- 1. 文件形态 ---------- */
console.log('\n1 文件形态');
ok(!util.startsWith('\uFEFF'), 'sp-util.js 无 BOM');
ok(util.includes('\n') && !util.includes('\r\n'), 'sp-util.js 为 LF');
ok(util.split('\n').every((l) => !/[\u3000-\u303F\uFF01-\uFF5E\u2014\u2013\u2026\u2018\u2019\u201C\u201D]/.test(l)),
  'sp-util.js 源码内无全角标点 (汉字正文除外)');
ok(util.includes("'use strict';"), "sp-util.js 带 'use strict' 头");

/* ---------- 2. 在沙箱里执行并比对基线 ---------- */
console.log('\n2 沙箱执行 + 基线对拍');
const ctx = vm.createContext({ Math, Date, Set, String, Number, Array, JSON, RegExp, console });
new vm.Script(util, { filename: 'sp-util.js' }).runInContext(ctx);

const pn = [
  ['[示例影片].2023.1080p.BluRay.Remux.AVC.TrueHD.7.1.2.Audio-RELEASE.mp4', '示例影片 (2023)'],
  ['示例影片.2002.1080p.BluRay.x264.DTS-HD.MA.5.1-CHD.mkv', '示例影片 (2002)'],
  ['示例影片2.2023.2160p.HDR.WEB-DL.HEVC.DDP5.1-ADWeb.mkv', '示例影片2 (2023)'],
  ['[Group] Anime S01E03 [1080p][HEVC].mkv', 'Anime S01E03'],
  ['1917.2019.1080p.BluRay.x264.mkv', '1917 (2019)'],
  ['测试.mp4', '测试'],
  ['Some.Movie.2020.1080p.WEB-DL.mkv', 'Some Movie (2020)'],
  ['', ''],
  [undefined, ''],
  ['a', 'a'],
  ['.mp4', ''],
  ['1080p.1080p.1080p', '1080p.1080p'],
  ['赛博朋克.边缘行者.2022.1080p.mkv', '赛博朋克 边缘行者 (2022)'],
  ['[Example].mkv', '[Example]'],
  ['Movie.2023', 'Movie'],
  ['Movie.2023.1080p', 'Movie (2023)'],
];
let pnOk = 0;
for (const [input, want] of pn) {
  const got = ctx.prettyName(input);
  if (got === want) pnOk++; else console.log('  XX  prettyName(' + JSON.stringify(input) + ') = ' + JSON.stringify(got) + ' != ' + JSON.stringify(want));
}
ok(pnOk === pn.length, 'prettyName 基线 ' + pnOk + '/' + pn.length);

const esCases = [
  [['示例影片.2023.chs.srt', '示例影片.2023.cht.srt'], '示例影片.2023', ['chs.srt', 'cht.srt']],
  [['同一部片.A.chs.srt', '同一部片.B.cht.srt'], '完全不同的名字', ['A.chs.srt', 'B.cht.srt']],
  [['movie.srt'], 'movie', ['movie.srt']],
  [['a.srt', 'b.srt'], 'zzz', ['a.srt', 'b.srt']],
  [['示例影片.2023.chs.srt', '示例影片.2023.cht.srt', '示例影片.2023.eng.ass'], '示例影片.2023', ['chs.srt', 'cht.srt', 'eng.ass']],
  [[], '示例影片.2023', []],
  [['x.srt'], '', ['x.srt']],
];
let esOk = 0;
for (const [names, base, want] of esCases) {
  const got = ctx.extSubLabels(names, base);
  if (JSON.stringify(got) === JSON.stringify(want)) esOk++; else console.log('  XX  extSubLabels(' + JSON.stringify(names) + ', ' + JSON.stringify(base) + ') = ' + JSON.stringify(got) + ' != ' + JSON.stringify(want));
}
ok(esOk === esCases.length, 'extSubLabels 基线 ' + esOk + '/' + esCases.length);

/* spFsBar 两例与 spMoreIcon: 与迁移前实现算出的 SHA-256 对拍 (基线由 backup/rollback-T-20261216-16/public__index.html 在 vm 求出) */
const barFull = ctx.spFsBar({
  k: 'lg', title: '运行日志', src: 'SRC', segBar: '<span class="seg"></span>',
  followBar: '<span class="fb"></span>', clear: '', menuId: 'lgMenu',
  menuGrp: '<div class="grp">G</div>', segMenu: '<span class="sm"></span>',
});
const barMin = ctx.spFsBar({ k: 'au', title: '审计', menuId: 'auMenu', menuGrp: '' });
ok(barFull.length === 1071 && sha(barFull) === '4C722889F00081CCB7D9CED58410DADDE53C92642A5FD5658268B145D7E33BAE',
  'spFsBar 完整形态 1071 字节且 SHA-256 与迁移前一致', barFull.length + ' ' + sha(barFull));
ok(barMin.length === 941 && sha(barMin) === '6EF8D24134EC214CD2CAC256AAEB0849B6C51C6B5BDA8C5AF85762C1EC0057E3',
  'spFsBar 最小形态 941 字节且 SHA-256 与迁移前一致', barMin.length + ' ' + sha(barMin));
ok(barFull.includes('data-a="lg-copy"') && barFull.includes('data-a="lg-big"') && barFull.includes('lg-exit')
  && barFull.includes('<div class="lg-menu" id="lgMenu">') && barFull.includes('</svg></button>'),
  'spFsBar 含完整工具条与菜单结构');
ok(!/\blv[23]\b|\bdgr\b/.test(barFull.replace(/<[^>]+>/g, ' ')), 'spFsBar 输出不带 lv2/lv3/dgr 档位类');
const moreIcon = ctx.spMoreIcon();
ok(moreIcon.length === 231 && sha(moreIcon) === '9AAEF98CFBC1BF068C8DF10996022D52305DBBA39B3C23EBF7A62E9B10EC9DD2',
  'spMoreIcon 231 字节且 SHA-256 与迁移前一致', moreIcon.length + ' ' + sha(moreIcon));

const agoNow = ctx.spCacheAgo(Date.now());
ok(agoNow === '刚刚', 'spCacheAgo 当前时刻 -> 刚刚', agoNow);
ok(ctx.spCacheAgo(Date.now() - 300000) === '5 分钟前', 'spCacheAgo 5 分钟前');
ok(ctx.spCacheAgo(Date.now() - 10800000) === '3 小时前', 'spCacheAgo 3 小时前');
ok(ctx.spCacheAgo(Date.now() - 172800000) === '2 天前', 'spCacheAgo 2 天前');
ok(ctx.spCacheAgo(Date.now() + 600000) === '10 分钟后', 'spCacheAgo 未来 10 分钟');
ok(ctx.spCacheAgo(new Date(2020, 0, 15, 12, 0, 0).getTime()) === '2020-01-15', 'spCacheAgo 更久远 -> 日期');
const ago60 = ctx.spCacheAgo(Date.now() - 60 * 86400000);
ok(/^\d{4}-\d{2}-\d{2}$/.test(ago60), 'spCacheAgo 60 天前 -> 日期字符串', ago60);

/* ---------- 2b. 第 2 片 (T-20261216-17): 30 个纯变换的函数级基线 ---------- */
console.log('\n2b 第 2 片 30 个纯变换的基线对拍');
/* 每组是"参数数组"的列表; 输出按 JSON.stringify 后以 \n 连接取 SHA-256, 基线由迁移前实现算出并内嵌. */
const P2_CASES = {
  fmtSize: [[0], [-1], [undefined], [1], [1023], [1024], [1048576], [1073741824], [2.5 * 1073741824]],
  fmtTime: [[0], [1700000000000], [new Date(2020, 0, 15, 8, 30).getTime()]],
  fmtDur: [[0], [-5], ['x'], [59], [60], [61], [3600], [3661], [86399]],
  parentOf: [[''], ['a'], ['a/b'], ['a/b/c'], ['a/b/c/d'], ['/x']],
  truncMid: [['abcdefghij', 10], ['abcdefghijklmnop', 10], ['short', 20], [null, 5], ['', 3]],
  fileExt: [['Beta.ts'], ['a/b/c.mkv'], ['noext'], [''], ['.hidden'], ['x.MKV']],
  unsupWhat: [[{ name: 'x.sup' }, 'image'], [{ name: 'x.idx' }, 'image'], [{ name: 'y.sub' }, 'maybe-image'], [{ name: 'z.smi' }, 'other'], [{ name: 'y.ASS' }, 'other'], [{ kind: 'dvb' }, 'image'], [null, 'other']],
  audioBitrateText: [[{ bitRate: 0 }], [{ bitRate: 640000 }], [{ bitRate: 1500000 }], [{ bitRate: 320000 }], [null]],
  spBgChipPick: [[{ jobs: [{ rel: 'a', pct: 1 }], queue: 1, active: 2, max: 3 }], [{ nope: 1 }], [null]],
  spSearchCfgPick: [[{ cfg: 1, defaults: 2, file: 'x', other: 9 }], [{}]],
  spSridxPick: [[{ status: { scanning: true, indexed: 3, dirs: 4, other: 9 } }], [{}]],
  spEverythingPick: [[{ status: { everything: { ready: true, db: 'x' } } }], [{}]],
  spAdmPick: [[{ a: 1, b: 2 }], [null]],
  spThumbPick: [[{ auto: {}, videoSecond: 3, imgFiles: 2, other: 7 }], [null]],
  spUsersText: [[null], [undefined], [[]], [['alice']], [['alice', 'bob']]],
  spSize: [[0], [500], [1024], [1048576], [1073741824], [2.5 * 1073741824]],
  spSkeletonHtml: [['list'], ['grid'], [undefined]],
  spUsersShort: [[null], [[]], [['a']], [['a', 'b']], [['a', 'b', 'c']]],
  spTagKind: [[null], [undefined], [[]], [['a']], [['a', 'b']]],
  spWhoExc: [[null, false, false], [[], false, false], [['a', 'b', 'c'], false, false], [null, true, false], [null, false, true]],
  spAutoOn: [[{ auto: { thumb: { on: true } } }], [{ auto: { thumb: { on: false } } }], [{ auto: true }], [{ auto: false }], [null]],
  spCacheSource: [['env'], ['custom'], ['manual'], ['unknown'], [''], [undefined]],
  spFfmpegSource: [['env'], ['manual'], ['config'], ['path'], ['local'], ['bundled'], ['weird'], ['']],
  spJobLine: [[[]], [[{ rel: 'a/b.mkv', pct: 50, tier: 1, stage: '转封装', speed: '1x' }]], [[{ rel: 'c.mp4', pct: null, tier: 2 }]], [[{ rel: 'a' }, { rel: 'b' }]]],
  spFollowBtn: [['lg', true], ['au', false], ['x', true]],
  spPermsOf: [[{ Alice: 1, bob: 2 }, 'alice'], [{ a: 1 }, 'b'], [null, 'a'], [{ a: 1 }, '']],
  spUaLabel: [[''], ['Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537'], ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) CriOS/120 Mobile/15E148 Safari/604'], ['Mozilla/5.0 (Linux; Android 14) Firefox/120'], ['weird'], ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605 Version/17 Safari/605'], ['Mozilla/5.0 (Windows NT 10.0) Edg/120'], ['Mozilla/5.0 (X11; Linux) OPR/100']],
  spWhen: [[0], [null], ['x'], [1700000000000]],
  spUnitShow: [[10, 'hour'], [120, 'hour'], [90, 'minute'], ['abc', 'hour'], [0, 'hour']],
  spUnitMinutes: [[2, 'hour'], [90, 'minute'], [0, 'minute'], ['x', 'hour'], [10, 'hour']],
};
/* 每个函数的输出序列 SHA-256 (144 组, 由 T-17 快照的迁移前实现算出, 与迁移后逐项对拍 0 差) */
const P2_SHA = {
  fmtSize: '406EFCF1C3AD0709AD1E80DB0AEDE0A3557BD03A74E6C75ACE2E8ADE48A4C601',
  fmtTime: 'AA34EF2FB8CA8618F30824E95EA121BD1D7415359F8D04AA017B9811347FCD80',
  fmtDur: '76A1BED86167C909CC87AED4CCAF60992F158A25AEDC19114689D9FEFF9ED230',
  parentOf: '47A418F365013BDA35E48616D959F136A4543CB9299C54DC6D1E7032104FD175',
  truncMid: '7973924D590A6107171EF67202E4BC1447AE0C825D7BBF87B044CB45819F19AB',
  fileExt: 'F860E6C6B1FECF7F20405CB71DEFDAD48B2A057BAC3B32CF612F0C7F3EC67114',
  unsupWhat: 'A506BB75F6D641D3A5F575F08D1C9F9DD61579C739BCBB53DADFAAF200F752AD',
  audioBitrateText: '72D9D7EDF79DC1FDA6EF659FCE69C0D5B7F8A2A2F46D625A019FC452D83F030F',
  spBgChipPick: 'B2D3AD51B978385ED73EB9D48E3984E4698F18DDB2BC703C74BE054552C7B771',
  spSearchCfgPick: '7611337A9CD4CCB039C8FB41B729649212B72F2978B4777EE6B5EB899E0AE9D4',
  spSridxPick: '6106D71E15BE97CDA732C320D01E3FCED8E2171655336FD5EA713998E33430E3',
  spEverythingPick: '75C1553D316CD80D1F377690668BB6FAF4B31945D811EDE523DE3A3B74B812C8',
  spAdmPick: '9F258E6292B2766608A1A6DA74D5875097F9465F662B68D26680AFAB50D06000',
  spThumbPick: '9B135DF45BCAB13A6B3C873C3786AD87BDD61EB193DCBFE9D4F04DFC24902ECB',
  spUsersText: '4FACF1529365C9B3A87C6056CF6326FA03FA6E9987606031027FD8B0CA0D92C9',
  spSize: '4412E827A110A4C851B67D934A99E397F38D98A2D520063D5A1F43CD90149293',
  spSkeletonHtml: 'D20E9C3577C383B4AE10E773788996FBBBC2A815854198112868ADEC7948B69C',
  spUsersShort: '67DB609B3BB9DB631CC01E5C69AFBD6E005B9D76F16A0E9F3E069C2B66E120CA',
  spTagKind: 'D5EFC6B7E178E75F3B06CDA419650D6D03F112FDA5F6583388109F179C8B5534',
  spWhoExc: '5CCB8E8D27151BE434992F70D0648B8216960961FE4A58633935EC4669591080',
  spAutoOn: '8BCF2322EF4FA0E02D0298060C7F03E335DA5ADDA3879072EF8B0F701A247587',
  spCacheSource: '337C387FA1338D564AFBF180F9510F983FCD6BE851A437889376763A284087A5',
  spFfmpegSource: 'BE19B24072F54EAAB980B3CE8F507C49E4A90919F532501447610BB51FC4FE2C',
  spJobLine: '04EC4D04D20ABAB6B1A8FB3191A1579FEA0F9FD0E6E1FB448969288D6B3597B4',
  spFollowBtn: '60951339B9DCD2B767E06B51F702F61792134F342475B82C709034B94E873AF9',
  spPermsOf: '8CBAE341C265F0C8F671F3A5AC82D7B65F791FDF0AFA1A684146B7B7F2EA1213',
  spUaLabel: 'CA02332CF8DC2816A3A666F8A4E40DD04D4C33509B3049AD13D90BC0F294C070',
  spWhen: 'DD8D49B0A30FB8EE5EC056C9C1196D9178B21A5348FD0C245452F3A38A760034',
  spUnitShow: 'EB8AD3D7D8A6428C05B8B7F959D14C0D32BC70B887B90A20A0F29FA20CF0A3B3',
  spUnitMinutes: 'EDD48347D829E02DC85F2F86BA80CDB18925A4E8E9EC29C2274CA0186821D3EF',
};
let p2Total = 0, p2Pass = 0;
for (const [name, list] of Object.entries(P2_CASES)) {
  const outs = list.map((args) => {
    try { return JSON.stringify(ctx[name](...args)); }
    catch (e) { return 'ERR:' + e.message; }
  });
  const s = sha(outs.join('\n'));
  p2Total++;
  if (s === P2_SHA[name]) p2Pass++; else console.log('  XX  ' + name + ' 输出序列 SHA-256 不一致: ' + s + ' != ' + P2_SHA[name]);
}
ok(p2Pass === p2Total, '30 个纯变换输出序列 SHA-256 对拍 ' + p2Pass + '/' + p2Total);
ok(P2_SHA.fmtSize === sha(P2_CASES.fmtSize.map((a) => JSON.stringify(ctx.fmtSize(...a))).join('\n')), '抽样: fmtSize 逐例输出与基线一致');
ok(ctx.spJobLine([{ rel: 'a/b.mkv', pct: 50, tier: 1, stage: '转封装', speed: '1x' }]) === '正在转封装(转封装): b.mkv  50% 1x', '抽样: spJobLine 文案');
ok(ctx.spUsersText(['alice', 'bob']) === 'alice bob', '抽样: spUsersText 名单');
ok(ctx.spUaLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537') === 'Chrome · Windows', '抽样: spUaLabel 识别');
ok(ctx.spUnitShow(10, 'hour') === '0.17' && ctx.spUnitMinutes(2, 'hour') === 120, '抽样: 单位换算');
ok(ctx.spTagKind(null) === '' && ctx.spTagKind([]) === ' warn' && ctx.spTagKind(['a']) === ' named', '抽样: spTagKind 三态');

/* ---------- 2c. 第 3 片 (T-20261216-21): 6 个单元的函数级基线 ---------- */
console.log('\n2c 第 3 片 6 个单元的基线对拍');
const P3_CASES = {
  subCodecName: [
    ['hdmv_pgs_subtitle', true], ['pgssub', false], ['pgs', true], ['dvd_subtitle', true], ['vobsub', false], ['dvb_subtitle', true],
    ['subrip', false], ['srt', true], ['s_text/utf8', false], ['s_text/ascii', false], ['ass', false], ['s_text/ass', false], ['ssa', false], ['s_text/ssa', false],
    ['webvtt', false], ['s_text/webvtt', false], ['mov_text', false], ['tx3g', false],
    ['PGS', false], ['HDMV_PGS_SUBTITLE', true], ['my_pgs_x', false], ['weird_vobsub', true], ['dvdsub', false], ['dvd_sub', false], ['dvb_sub', false],
    ['xwebvttx', false], ['ssa_x', false], ['ass_x', false], ['subtitle', false], ['s_text', true], ['mystery', true], ['mystery', false], ['', true], ['', false], [null, true], [undefined, false], [123, true],
  ],
  audioCodecText: [
    [{ codec: 'mp4a', channels: 6 }, '音轨'], [{ codec: 'ac-3', codecName: 'ac3', channels: 6 }, ''], [{ codecName: 'DTS-HD MA', channels: 8 }, ''],
    [{ codec: 'ec-3', channels: 2 }, ''], [{ codec: 'mlpa', channels: 8 }, ''], [{ codec: 'dtsc', channels: 6 }, ''], [{ codec: 'flac', channels: 2 }, ''], [{ codec: 'opus', channels: 1 }, ''],
    [{ codec: '.mp3', channels: 2 }, ''], [{ codec: 'lpcm', channels: 2 }, ''], [{ codec: 'vorb', channels: 2 }, ''], [{ codec: 'alac', channels: 2 }, ''],
    [{ codec: 'ZZZZ', channels: 6 }, 'fallback'], [{ codecName: 'unknown', channels: 3 }, ''], [{ channels: 4 }, ''], [{}, '音轨'], [{}, ''], [null, '音轨'], [null, ''], [undefined, 'x'],
    [{ channel_layout: 'stereo' }, ''], [{ channel_layout: 'mono', channels: 2 }, ''], [{ channel_layout: '5.1(side)', channels: 8 }, ''], [{ channel_layout: '7.1', channels: 2 }, ''],
    [{ channel_layout: 'quad', channels: 4 }, ''], [{ channel_layout: 'unknown', channels: 5 }, ''], [{ codec: 'mp4a', channel_layout: 'mono' }, ''], [{ codec: 'mp4a', channels: 12 }, ''], [{ codec: 'mp4a', channels: 0 }, ''],
    [{ codecName: 'Raw', channels: 6, codec: 'flac' }, ''],
  ],
  spEsc: [
    ['plain'], [''], [null], [undefined], [0], [1], [false], ['a<b>&"q"\'z'], ['&amp;'], ['<script>alert(1)</script>'], ['"double" & \'single\''], ['中文 <标签> & "引号"'],
    ['line1\nline2'], ['tab\there'], ['\\backslash\\'], ['a=b+c'], ['&#39;'], ['&lt;&gt;'], ['</span>'], [['<a>']], [12345], [-1.5], ['\u0000'], [true], ['five \' & " mixed < >'],
  ],
  spUsersBrief: [
    [null], [undefined], [[]], [['alice']], [['alice', 'bob']], [['alice', 'bob', 'carol']], [['alice', 'bob', 'carol', 'dave']], [['a', 'b', 'c', 'd', 'e', 'f']],
    [[1, 2, 3, 4]], [['<b>x</b>', 'y&z', 'q"r', 's\'t']], [['甲', '乙', '丙', '丁', '戊', '己']], ['notarray'], [{ length: 2 }, 'x'], [['only<one>', 'two', 'three', 'four']],
  ],
};
/* 基线由迁移前实现 (T-20 快照 public/index.html 原块) 在 vm 中算出并内嵌; 序列化后按 \n 连接取 SHA-256. */
const P3_SHA = {
  subCodecName: '08C9E59522DFFC96BCBF439E2E142FB2A0B519C027706EF47167EF145410EA4C',
  audioCodecText: '568995596492BC1B77AD6B55BE1BE2A3D8C1B4B9CE3ADB2F810BE3F03B53DAEE',
  spEsc: 'DDFCE08FCFE32ED2BAFF705D46B1C04DD86277FB6764076F2F6DD2A9BC234F13',
  spUsersBrief: 'ADDAFE915BF764ED1E5D03C62931BB0B27865A333A218A7268224ADBEC4A6E28',
};
let p3Total = 0, p3Pass = 0;
for (const [name, list] of Object.entries(P3_CASES)) {
  /* 函数声明与 const 箭头都在 sp-util.js 的全局词法环境中, 用 vm.runInContext 取名 (ctx 对象属性只含 var/function). */
  const fn3 = vm.runInContext(name, ctx);
  const outs = list.map((args) => {
    try { return JSON.stringify(fn3(...args)); }
    catch (e) { return 'ERR:' + e.message; }
  });
  const s = sha(outs.join('\n'));
  p3Total++;
  if (s === P3_SHA[name]) p3Pass++; else console.log('  XX  ' + name + ' 输出序列 SHA-256 不一致: ' + s + ' != ' + P3_SHA[name]);
}
ok(p3Pass === p3Total, '第 3 片 4 个函数输出序列 SHA-256 对拍 ' + p3Pass + '/' + p3Total);
const CONST_SHA = 'A3D73F2D13CD1561DA5577203FA53589A4482B2A1EC6022936437C9A4A2FB6C1';
const SUB_TBL = vm.runInContext('SUB_CODEC_NAME', ctx);
const AUD_TBL = vm.runInContext('AUDIO_CODEC_NAME', ctx);
ok(sha(JSON.stringify(SUB_TBL) + '\n' + JSON.stringify(AUD_TBL)) === CONST_SHA,
  '第 3 片 2 个 const 查找表键序与值同基线 SHA-256');
const sub3 = vm.runInContext('subCodecName', ctx);
const aud3 = vm.runInContext('audioCodecText', ctx);
const esc3 = vm.runInContext('spEsc', ctx);
const brief3 = vm.runInContext('spUsersBrief', ctx);
ok(sub3('s_text/webvtt', false) === 'WebVTT' && sub3('mystery', true) === '位图' && sub3('mystery', false) === '字幕',
  '抽样: subCodecName 精确表 / 位图 / 字幕 三态');
ok(aud3({ codec: 'mp4a', channels: 6 }, '音轨') === 'AAC 5.1'
  && aud3({ codecName: 'DTS-HD MA', channels: 8 }, '') === 'DTS-HD MA 7.1'
  && aud3(null, '音轨') === '音轨', '抽样: audioCodecText 编码表 / 声道 / fallback');
ok(esc3('<a href="x">&\'</a>') === '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;'
  && esc3(null) === '' && esc3(undefined) === '' && esc3(0) === '0', '抽样: spEsc 五字符转义与 null/undefined');
ok(brief3(null) === '所有人可见' && brief3([]) === '仅本机'
  && brief3(['a', 'b', 'c', 'd']) === '<span class="us">a b c<span class="cnt"> 等 4 人</span></span>', '抽样: spUsersBrief 三态与概览');

/* ---------- 2d. 第 4 片 (T-20261216-22): 11 个语言/音频标签函数 + 3 个 const 的基线 ---------- */
console.log('\n2d 第 4 片 14 个单元的基线对拍');
/* 基线由迁移前实现 (T-21 定稿 sp-util.js + T-22 快照 index.html 原区块) 在 vm 中算出并内嵌; 序列化后按 \n 连接取 SHA-256. */
const P4_CASES = {
  subLabel: [
    [{ index: 0, lang: 'chi', codec: 'hdmv_pgs_subtitle', image: true, title: '简体中文' }],
    [{ index: 1, lang: 'eng', codec: 'subrip', image: false }],
    [{ index: 2, lang: 'zh', codec: 'ass', title: '繁體中文' }],
    [{ index: 0, codec: 'srt' }],
    [{ index: 3, lang: 'und', codec: 's_text/webvtt', title: 'CHS&ENG' }],
    [{ index: 9, lang: 'chi', codec: 'weird', image: true, title: '繁简双语' }],
    [null], [undefined], [{}],
    [{ index: -1, lang: 'ja', codec: 'dvd_subtitle', image: false }],
    [{ index: 10, lang: 'zh-hant', codec: 'pgs', title: '繁体中文' }],
    [{ index: 0, lang: 'eng', codec: 'tx3g', title: '简体中文' }],
  ],
  unsupToastText: [
    ['x.sup', 'maybe-image', '图片'], ['x.idx', 'other', 'SAMI'], ['x.smi', 'image', '位图'], ['a.srt', '', '字幕'], ['', 'other', 'X'], ['a', 'maybe-image', ''],
  ],
  unsupTitleText: [
    ['x.sup', 'maybe-image', '图片'], ['x.idx', 'other', 'SAMI'], ['x.smi', 'image', '位图'], ['', '', ''], ['a.sup', 'maybe-image', 'X'], ['a.idx', 'other', 'Y'], ['a.smi', 'unknown', 'Z'],
  ],
  langName: [
    ['zh'], ['en'], ['ja'], ['ko'], ['fr'], ['de'], ['es'], ['pt'], ['ru'], ['it'], ['chi'], ['zho'], ['eng'], ['jpn'], ['kor'], ['fre'], ['fra'], ['ger'], ['deu'], ['spa'], ['por'], ['rus'], ['ita'], ['chs'], ['cht'], ['zhs'], ['zht'], ['und'], [''], [null], [undefined], ['xx'], ['ZH'], ['Eng'], ['zzz-custom'], [123],
  ],
  subLangName: [
    ['zh', 'chs'], ['zh', 'cht'], ['zh', 'chs.srt'], ['zh', 'zh-hans'], ['zh', 'zh-cn'], ['zh', 'ZH-HANT'], ['zh', 'zh-tw'], ['chi', 'tc'], ['chi', 'sc'], ['chi', 'zhs'], ['chi', 'zht'], ['eng', ''], ['eng', 'chs'], ['eng', 'cht'], ['eng', 'zh-hans'], ['', 'chs'], ['', ''], [null, null], ['zh', '简体'], ['ja', 'x'],
  ],
  zhHintFromTitle: [
    ['简体中文'], ['繁體中文'], ['繁简双语'], ['CHS&ENG'], [''], ['国语'], ['简体'], ['繁體'], ['chs'], ['cht'], ['CHS'], ['CHT'], ['zh-hans'], ['gbk'], ['big5'], ['sc'], ['tc'], ['sc中文'], ['xsc'], ['x tc x'], ['english'], ['GB2312'], ['GB18030'], [null], [undefined], ['CHS/CHT'], ['zht'], ['zhs'], ['S C'], ['a-sc-b'],
  ],
  langHintOfLabel: [
    ['cht.sup'], ['chs.srt'], ['movie.zh-cn.ass'], ['movie.zh-tw.srt'], ['x.sc.srt'], ['x.tc.srt'], ['x.zh-hans.ass'], ['x.zh-hant.ass'], ['x.eng.srt'], ['x.chi.srt'], ['x.zh.srt'], ['x.HDR.srt'], ['x.unknown.srt'], ['x.10bit.srt'], ['a.b.cht'], [''], ['cht'], ['.cht'], ['movie.chs.SRT'], [null], [undefined], ['x.zh_cn.srt'], ['x.fre.srt'], ['x.fra.srt'],
  ],
  audioLabelOf: [
    [{ index: 0, lang: 'zh', title: '国语', codec: 'ac-3', channels: 6, def: true }, 0],
    [{ index: 1, lang: 'en', title: '', codec: 'aac', channels: 2, def: false }, 1],
    [{ index: 2, lang: 'ja', title: '日本語', codec: 'flac', channels: 2 }, 2],
    [{ index: 0, lang: 'chi', codec: 'mlpa', channels: 8, def: true }, 0],
    [{ index: 0, codec: '', codecName: '', channels: 0 }, 0],
    [{ index: 0, lang: 'und', title: '', codec: 'mp4a', channels: 6 }, 0],
    [{ lang: 'eng', codec: 'opus', channels: 1, def: true }, 5],
    [null, 0], [undefined, 1],
  ],
  audioTrackParts: [
    [{ index: 0, lang: 'zh', title: '国语', codec: 'ac-3', channels: 6, def: true }, 0],
    [{ lang: 'en', title: '', codec: 'aac', channels: 2 }, 1],
    [{ lang: 'ja', title: '日本語', codec: 'flac', channels: 2 }, 2],
    [{ lang: '', title: '', codec: '', channels: 0 }, 0],
    [{ lang: 'chi', codec: 'mlpa', channels: 8 }, 8],
    [null, 0], [undefined, 2],
  ],
  audioBadges: [
    [{ def: true, copy: true }, 'direct'], [{ def: false, copy: true }, 'direct'], [{ def: true, copy: false }, 'direct'], [{ def: false, copy: false }, 'direct'], [{ def: false }, 'direct'], [null, 'direct'],
    [{ def: true, copy: false }, 'transcode'], [{ def: false, copy: true }, 'transcode'], [null, 'transcode'], [{ def: true, copy: false }, 'other'], [{}, ''], [undefined, undefined],
  ],
  pickInitialAudio: [
    [[{ codec: 'a' }, { codec: 'a' }, { codec: 'a', def: true }]],
    [[{ codec: 'a' }, { codec: 'a' }]],
    [[{ codec: 'a' }, { codec: 'a', def: true }, { codec: 'a', def: true }]],
    [[]], [[{ codec: 'a', def: true }, { codec: 'a' }]],
    [[{ codec: 'a' }, { codec: '', def: true }]],
    [null], [undefined], [[{ def: true }]], [[{ codec: 'x', def: 1 }, { codec: 'y', def: true }]], [[null, { codec: 'b', def: true }]], 'str',
  ],
};
const P4_SHA = {
  subLabel: 'B4E84F432009F655180E21DC263341BE81D9B6D47D6AC25561AE9CBB53980CC8',
  unsupToastText: '7DDD866282B2C62B6E01E764EA21F864D365E357C7606F27032195A7BA332604',
  unsupTitleText: '3162E733B7BAF0BA8239FF8C9F07A0A113C9B3229BDAD26BD8DD480E8104D27A',
  langName: '93F31FB0768B93D9FBAFB11EBA28CCC35C03DB64DEDAE8900D8CAD0F3C14088B',
  subLangName: '4A38EB67C476A081E59B101021C06A1A64AF736C950791F2B7C68EC420A1806A',
  zhHintFromTitle: '68EE2FACCB5B0AECD91FB91FFFFC523AB6997AF0E7B0199F779F27ECE4FA6C8E',
  langHintOfLabel: 'D1AA8BF2C41A799D94D67E9E7460FA5338BB10AB4579A02912D65BA7EE27F663',
  audioLabelOf: '1157417032BC008355FE62E86FFA3D3459380993DCBAA714DEB88505FE720403',
  audioTrackParts: 'A79AC55989C36DFD05715CA39B1197FCC8879F1D55A2B441196501E3EC90001B',
  audioBadges: '74894FC525014A1F5D4DEFC85D115E4B57048C5F848720D4A067D46CF803C4C5',
  pickInitialAudio: '693EDAD37BD3ACDBA96DFE5973506511F9782A5CD8709BBF1CA9A607218A0FBE',
};
let p4Total = 0, p4Pass = 0;
for (const [name, list] of Object.entries(P4_CASES)) {
  const fn4 = vm.runInContext(name, ctx);
  const outs = list.map((args) => {
    try { return JSON.stringify(fn4.apply(null, args)); }
    catch (e) { return 'ERR:' + e.message; }
  });
  const s = sha(outs.join('\n'));
  p4Total++;
  if (s === P4_SHA[name]) p4Pass++; else console.log('  XX  ' + name + ' 输出序列 SHA-256 不一致: ' + s + ' != ' + P4_SHA[name]);
}
ok(p4Pass === p4Total, '第 4 片 11 个函数输出序列 SHA-256 对拍 ' + p4Pass + '/' + p4Total);
const LANG_NAME4 = vm.runInContext('LANG_NAME', ctx);
const HANS4 = vm.runInContext('ZH_HANS_RE', ctx), HANT4 = vm.runInContext('ZH_HANT_RE', ctx);
const CONST4_SHA = '84D471553AFC0177833720CE8384E47835D4B39660BA92957586AD760696E30A';
const const4Got = sha(JSON.stringify(LANG_NAME4) + '\n' + HANS4.source + '/' + HANS4.flags + '\n' + HANT4.source + '/' + HANT4.flags);
ok(const4Got === CONST4_SHA, '第 4 片 LANG_NAME (27 键) 与 ZH_HANS_RE / ZH_HANT_RE source+flags 同基线 SHA-256', const4Got);
ok(Object.keys(LANG_NAME4).length === 27 && LANG_NAME4.chi === '中文' && LANG_NAME4.eng === '英语' && LANG_NAME4.chs === '中文',
  'LANG_NAME 27 键与抽样值');
ok(vm.runInContext("subLabel({index:0,lang:'chi',codec:'hdmv_pgs_subtitle',image:true,title:'简体中文'})", ctx) === '[1] 中文(简) · PGS',
  '抽样: subLabel 简繁 + 编码真名');
ok(vm.runInContext("audioLabelOf({index:0,lang:'zh',title:'国语',codec:'ac-3',channels:6,def:true},0)", ctx) === '[1] 中文 国语 AC-3 5.1 默认',
  '抽样: audioLabelOf 全字段');
ok(vm.runInContext("langHintOfLabel('cht.sup')", ctx) === 'cht' && vm.runInContext("langHintOfLabel('x.HDR.srt')", ctx) === ''
  && vm.runInContext("zhHintFromTitle('繁简双语')", ctx) === '' && vm.runInContext("zhHintFromTitle('CHS&ENG')", ctx) === 'chs',
  '抽样: 语言提示与简繁识别');
ok(vm.runInContext("JSON.stringify(audioBadges({def:true,copy:false},'direct'))", ctx) === JSON.stringify([{ cls: 'au-def', label: '默认', long: '作者标的默认轨' }, { cls: 'au-warn', label: '转 AAC', long: '音轨会转成 AAC(有损)' }]),
  '抽样: audioBadges 两枚徽标');
ok(vm.runInContext("pickInitialAudio([{codec:'a'},{codec:'',def:true}])", ctx) === 0
  && vm.runInContext("pickInitialAudio([{codec:'a'},{codec:'a',def:true}])", ctx) === 1, '抽样: pickInitialAudio 默认轨与不可用轨');

/* ---------- 2e. T-20261218-01: 数值框规格表 / 纯校验 / 属性输出 ---------- */
console.log('\n2e 数值框规格与纯校验 (T-20261218-01)');
const SPEC = vm.runInContext('SP_NUM_SPECS', ctx);
const SPEC_MSG = {
  browseMB: '请填 1~100 的整数(MB), 已恢复原值',
  videoSec: '请填 0~3600 的整数(秒), 已恢复原值',
  capRatio: '请填 1~99 的整数(%), 已恢复原值',
  capCeilGB: '请填 0~1048576 的整数(GB), 已恢复原值',
  capFixedGB: '请填 1~1048576 的整数(GB), 已恢复原值',
  capCeilTB: '请填 0~1024 的数字(TB), 已恢复原值',
  capFixedTB: '请填 0.001~1024 的数字(TB), 已恢复原值',
  keepMonth: '请填 1~120 的整数(月), 已恢复原值',
  keepDay: '请填 1~3600 的整数(日), 已恢复原值',
  scanLimit: '请填 0~5000000 的整数(个), 已恢复原值',
  resultMax: '请填 10~2000 的整数(条), 已恢复原值',
  staleHours: '请填 0~720 的整数(小时), 已恢复原值',
  rebuildHours: '请填 0~720 的整数(小时), 已恢复原值',
  evTimeoutMs: '请填 1~60 的数字(秒), 已恢复原值',
  evCooldownMs: '请填 0~600 的数字(秒), 已恢复原值',
  admIdleMinute: '请填 1~720 的整数(分钟), 已恢复原值',
  admIdleHour: '请填 0.02~12 的数字(小时), 已恢复原值',
  admMaxMinute: '请填 1~10080 的整数(分钟), 已恢复原值',
  admMaxHour: '请填 0.02~168 的数字(小时), 已恢复原值',
};
const specKeys = Object.keys(SPEC);
ok(specKeys.length === 19 && specKeys.every((k) => SPEC_MSG[k] !== undefined),
  '规格表共 19 项 (17 个可编辑框的独立单位变体), 名称集合一致', specKeys.join(','));
const chk = (raw, key) => ctx.spNumCheck(raw, SPEC[key]);
let badMsgPass = 0, badMsgTotal = 0, badMsgMiss = [];
for (const key of specKeys) {
  const spec = SPEC[key];
  const hi = spec.inputMax !== undefined ? spec.inputMax : spec.max;
  for (const raw of ['', '   ', 'A', '-1', String(hi + 1), '1e999']) {
    badMsgTotal++;
    const r = chk(raw, key);
    if (!r.ok && r.msg === SPEC_MSG[key]) badMsgPass++;
    else badMsgMiss.push(key + ':' + JSON.stringify(raw) + '=' + JSON.stringify(r));
  }
}
ok(badMsgPass === badMsgTotal && badMsgTotal === 114,
  '19 项 x 6 类非法输入 (空, 空白, 字母, 负数, 超上界, 非有限) 全部拒绝且文案精确',
  badMsgPass + '/' + badMsgTotal + ' ' + badMsgMiss.slice(0, 4).join(' | '));
let boundsPass = 0, boundsTotal = 0;
const boundsMiss = [];
for (const key of specKeys) {
  const spec = SPEC[key];
  const lo = spec.inputMin !== undefined ? spec.inputMin : spec.min;
  const hi = spec.inputMax !== undefined ? spec.inputMax : spec.max;
  for (const [raw, want] of [[String(lo), spec.factor ? Math.round(lo * spec.factor) : lo],
    [String(hi), spec.factor ? Math.round(hi * spec.factor) : hi]]) {
    boundsTotal++;
    const r = chk(raw, key);
    if (r.ok && r.value === want) boundsPass++;
    else boundsMiss.push(key + ':' + raw + '=' + JSON.stringify(r) + ' want ' + want);
  }
}
ok(boundsPass === boundsTotal && boundsTotal === 38,
  '19 项上下界本身均可接受, 返回数值符合显示/存储换算', boundsPass + '/' + boundsTotal + ' ' + boundsMiss.slice(0, 4).join(' | '));
const intKeys = specKeys.filter((k) => SPEC[k].integer);
let fracPass = 0, fracTotal = 0, fracMiss = [];
for (const key of intKeys) {
  const spec = SPEC[key];
  for (const raw of [String(spec.min + 0.5), '3.5']) {
    fracTotal++;
    const r = chk(raw, key);
    if (!r.ok && r.msg === SPEC_MSG[key]) fracPass++;
    else fracMiss.push(key + ':' + raw + '=' + JSON.stringify(r));
  }
}
ok(intKeys.length === 13 && fracPass === fracTotal && fracTotal === 26,
  '13 个整数规格 (含两种保留期单位与管理员分钟档) 拒绝区间内小数并给出整数模板',
  fracPass + '/' + fracTotal + ' ' + fracMiss.slice(0, 4).join(' | '));
ok(intKeys.every((k) => SPEC_MSG[k].indexOf('整数(') >= 0)
  && specKeys.filter((k) => !SPEC[k].integer).every((k) => SPEC_MSG[k].indexOf('数字(') >= 0),
  '提示的整数/数字口径与规格 integer 字段同源');
ok(chk('1.5', 'evTimeoutMs').ok && chk('1.5', 'evTimeoutMs').value === 1.5
  && chk('1.3', 'evTimeoutMs').ok && chk('0.3', 'evCooldownMs').ok
  && chk('0.025', 'admIdleHour').ok && chk('0.025', 'admIdleHour').value === 0.025
  && chk('11.99', 'admMaxHour').ok && !chk('168.01', 'admMaxHour').ok,
  '小数档允许不在 step 上但在闭区间内的值, 不校验步进');
ok(chk('-0', 'capCeilGB').ok && Object.is(chk('-0', 'capCeilGB').value, 0)
  && !chk('-0', 'capFixedGB').ok && !chk('0', 'capFixedGB').ok,
  '最大值 0 与 -0 归零后合法; 手动值 0 与 -0 拒绝');
ok(chk('0.123456', 'capCeilTB').ok && chk('0.123456', 'capCeilTB').value === 126
  && chk('0', 'capCeilTB').ok && chk('0', 'capCeilTB').value === 0
  && chk('0.0009765625', 'capFixedTB').ok && chk('0.0009765625', 'capFixedTB').value === 1
  && !chk('0.0009', 'capFixedTB').ok && !chk('1024.0001', 'capCeilTB').ok,
  'TB 档允许小数并换算取整为 GB; 手动值低于原生下限与两个上限之外拒绝',
  JSON.stringify([chk('0.123456', 'capCeilTB'), chk('0.0009765625', 'capFixedTB'), chk('0.0009', 'capFixedTB'), chk('1024.0001', 'capCeilTB')]));
ok(ctx.spNumAttrs(SPEC.browseMB) === ' min="1" max="100" step="1"'
  && ctx.spNumAttrs(SPEC.capCeilTB) === ' min="0" max="1024" step="any"'
  && ctx.spNumAttrs(SPEC.capFixedTB) === ' min="0.0009765625" max="1024" step="any"'
  && ctx.spNumAttrs(SPEC.evTimeoutMs) === ' min="1" max="60" step="0.5"'
  && ctx.spNumAttrs(SPEC.admIdleHour) === ' min="0.02" max="12" step="0.01"',
  '原生属性 min / max / step 从同一规格生成 (封面, 上限 GB/TB, 秒, 管理员小时代表)');

/* ---------- 3. 纯度: 不触达 DOM / SP / 外部状态 ---------- */
console.log('\n3 纯度与边界');
const toks = tokenize(util).filter((t) => t.type === 'id').map((t) => t.value);
for (const name of ['SP', 'document', 'window', 'fetch', 'localStorage', 'sessionStorage', 'location', 'history']) {
  ok(!toks.includes(name), 'sp-util.js 不含标识符 ' + name);
}
ok(/^function prettyName\(/.test(util.slice(util.indexOf('function prettyName'))) && util.includes('const NAME_JUNK = new Set(['),
  'NAME_JUNK 与 prettyName 同在 sp-util.js');
for (const name of MOVED3_FN) {
  ok(new RegExp('^(?:async\\s+)?function\\s+' + name + '\\b', 'm').test(util), 'sp-util.js 定义函数 ' + name);
}
ok(/^const SUB_CODEC_NAME = \{/m.test(util) && /^const AUDIO_CODEC_NAME = \{/m.test(util), 'sp-util.js 定义 SUB_CODEC_NAME / AUDIO_CODEC_NAME 两张表');
ok(/^const spEsc = \(s\) => String\(s === undefined \|\| s === null \? '' : s\)/m.test(util), 'sp-util.js 定义 const 箭头 spEsc');
for (const name of MOVED4_FN) {
  ok(new RegExp('^(?:async\\s+)?function\\s+' + name + '\\b', 'm').test(util), 'sp-util.js 定义函数 ' + name);
}
ok(/^const LANG_NAME = \{/m.test(util) && /^const ZH_HANS_RE = /m.test(util) && /^const ZH_HANT_RE = /m.test(util),
  'sp-util.js 定义 LANG_NAME / ZH_HANS_RE / ZH_HANT_RE');

/* ---------- 4. index.html 侧 ---------- */
console.log('\n4 index.html 接线与删除');
for (const name of ALL_MOVED) {
  ok(!new RegExp('^(?:async\\s+)?function\\s+' + name + '\\b', 'm').test(html), 'index.html 不再定义 ' + name);
}
ok(!/^const NAME_JUNK = new Set\(/m.test(html), 'index.html 不再定义 NAME_JUNK');
for (const name of MOVED3_CONST) {
  ok(!new RegExp('^(?:const|let|var)\\s+' + name + '\\b', 'm').test(html), 'index.html 不再定义 const ' + name);
}
for (const name of MOVED4_CONST) {
  ok(!new RegExp('^(?:const|let|var)\\s+' + name + '\\b', 'm').test(html), 'index.html 不再定义 const ' + name);
}
for (const name of MOVED2) {
  ok(new RegExp('^(?:async\\s+)?function\\s+' + name + '\\b', 'm').test(util), 'sp-util.js 定义 ' + name);
}
  ok((html.match(/\bspEsc\(/g) || []).length === 170, 'index.html 仍保留 spEsc( 调用点 170 处 (原 173 减 spUsersBrief 体内 3 处, 再减 T-26 spConfirm 体内 1 处, Q-10 索引触顶告知加 1 处)', (html.match(/\bspEsc\(/g) || []).length);
ok((html.match(/\bsubCodecName\(/g) || []).length === 1 && (html.match(/\baudioCodecText\(/g) || []).length === 0
  && (html.match(/\bspUsersBrief\(/g) || []).length === 2, 'index.html 保留 subCodecName 1 / audioCodecText 0 / spUsersBrief 2 个调用点');
const CALL_EXPECT4 = {
  subLabel: 3, unsupToastText: 2, unsupTitleText: 3, langName: 0, subLangName: 2, zhHintFromTitle: 0,
  langHintOfLabel: 2, audioLabelOf: 1, audioTrackParts: 1, audioBadges: 1, pickInitialAudio: 1,
  audioBitrateText: 1,
};
for (const [name, n] of Object.entries(CALL_EXPECT4)) {
  const got = (html.match(new RegExp('\\b' + name + '\\(', 'g')) || []).length;
  ok(got === n, 'index.html 保留 ' + name + '( 调用点 ' + n + ' 处', got);
}
const tagIdx = html.indexOf('<script src="/sp-util.js"></script>');
const mainIdx = html.lastIndexOf('<script>');
ok(tagIdx > 0, 'index.html 含 <script src="/sp-util.js"></script>');
ok(tagIdx < mainIdx, 'sp-util 标签在主脚本之前');

/* ---------- 5. analyze() 与 parts.json ---------- */
console.log('\n5 analyze() 与 parts.json');
const res = analyze(html);
ok(res.fns.length === 658, 'analyze() 顶层函数 658', res.fns.length);
for (const name of ALL_MOVED) ok(!res.fns.some((f) => f.name === name), 'analyze() 不再含 ' + name);
ok(res.fns.some((f) => f.name === 'spRenderLog') && res.fns.some((f) => f.name === 'shortName'), '其余顶层函数仍在 (spot check)');
const manifest = JSON.parse(fs.readFileSync(PARTS, 'utf8'));
for (const name of ALL_MOVED) ok(!(name in manifest.funcs), 'parts.json 不再含 ' + name);
ok(Object.keys(manifest.funcs).length === 658, 'parts.json 函数条目 658', Object.keys(manifest.funcs).length);
ok(manifest.counts && manifest.counts.home + manifest.counts.set + manifest.counts.both === 658, 'parts.json counts 合计 658');
ok(manifest.counts.home === 72 && manifest.counts.set === 325 && manifest.counts.both === 261,
  'parts.json counts 72/325/261', JSON.stringify(manifest.counts));

/* 主脚本用 vm.Script 编译; util 已在上面 runInContext 通过 */
const mainScript = res.script;
let compiled = true;
try { new vm.Script(mainScript, { filename: 'index-main.js' }); } catch (e) { compiled = false; console.log('  XX  ' + e.message); }
ok(compiled, 'index.html 主脚本 vm.Script 编译通过');

console.log('\nsputilcheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
