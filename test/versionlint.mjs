#!/usr/bin/env node
/* 版本号一致性检查 (versionlint).

   为什么要它: 版本号在项目里有**两处独立定义**, 而且没有任何东西保证它们相等 --
     server.js   const APP_VERSION = '1.10.1'
     package.json  "version": "1.10.1"
   README 第 41-42 行只能用文字要求"改版本号时两处一起改". 人一定会忘, 而忘了的后果
   是"关于页显示 1.10.0, 但 npm 包里写 1.10.1"这种很难自证的不一致.

   为什么不让 server.js 去 require package.json: 那会破坏"单文件 node server.js 可跑"
   (README:35). server.js 的卖点之一是拷一个文件就能起服务, 加一个 package.json 依赖
   等于给它加了一个新的运行前提. 所以这里做**校验证**, 不做**合并**.

   用法: node test/versionlint.mjs        (退出码 0 = 一致, 1 = 不一致或读不到)

   ⚠ 本文件自己也要过 fwlint (零全角). 注释一律 ASCII 标点.
   ================================================================================ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let fail = 0;
const bad = (msg) => { fail++; console.log('  XX  ' + msg); };
const ok = (msg) => { console.log('  OK  ' + msg); };

/* ---------------------------------------------------------------- 1. package.json */
let pkgVersion = null;
try {
  const raw = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8');
  const pkg = JSON.parse(raw);
  pkgVersion = String(pkg.version || '').trim();
  if (!pkgVersion) bad('package.json 里没有 version 字段');
} catch (e) {
  bad('读不到 package.json: ' + e.message);
}

/* ---------------------------------------------------------------- 2. server.js */
let appVersion = null;
let appLine = 0;
try {
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    /* 只认行首的 const 声明, 避免匹配到注释里举的例子.
       项目里这一行的实际形状是: const APP_VERSION = '1.10.1'; */
    const m = lines[i].match(/^const APP_VERSION = '([^']*)';?\s*$/);
    if (m) { appVersion = m[1]; appLine = i + 1; break; }
  }
  if (!appVersion) bad("server.js 里找不到 `const APP_VERSION = '...'` 这一行 (行首形式)");
} catch (e) {
  bad('读不到 server.js: ' + e.message);
}

/* ---------------------------------------------------------------- 3. 比对 */
if (pkgVersion && appVersion) {
  if (pkgVersion === appVersion) {
    ok('两处版本号一致: ' + pkgVersion);
  } else {
    bad('版本号不一致 -- server.js:' + appLine + " APP_VERSION='" + appVersion
      + "', package.json version='" + pkgVersion + "'");
    console.log('      改法: 把两处改成同一个值. 只改一处会让"关于页"与"包元数据"对不上.');
  }
}

/* ---------------------------------------------------------------- 4. README 里的版本串 */
/* README 里若出现与 package.json 同"主.次"段的版本串, 也应当完全一致. 当前 README 没有
   写版本号, 所以这条是**前瞻性**的: 将来有人写进去, 这里会立刻咬住.

   ⚠ 不能裸匹配 \d+\.\d+\.\d+: README 里有 127.0.0.1 这种回环地址, 会被当成版本号
     (2026-12-10 实测踩到: 报出 "127.0.0 与 1.10.1 不一致"). 三个收紧条件:
       1) 前面不能是数字或点 (排除 127.0.0.1 里的 0.0.1 与 127.0.0)
       2) 后面不能是数字或点 (同上, 排除尾部截断)
       3) 三段数字每段 1-3 位, 且整体必须与 package.json 的主.次段相同或明显像版本号
     最可靠的是第 3 条的简化版: 只认"主段等于 package.json 主段"的串. 版本号升级时
     主段一般不变 (1.x -> 2.x 是大版本), 而 127 这种回环地址的主段永远不会是 1. */
try {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const pkgMajor = pkgVersion ? pkgVersion.split('.')[0] : '';
  const hits = [...readme.matchAll(/(?<![\d.])(\d{1,3}\.\d{1,3}\.\d{1,3})(?![\d.])/g)]
    .map((m) => m[1])
    /* 只保留"主段与本项目版本相同"的, 这样 127.0.0 之类会被滤掉 */
    .filter((v) => pkgMajor && v.split('.')[0] === pkgMajor);
  const uniq = [...new Set(hits)];
  if (uniq.length === 0) {
    ok('README 里没有与本项目版本同主段的版本串 (无需校验)');
  } else {
    const wrong = uniq.filter((v) => v !== pkgVersion);
    if (wrong.length) {
      bad('README 里的版本串与 package.json 不一致: ' + wrong.join(', ')
        + ' (期望 ' + pkgVersion + ')');
    } else {
      ok('README 里的版本串与 package.json 一致: ' + uniq.join(', '));
    }
  }
} catch (_) {
  /* README 不存在不算失败: 它不是运行必需的 */
  ok('README.md 不存在, 跳过这一项');
}

/* ---------------------------------------------------------------- 汇总 */
console.log('');
if (fail) {
  console.log('[XX] versionlint  ' + fail + ' 处不一致');
  process.exit(1);
}
console.log('[ok] versionlint  ' + pkgVersion + ' (两处定义一致)');
