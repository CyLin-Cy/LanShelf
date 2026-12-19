/* T-20261218-08 (Q-09 step 3) pure unit test for runall result classification.
   Covers the original score() summary formats and the new classifySuite()
   passed / failed / skipped rules, including partial-skip output samples.
   No service, no file I/O, no dependencies.
   Usage: node test/runallscore.mjs */

import {
  classifySuite,
  hasExecutionSummary,
  isWholeSuiteSkip,
  parseLsResult,
  parseCounts,
  score,
  skipLineOf,
} from './lib/runall-score.mjs';

let pass = 0;
let fail = 0;
const ok = (cond, label, extra) => {
  if (cond) {
    pass++;
    console.log('  OK  ' + label);
  } else {
    fail++;
    console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + String(extra)));
  }
};
const classify = (code, buf, baseline) => classifySuite({ code, buf, baseline });

/* ---------- score() keeps the existing human labels ---------- */
ok(score('通过 12 / 失败 0', 0) === '12 通过 / 0 失败', 'score: 通过 N / 失败 M');
ok(score('cachecheck: 通过 7 条, 失败 0 条', 0) === '7 通过 / 0 失败', 'score: 通过 N 条, 失败 M 条');
ok(score('9 通过 / 1 失败', 1) === '9 通过 / 1 失败', 'score: N 通过 / M 失败');
ok(score('缩略图版式自检:284 PASS / 0 FAIL', 0) === '284 通过 / 0 失败', 'score: N PASS / M FAIL');
ok(score('扫描 3 个文件; 违规 2 处', 1) === '违规 2 处', 'score: 违规 N 处');
ok(score('[ok] fwlint   321 文件, 零全角', 0) === '321 文件, 零全角', 'score: fwlint 文件数');
ok(score('no summary here', 0) === '完成', 'score: 无摘要且退出 0 -> 完成');
ok(score('no summary here', 1) === '异常退出 code 1', 'score: 无摘要且退出 1 -> 异常退出');
ok(score('no summary here', 'timeout') === '异常退出 code timeout', 'score: 超时标签');

/* ---------- parseCounts() ---------- */
const pc = parseCounts('refusecard: 88 通过 / 0 失败');
ok(pc && pc.pass === 88 && pc.fail === 0, 'parseCounts 返回通过/失败数');
ok(parseCounts('no counts') === null, 'parseCounts 无摘要返回 null');

/* ---------- skipLineOf() and false-positive guards ---------- */
ok(skipLineOf('SKIP: 本套件需手动跑 (node test/commentlint.mjs)') === 'SKIP: 本套件需手动跑 (node test/commentlint.mjs)', 'skipLineOf: SKIP: 行');
ok(skipLineOf('  [skip] 没有 LS_PASS: 走完整链路必须用真实账号密码, 跳过 (exit 0)') === '[skip] 没有 LS_PASS: 走完整链路必须用真实账号密码, 跳过 (exit 0)', 'skipLineOf: [skip] 行');
ok(skipLineOf('  [SKIP] 找不到 Chrome, 浏览器段略过') === '[SKIP] 找不到 Chrome, 浏览器段略过', 'skipLineOf: [SKIP] 行');
ok(skipLineOf('SKIP_DIRS = 1') === null, 'skipLineOf: SKIP_DIRS 不误判');
ok(skipLineOf('skipped 3 items') === null, 'skipLineOf: skipped 不误判');
ok(skipLineOf('no marker') === null, 'skipLineOf: 普通输出返回 null');

