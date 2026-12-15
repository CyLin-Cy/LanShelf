#!/usr/bin/env node
/* CHANGELOG 对账 (changeloglint, 2026-12-15, 架构评测 3.7).

   为什么要它:
     CHANGELOG.md 是定案文档的"目录". 目录本身不会自动保鲜:
       1) 写错一个文件名, 读者点开是空的 -> 漏链必须报出来;
       2) 新定案落地了却忘了登记, 目录就一年比一年旧 -> 未提及必须报出来;
       3) 版本号小节与 server.js 注释段对不上 -> 版本对应必须可查.
     三条都是"可被一条命令查出来的事实", 不靠人记.

   规则:
     1. CHANGELOG 里提到的每份 test/定案-*.md 必须存在.          漏链 = 红.
     2. 每份 test/定案-*.md 必须在 CHANGELOG 里被提到 (白名单可豁免);
        且覆盖率 (提到且存在的定案数 / test/定案-*.md 总数) >= 80%.   未提及 = 红, 覆盖率不足 = 红.
     3. CHANGELOG 里的每个 x.y.z 版本小节, 其版本串必须出现在
        server.js 带版本号的注释段 (形如 "// 1.10.1 (2026-10-21): ...").    对不上 = 红.

   用法: node test/changeloglint.mjs     退出码 0 = 通过, 1 = 有违规
   无外部前提, 不启动服务, 不改任何文件.
   判别力由 test/faultinject.mjs 的 changelog-deadlink / changelog-miss / changelog-version 三项钉住. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/changeloglint.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG = path.join(ROOT, 'CHANGELOG.md');
const TEST_DIR = path.join(ROOT, 'test');
const SERVER = path.join(ROOT, 'server.js');
const MIN_COVERAGE = 0.8;

/* 白名单: 允许不在 CHANGELOG 里提及的定案文档 (写文件名, 不放目录).
   目前为空: 43 份全部提及. 将来确有不该进目录的定案时再加, 每加一项覆盖率就少一分. */
const WHITELIST = new Set([]);

let pass = 0;
const violations = [];
const ok = (cond, label) => { if (cond) { pass++; console.log('  OK  ' + label); } return cond; };
const bad = (msg) => { violations.push(msg); console.log('  XX  ' + msg); };

/* ---------- 读取 ---------- */
let logText = '';
try {
  logText = fs.readFileSync(LOG, 'utf8');
} catch (e) {
  console.log('  XX  读不到 CHANGELOG.md: ' + e.message);
  console.log('[XX] changeloglint  1 处违规');
  process.exit(1);
}

const decisionDocs = fs.readdirSync(TEST_DIR)
  .filter((f) => /^定案-.+\.md$/.test(f) && fs.statSync(path.join(TEST_DIR, f)).isFile())
  .sort();
const decisionSet = new Set(decisionDocs);

/* ---------- 规则 1: CHANGELOG 里提到的定案路径必须存在 ---------- */
console.log('\n规则 1: CHANGELOG 里提到的每份 test/定案-*.md 必须存在 (漏链 = 红)');
/* 通配写法 test/定案-*.md 是文档里的泛指, 不是链接; 只把含 * 的匹配剔掉 */
const mentioned = [...new Set([...logText.matchAll(/test\/定案-[^\s`)\]"'<>]+?\.md/g)].map((m) => m[0]))]
  .filter((rel) => !rel.includes('*'))
  .sort();
const dead = mentioned.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
if (dead.length) bad('漏链 ' + dead.length + ' 个: ' + dead.slice(0, 10).join(', '));
else ok(true, '提到 ' + mentioned.length + ' 份定案, 全部存在');

/* ---------- 规则 2: 每份定案都必须被提到, 覆盖率 >= 80% ---------- */
console.log('\n规则 2: 每份 test/定案-*.md 必须在 CHANGELOG 里被提到 (未提及 = 红; 覆盖率 >= ' + Math.round(MIN_COVERAGE * 100) + '%)');
const mentionedNames = new Set(mentioned.map((rel) => path.basename(rel)));
const missing = decisionDocs.filter((f) => !mentionedNames.has(f) && !WHITELIST.has(f));
const covered = decisionDocs.filter((f) => mentionedNames.has(f) && fs.existsSync(path.join(TEST_DIR, f))).length;
const coverage = decisionDocs.length ? covered / decisionDocs.length : 0;
console.log('  [INFO] 定案 ' + decisionDocs.length + ' 份, 提到且存在 ' + covered + ' 份, 覆盖率 ' + (coverage * 100).toFixed(1) + '%');
if (missing.length) bad('未提及 ' + missing.length + ' 份: ' + missing.slice(0, 10).join(', '));
else ok(true, '全部定案都已在 CHANGELOG 中出现 (白名单 ' + WHITELIST.size + ' 项)');
if (coverage < MIN_COVERAGE) bad('覆盖率 ' + (coverage * 100).toFixed(1) + '% 低于 ' + Math.round(MIN_COVERAGE * 100) + '%');
else ok(true, '覆盖率 ' + (coverage * 100).toFixed(1) + '% >= ' + Math.round(MIN_COVERAGE * 100) + '%');

/* ---------- 规则 3: 版本小节必须能在 server.js 的版本注释段找到对应 ---------- */
console.log('\n规则 3: CHANGELOG 的版本小节必须对应 server.js 带版本号的注释');
const headingVersions = [...logText.matchAll(/^##\s+(\d+\.\d+\.\d+)\s+\(/gm)].map((m) => m[1]);
let commentVersions = new Set();
try {
  const srv = fs.readFileSync(SERVER, 'utf8');
  for (const m of srv.matchAll(/^\s*\/\/.*?(\d+\.\d+\.\d+) \(\d{4}-\d{2}-\d{2}\)/gm)) commentVersions.add(m[1]);
} catch (e) {
  bad('读不到 server.js: ' + e.message);
}
const orphanVersions = headingVersions.filter((v) => !commentVersions.has(v));
if (headingVersions.length === 0) bad('CHANGELOG 里找不到形如 "## 1.10.1 (2026-10-21)" 的版本小节');
else if (orphanVersions.length) bad('版本对不上: ' + orphanVersions.join(', ') + ' (server.js 注释段有: ' + [...commentVersions].join(', ') + ')');
else ok(true, '版本 ' + headingVersions.join(', ') + ' 都在 server.js 注释段 (' + [...commentVersions].join(', ') + ')');

/* ---------- 格式提示 (不是硬规则) ---------- */
console.log('\n格式提示');
if (/^##\s+基线之前\s*$/m.test(logText)) console.log('  [INFO] 含 "基线之前" 小节');
else console.log('  [WARN] 缺 "基线之前" 小节');

/* ---------- 汇总 ---------- */
console.log('');
if (violations.length) {
  console.log('[XX] changeloglint  ' + violations.length + ' 处违规');
  process.exit(1);
}
console.log('[ok] changeloglint  ' + pass + ' 项通过, 0 处违规');
process.exit(0);
