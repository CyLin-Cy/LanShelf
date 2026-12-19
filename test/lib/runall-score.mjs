/* Pure result classification helpers for test/runall.mjs (Q-09 step 3 subset).
   No I/O and no dependencies so the rules can be unit-tested directly.

   Classification rules:
   - baseline suites: pass when violation count <= baseline, fail otherwise.
   - failed: non-zero exit, timeout, spawn error, or baseline exceeded.
   - skipped: exit 0, an explicit SKIP line exists, and the output has neither
     an execution summary nor assertion result lines.
   - passed: other exit 0 cases, including partial skips that still produced
     assertion results (for example refusecard without Chrome, mobmenu [skip],
     gracetailcheck [SKIP], sbprobe2 fixture [SKIP]). */

const PASS_FAIL_PATTERNS = [
  /通过 (\d+) \/ 失败 (\d+)/,
  /通过 (\d+) 条, 失败 (\d+) 条/,
  /(\d+) 通过 \/ (\d+) 失败/,
  /(\d+) PASS \/ (\d+) FAIL/,
];

/* Output patterns that prove a suite executed assertions or lint checks. */
const SUMMARY_PATTERNS = [
  ...PASS_FAIL_PATTERNS,
  /\d+ passed \/ \d+ failed/,
  /pass=\d+ fail=\d+/,
  /违规 \d+ 处/,
  /\d+ 文件, 零全角/,
  /\d+ 项通过/,
  /\d+ 项一致/,
];

/* Explicit skip line forms used by existing suites:
   - "SKIP: ..." at line start (NODE_TEST_CONTEXT guard, no LAN, no ffmpeg)
   - "[skip] ..." (p1check no LS_PASS / no CDP)
   - "[SKIP] ..." and "SKIP ..." (partial browser sections)
   The word boundary keeps identifiers such as SKIP_DIRS out. */
const SKIP_LINE_RE = /^\s*(?:\[skip\]|skip\b)/i;

/* Assertion result lines emitted by existing suites. Used as an extra guard
   against classifying a partially skipped suite as whole-suite skipped. */
const ASSERTION_LINE_RE = /^\s*(?:\[ok\]|\[xx\]|\[fail\]|ok\s\s|xx\s\s|pass\s\s|fail\s\s)/im;

export function parseCounts(buf) {
  const text = String(buf || '');
  for (const re of PASS_FAIL_PATTERNS) {
    const m = text.match(re);
    if (m) return { pass: Number(m[1]), fail: Number(m[2]) };
  }
  return null;
}

/* Machine-readable per-suite result marker (Q-09 step 3):
   A suite prints one line of the form
       ##LS_RESULT## {"status":"passed|skipped|failed","assertions":42,"bad":0}
   When present and valid, it takes precedence over heuristic classification, so a
   suite can state its own outcome explicitly (for example a package smoke that must
   be reported as skipped when the runner itself had to stop early). The marker is
   only honored when the JSON parses and status is one of the three known values;
   anything else is ignored and the heuristic path runs. */
const LS_RESULT_RE = /^##LS_RESULT##\s+(\{.*\})\s*$/m;

export function parseLsResult(buf) {
  const text = String(buf || '');
  const m = text.match(LS_RESULT_RE);
  if (!m) return null;
  let obj;
  try { obj = JSON.parse(m[1]); } catch (_) { return null; }
  if (!obj || typeof obj !== 'object') return null;
  if (!['passed', 'skipped', 'failed'].includes(obj.status)) return null;
  return {
    status: obj.status,
    assertions: Number.isInteger(obj.assertions) ? obj.assertions : null,
    bad: Number.isInteger(obj.bad) ? obj.bad : null,
    raw: obj,
  };
}

export function score(buf, code) {
  const text = String(buf || '');
  const m = PASS_FAIL_PATTERNS.map((re) => text.match(re)).find(Boolean);
  if (m) return m[1] + ' 通过 / ' + m[2] + ' 失败';
  const bad = text.match(/违规 (\d+) 处/);
  if (bad) return '违规 ' + bad[1] + ' 处';
  const fw = text.match(/fwlint\s+(\d+) 文件, 零全角/);
  if (fw) return fw[1] + ' 文件, 零全角';
  return code === 0 ? '完成' : '异常退出 code ' + code;
}

export function skipLineOf(buf) {
  const lines = String(buf || '').split(/\r?\n/);
  for (const line of lines) {
    if (SKIP_LINE_RE.test(line)) return line.trim();
  }
  return null;
}

export function hasExecutionSummary(buf) {
  const text = String(buf || '');
  return SUMMARY_PATTERNS.some((re) => re.test(text));
}

export function isWholeSuiteSkip(buf, code) {
  if (code !== 0) return false;
  const text = String(buf || '');
  if (!skipLineOf(text)) return false;
  if (hasExecutionSummary(text)) return false;
  if (ASSERTION_LINE_RE.test(text)) return false;
  return true;
}

export function classifySuite({ code, buf, baseline }) {
  const text = String(buf || '');
  const assertions = parseCounts(text);
  const ls = parseLsResult(text);
  if (ls) {
    const bad = ls.bad != null && ls.assertions != null
      ? ls.assertions + ' 项, 失败 ' + ls.bad + ' 项'
      : (ls.assertions != null ? String(ls.assertions) + ' 项' : '标记结果');
    return {
      status: ls.status,
      pass: ls.status === 'passed',
      label: ls.status === 'passed' ? bad : (ls.status === 'skipped' ? '跳过 (##LS_RESULT##)' : bad),
      reason: ls.status === 'passed' ? null : ls.status,
      skipLine: ls.status === 'skipped' ? '##LS_RESULT##' : null,
      assertions,
    };
  }
  if (baseline != null) {
    const hit = text.match(/违规 (\d+) 处/);
    const n = hit ? Number(hit[1]) : -1;
    const pass = n >= 0 && n <= baseline;
    return {
      status: pass ? 'passed' : 'failed',
      pass,
      label: '违规 ' + (n < 0 ? '?' : n) + ' 处 (基线 ' + baseline + ')',
      reason: pass ? null : 'baseline',
      skipLine: null,
      assertions,
    };
  }
  const skip = skipLineOf(text);
  if (isWholeSuiteSkip(text, code)) {
    return {
      status: 'skipped',
      pass: false,
      label: '跳过',
      reason: skip,
      skipLine: skip,
      assertions,
    };
  }
  const pass = code === 0;
  return {
    status: pass ? 'passed' : 'failed',
    pass,
    label: score(text, code),
    reason: pass ? null : (code === 'timeout' ? 'timeout' : 'exit-code'),
    skipLine: skip,
    assertions,
  };
}