/* ---------- whole-suite skip forms used by existing suites ---------- */
const skipCases = [
  ['NODE_TEST_CONTEXT', 'SKIP: 本套件需手动跑 (node test/commentlint.mjs)\n'],
  ['admui no-lan', 'SKIP: 没有可用的局域网 IPv4 (取到 none), 造不出远程视角; 需要时用 ADMUI_LAN_IP 指定, 或在有以太网/Wi-Fi 的机器上跑\n'],
  ['synclive no-lan', 'SKIP: 没有可用的局域网 IPv4 (取到 none), 造不出远程管理员视角\n'],
  ['channels no-ffmpeg', 'SKIP: 没有 ffmpeg / ffprobe, 本套件测的是转封装链路上的声道判据\n'],
  ['p1check no-password', '[skip] 没有 LS_PASS: 走完整链路必须用真实账号密码, 跳过 (exit 0)\n'],
  ['p1check no-cdp', '[skip] CDP 端口 9223 不通 (设备没连 / Chrome 没开 / forward 没建), 跳过 (exit 0)\n'],
];
for (const [name, buf] of skipCases) {
  const r = classify(0, buf);
  ok(r.status === 'skipped' && r.pass === false && r.label === '跳过', name + ' -> skipped');
  ok(r.skipLine && r.skipLine.length > 0, name + ' 记录 skipLine');
  ok(isWholeSuiteSkip(buf, 0) === true, name + ' isWholeSuiteSkip true');
  const bad = classify(1, buf);
  ok(bad.status === 'failed' && bad.pass === false && bad.reason === 'exit-code', name + ' 退出非 0 -> failed');
}

/* ---------- partial skips must stay passed ---------- */
const refusePartial = [
  '  OK  needBytes 有值 (5242880)',
  '== 层 2: 前端渲染 ==',
  '  SKIP 找不到 Chrome, 跳过渲染层',
  '  OK  拒绝后文件数不变 (4 -> 4)',
  '',
  '88 通过 / 0 失败',
].join('\n');
const rRefuse = classify(0, refusePartial);
ok(rRefuse.status === 'passed' && rRefuse.pass === true && rRefuse.label === '88 通过 / 0 失败',
  'refusecard 部分跳过 + 通过断言 -> passed', JSON.stringify(rRefuse));
ok(rRefuse.skipLine === 'SKIP 找不到 Chrome, 跳过渲染层', 'refusecard 保留 skipLine 供排查');

const gracePartial = [
  '  OK  A 段服务端断言通过',
  '  [SKIP] 找不到 Chrome, 浏览器段略过',
  '',
  'gracetailcheck: 通过 30 条, 失败 0 条',
].join('\n');
const rGrace = classify(0, gracePartial);
ok(rGrace.status === 'passed' && rGrace.label === '30 通过 / 0 失败', 'gracetailcheck 部分跳过 -> passed', JSON.stringify(rGrace));

const mobPartial = [
  '  OK  K4 位置没变',
  '  [skip] 面包屑[根]按钮不存在 -- 说明此时已不在树里(K3/K4 的连带表现)',
  '  OK  M1 先回到多选态',
  '',
  '通过 120 / 失败 0',
].join('\n');
const rMob = classify(0, mobPartial);
ok(rMob.status === 'passed' && rMob.label === '120 通过 / 0 失败', 'mobmenu 单项 [skip] -> passed', JSON.stringify(rMob));

const sbPartial = [
  '  [SKIP] 跳过 #foo                      sbW=0  (无自身 max-height, 夹具给不出溢出)',
  '  [OK]   应隐藏 #bar                    sbW=0 sw=none',
  '',
  '20 通过 / 0 失败',
].join('\n');
const rSb = classify(0, sbPartial);
ok(rSb.status === 'passed' && rSb.label === '20 通过 / 0 失败', 'sbprobe2 夹具项 [SKIP] -> passed', JSON.stringify(rSb));

const partialNoSummary = '  OK  assertion ran\n  [SKIP] optional section skipped\n';
const rPartialNoSummary = classify(0, partialNoSummary);
ok(rPartialNoSummary.status === 'passed' && rPartialNoSummary.label === '完成',
  '有断言结果行但无摘要 -> 不判整支 skipped', JSON.stringify(rPartialNoSummary));

/* ---------- timeout and non-zero exit are failures ---------- */
const rTimeout = classify('timeout', 'SKIP: 本套件需手动跑 (node test/commentlint.mjs)\n');
ok(rTimeout.status === 'failed' && rTimeout.reason === 'timeout' && rTimeout.label === '异常退出 code timeout',
  'timeout -> failed', JSON.stringify(rTimeout));
const rExit = classify(2, 'no summary');
ok(rExit.status === 'failed' && rExit.reason === 'exit-code' && rExit.label === '异常退出 code 2',
  '非 0 退出 -> failed', JSON.stringify(rExit));

/* ---------- baseline suites keep their original rule ---------- */
const b0 = classify(0, '扫描 3 个文件; 违规 0 处', 0);
ok(b0.status === 'passed' && b0.pass === true && b0.label === '违规 0 处 (基线 0)', 'baseline 0 且违规 0 -> passed');
const b1 = classify(1, '违规 2 处', 0);
ok(b1.status === 'failed' && b1.reason === 'baseline' && b1.label === '违规 2 处 (基线 0)', 'baseline 超限 -> failed');
const b2 = classify(1, '违规 2 处', 5);
ok(b2.status === 'passed' && b2.label === '违规 2 处 (基线 5)', 'baseline 内违规 -> passed');
const b3 = classify(0, 'no violation count', 0);
ok(b3.status === 'failed' && b3.label === '违规 ? 处 (基线 0)', 'baseline 缺违规计数 -> failed');

/* ---------- normal pass ---------- */
const normal = classify(0, '  OK  all good\n');
ok(normal.status === 'passed' && normal.pass === true && normal.label === '完成', '无跳过且退出 0 -> passed');

/* ---------- execution summary detection ---------- */
ok(hasExecutionSummary('扫描 1 个文件; 违规 0 处') === true, 'hasExecutionSummary: 违规 N 处');
ok(hasExecutionSummary('[ok] fwlint   321 文件, 零全角') === true, 'hasExecutionSummary: fwlint');
ok(hasExecutionSummary('[ok] themelint   10 项一致') === true, 'hasExecutionSummary: themelint');
ok(hasExecutionSummary('[ok] partlint   3 项通过, 0 处违规') === true, 'hasExecutionSummary: partlint');
ok(hasExecutionSummary('SUMMARY 3 passed / 0 failed') === true, 'hasExecutionSummary: passed/failed');
ok(hasExecutionSummary('SKIP: 没有 ffmpeg / ffprobe, 本套件测的是转封装链路上的声道判据') === false,
  'hasExecutionSummary: skip 行不算摘要');

/* ---------- ##LS_RESULT## machine-readable marker (Q-09 step 3) ---------- */
const lsPass = '  OK  x\n##LS_RESULT## {"status":"passed","assertions":46,"bad":0}\n';
const lsSkip = '##LS_RESULT## {"status":"skipped","reason":"no-ffmpeg"}\n';
const lsFail = '##LS_RESULT## {"status":"failed","assertions":12,"bad":3}\n';
ok(parseLsResult(lsPass) && parseLsResult(lsPass).status === 'passed', 'parseLsResult: passed');
ok(parseLsResult(lsPass).assertions === 46 && parseLsResult(lsPass).bad === 0, 'parseLsResult: 数值字段');
ok(parseLsResult(lsSkip) && parseLsResult(lsSkip).status === 'skipped', 'parseLsResult: skipped');
ok(parseLsResult(lsFail) && parseLsResult(lsFail).status === 'failed' && parseLsResult(lsFail).bad === 3, 'parseLsResult: failed');
ok(parseLsResult('no marker') === null, 'parseLsResult: 无标记返回 null');
ok(parseLsResult('##LS_RESULT## not-json') === null, 'parseLsResult: 坏 JSON 返回 null');
ok(parseLsResult('##LS_RESULT## {"status":"weird"}') === null, 'parseLsResult: 未知 status 返回 null');
const rLsPass = classify(0, lsPass);
ok(rLsPass.status === 'passed' && rLsPass.pass === true && rLsPass.label === '46 项, 失败 0 项',
  '##LS_RESULT## passed 覆盖启发式', JSON.stringify(rLsPass));
const rLsSkip = classify(0, lsSkip);
ok(rLsSkip.status === 'skipped' && rLsSkip.pass === false, '##LS_RESULT## skipped 覆盖启发式', JSON.stringify(rLsSkip));
const rLsFail = classify(2, lsFail);
ok(rLsFail.status === 'failed' && rLsFail.pass === false && rLsFail.label === '12 项, 失败 3 项',
  '##LS_RESULT## failed 覆盖退出码语义', JSON.stringify(rLsFail));
const rLsOverride = classify(2, '  OK  all good\n##LS_RESULT## {"status":"skipped","reason":"early-stop"}\n');
ok(rLsOverride.status === 'skipped', '##LS_RESULT## 优先于非零退出码', JSON.stringify(rLsOverride));

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
