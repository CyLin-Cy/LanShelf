/* 故障注入器 (2026-12-12)

   它解决什么问题:
     "这支套件到底会不会红" 目前靠手工: 改一行源码 -> 跑套件 -> 看红不红 -> 恢复.
     2026-12-12 一天里手工做了六七轮, 出了三次险:
       1) 备份文件被上一轮删掉, 差点把注入改动留在工作区(用 git checkout 救回);
       2) 注入的字符串替换长度相同 + mtime 精度不够 -> 服务端静态缓存命中旧内容,
          套件读到的是没注入的版本, 于是"注入后仍全绿", 差点误判成套件没用;
       3) 只记得恢复一处, 忘了另一处.
     这个脚本把整套流程变成一次调用: 改 -> 跑 -> 判 -> **无条件恢复**.

   核心保证:
     - 恢复走 git checkout -- <file>, 不依赖备份文件是否还在
     - 每个注入项都必须**明确写出期望结果**(期望红 / 期望绿), 不写就等于没验
     - 注入后 touch 文件, 逼开服务端静态缓存(mtime + size 双判据)
     - 无论套件跑成什么, finally 里一定恢复; 恢复后再断言 git diff 为空

   用法:
     node test/faultinject.mjs              跑全部注入项
     node test/faultinject.mjs bom-appcss   只跑指定项
     node test/faultinject.mjs --list       列出所有注入项

   前置: 服务在 127.0.0.1:8787 跑着 (多数套件需要它)
   ⚠ 只在**干净工作区**上跑. 有未提交改动时直接拒绝 -- 因为恢复用的是 git checkout,
     那会把你未提交的改动一起冲掉.
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/faultinject.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';

/* ---------------------------------------------------------------------------
   注入项清单.

   每项字段:
     id       命令行选择用的短名
     why      这条注入在验证什么(写给以后的人看)
     file     相对仓库根的路径
     find     必须在文件里**恰好出现一次**的原文(多次出现会拒绝注入, 避免改错地方)
     replace  替换成的文本
     suites   要跑的套件(文件名, 不带 .mjs)
     expect   { 套件名: 'red' | 'green' } -- 期望它红还是绿
     note     期望的失败条数或关键字(可选, 只用于打印, 不做硬判)

   ⚠ expect 必须写明. 一项注入如果只写"跑一下看看", 那它验证不了任何东西 --
     绿了你会说"可能这个故障套件本来就抓不到", 红了你会说"可能是我改错了".
     写死期望之后, 两种偏差都是可判定的.
   --------------------------------------------------------------------------- */
const CASES = [
  {
    id: 'bom-appcss',
    why: '给 app.css 加 UTF-8 BOM. 这是 2026-12-12 真实发生过的事故: 内联进 <style> 后 '
      + '第一条规则选择器变成 "\\uFEFF:root", 不匹配 <html>, 整个 :root 块失效.',
    file: 'public/app.css',
    bom: true,
    suites: ['bomlint', 'cssvar', 'themedark', 'e2e'],
    expect: { bomlint: 'red', cssvar: 'red', themedark: 'red', e2e: 'red' },
    note: 'cssvar 期望 5 红 / themedark 3 红 / e2e 1 红(暗色下 body 透明)',
  },
  {
    id: 'var-undef',
    why: '把一个全局变量的定义删掉(--danger-solid), 模拟"变量没定义". '
      + '验 cssvar 的运行期侧是否真能发现, 而不是只靠静态侧.',
    file: 'public/app.css',
    find: '--danger-solid:#c0392b;',
    replace: '',
    suites: ['cssvar'],
    expect: { cssvar: 'red' },
    note: 'cssvar 期望红: --danger-solid 解析为空',
  },
  {
    id: 'audit-snap',
    why: '把 spAuditSnap() 的返回值改成 null, 等价回退 2026-12-12 那条'
      + '"管理审计文本区自己跳顶/跳底"的修复. 验 sbrepaint 的判别力.',
    file: 'public/index.html',
    find: '  const snap = spAuditSnap();',
    replace: '  const snap = null;   /* FAULT-INJECT */',
    suites: ['sbrepaint'],
    expect: { sbrepaint: 'red' },
    note: 'sbrepaint 期望 A/C 两条红(跳 7425px), B/D 仍绿(极值处恰好正确)',
  },
  {
    id: 'acc-open',
    why: '把折叠面板的默认开合写死成 false, 模拟"全部展开"按钮接错线. '
      + '验 e2e 的折叠全收全展断言.',
    file: 'public/index.html',
    find: '  const open = !(SP.acc && SP.acc[key] === false);',
    replace: '  const open = false;   /* FAULT-INJECT */',
    suites: ['e2e'],
    expect: { e2e: 'red' },
    note: 'e2e 期望 5 个分区的折叠断言全红',
  },
  {
    id: 'acc-classname',
    why: '把折叠面板的类名 .acc 改成 .accx, 模拟"结构改名导致选择器失配". '
      + '这条**专门**验假绿: 如果套件在找不到面板时静默 SKIP, 它就会报绿. '
      + '2026-12-12 修之前确实报绿(26 通过 / 0 失败).',
    file: 'public/index.html',
    find: "'<div class=\"acc' + (open ? ' open' : '')",
    replace: "'<div class=\"accx' + (open ? ' open' : '')",
    suites: ['e2e'],
    expect: { e2e: 'red' },
    note: 'e2e 期望红. 若报绿说明假绿防线被拆掉了',
  },
  {
    id: 'theme-body',
    why: '把 body 的背景色写成透明, 模拟"暗色主题下整页没有背景". '
      + '验 themedark 的 body 背景断言与对比度断言.',
    file: 'public/app.css',
    /* 锚点必须带下一行的内容: 光写 '  :root{' 在文件里出现 4 次
       (L25 主块 + L560/L2932/L3402 三个单变量覆盖块), 会被唯一性检查拒掉.
       实测踩过 -- 那正是这个检查该做的事. */
    find: '  :root{\n    --bg:#0e1116;',
    replace: '  body{background:transparent !important}\n  :root{\n    --bg:#0e1116;',
    suites: ['themedark'],
    expect: { themedark: 'red' },
    note: 'themedark 期望红: body 背景透明 + 对比度算不出',
  },
  {
    id: 'part-missing',
    why: '删掉 parts.json 里 spGoSettings 的条目, 模拟"新增顶层函数漏标记". '
      + '验 partlint 规则 1 (漏标 = 红): 没有它, 将来搬走或新增的函数会静默没有归属.',
    file: 'public/parts.json',
    find: '    "spGoSettings": "set",\n',
    replace: '',
    suites: ['partlint'],
    expect: { partlint: 'red' },
    note: 'partlint 期望红 (漏标 1 个: spGoSettings)',
  },
  {
    id: 'part-ghost',
    why: '把 parts.json 里的 adoptThemePref 改名成不存在的 adoptThemePrefX, 模拟"函数已删或改名而清单没同步". '
      + '验 partlint 规则 2 (幽灵条目 = 红) 与规则 1 同时报出.',
    file: 'public/parts.json',
    find: '    "adoptThemePref": "home",\n',
    replace: '    "adoptThemePrefX": "home",\n',
    suites: ['partlint'],
    expect: { partlint: 'red' },
    note: 'partlint 期望红: 漏标 adoptThemePref + 幽灵条目 adoptThemePrefX',
  },
  {
    id: 'part-badvalue',
    why: '把 parts.json 里 render 的归属改成拼错的 bth, 模拟"手改清单打错字". '
      + '验 partlint 规则 1 对非法取值的判定.',
    file: 'public/parts.json',
    find: '    "render": "both",\n',
    replace: '    "render": "bth",\n',
    suites: ['partlint'],
    expect: { partlint: 'red' },
    note: 'partlint 期望红: 非法取值 render="bth"',
  },
  {
    id: 'changelog-deadlink',
    why: '把 CHANGELOG.md 里 [准入拒绝卡] 的定案路径改成不存在的日期, 模拟"目录写错文件名". '
      + '验 changeloglint 规则 1 (漏链 = 红) 与规则 2 同时报出.',
    file: 'CHANGELOG.md',
    find: '- `test/定案-准入拒绝卡-2026-12-14.md`: 前端读取服务端 `refused`, 渲染拒绝卡而不是失败卡.',
    replace: '- `test/定案-准入拒绝卡-2099-01-01.md`: 前端读取服务端 `refused`, 渲染拒绝卡而不是失败卡.',
    suites: ['changeloglint'],
    expect: { changeloglint: 'red' },
    note: 'changeloglint 期望红: 漏链 1 个 + 未提及 准入拒绝卡',
  },
  {
    id: 'changelog-miss',
    why: '删掉 CHANGELOG.md 里 [准入拒绝卡] 那一行, 模拟"新定案没登记进目录". '
      + '验 changeloglint 规则 2 (未提及 = 红).',
    file: 'CHANGELOG.md',
    find: '- `test/定案-准入拒绝卡-2026-12-14.md`: 前端读取服务端 `refused`, 渲染拒绝卡而不是失败卡.\n',
    replace: '',
    suites: ['changeloglint'],
    expect: { changeloglint: 'red' },
    note: 'changeloglint 期望红: 未提及 1 份 (覆盖率 42/43 仍 >= 80%, 所以必须靠未提及规则红)',
  },
  {
    id: 'changelog-version',
    why: '把 CHANGELOG.md 的 1.10.0 小节标题改成 server.js 注释段里没有的 1.10.9, 模拟"版本号小节写错". '
      + '验 changeloglint 规则 3 (版本对不上 = 红).',
    file: 'CHANGELOG.md',
    find: '## 1.10.0 (2026-10-21)',
    replace: '## 1.10.9 (2026-10-21)',
    suites: ['changeloglint'],
    expect: { changeloglint: 'red' },
    note: 'changeloglint 期望红: 版本对不上 1.10.9',
  },
  {
    id: 'docacheck-key',
    why: '把派生文档缓存键里的 t.src 去掉 (key = \'i|\' + etag), 模拟"缓存键漏了决定字节的字段". '
      + '验 docacheck 能发现: 默认主题(src=default)与 cookie auto(src=cookie) 字节不同但 ETag 相同, '
      + '共用一条缓存就会把 data-theme-src 发错.',
    file: 'server.js',
    find: "  const key = 'i|' + t.src + '|' + etag;",
    replace: "  const key = 'i|' + etag;   /* FAULT-INJECT */",
    suites: ['docacheck'],
    expect: { docacheck: 'red' },
    note: 'docacheck 期望红: 主题变体/属性断言 (schema 类失败)',
  },
];

/* --------------------------------------------------------------------------- */

const say = (s) => console.log(s);

function gitStatusClean() {
  const out = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  /* 只关心**被注入的那些文件**是否干净. 工作区里可能有别的会话的改动,
     AGENTS.md 明确要求不要碰它们 -- 所以按文件判, 不按整个工作区判. */
  return out.split('\n').filter(Boolean).map((l) => l.slice(3).trim().replace(/^"|"$/g, ''));
}

function restore(file) {
  execFileSync('git', ['checkout', '--', file], { cwd: ROOT, encoding: 'utf8' });
}

function touch(file) {
  /* 逼开服务端静态缓存: readStaticCached 按 (mtimeMs, size) 判命中.
     ⚠ 如果注入前后**字节数相同**且 mtime 精度不够(某些文件系统是 1 秒),
       缓存会命中旧内容 -> 套件读到没注入的版本 -> "注入后仍全绿"的假象.
       实测踩过. 所以注入后必须显式改一次 mtime, 并等过一整个毫秒刻度. */
  const now = new Date();
  fs.utimesSync(path.join(ROOT, file), now, now);
}

function runSuite(name) {
  /* 套件自己负责起 Chrome / 断言 / 退出码. 这里只收退出码与最后几行输出. */
  try {
    const out = execFileSync('node', [path.join('test', name + '.mjs')], {
      cwd: ROOT, encoding: 'utf8', timeout: 300000,
      env: { ...process.env, SB_BASE: BASE },
    });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status === undefined ? -1 : e.status, out: (e.stdout || '') + (e.stderr || '') };
  }
}

/** 从套件输出里抠出"通过 N / 失败 M". 抠不到返回 null, 由调用方决定怎么办. */
function parseCounts(out) {
  const m = out.match(/(\d+)\s*通过\s*\/\s*(\d+)\s*失败/);
  if (m) return { pass: Number(m[1]), fail: Number(m[2]) };
  const b = out.match(/违规\s*(\d+)\s*处/);
  if (b) return { pass: null, fail: null, violations: Number(b[1]) };
  if (/\[ok\]/.test(out)) return { pass: null, fail: 0 };
  if (/\[XX\]/.test(out)) return { pass: null, fail: 1 };
  return null;
}

const args = process.argv.slice(2);
if (args.includes('--list')) {
  say('\n可用的注入项:\n');
  for (const c of CASES) {
    say(`  ${c.id.padEnd(16)} ${c.file}`);
    say(`  ${''.padEnd(16)} 套件: ${c.suites.join(', ')}`);
    say(`  ${''.padEnd(16)} 期望: ${Object.entries(c.expect).map(([k, v]) => k + '=' + v).join(' ')}`);
    say('');
  }
  process.exit(0);
}

const picked = args.length ? CASES.filter((c) => args.includes(c.id)) : CASES;
if (!picked.length) {
  say('没有匹配的注入项. 用 --list 看有哪些.');
  process.exit(2);
}

/* 起跑前先确认服务在跑: 大多数套件要它, 不然每条都会"服务没起来"而不是"注入没抓到". */
try {
  const r = await fetch(BASE + '/app.css', { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
} catch (e) {
  say(`\n!! 服务没在跑 (${BASE}): ${e && e.message}`);
  say('   先 npm start, 或用 SB_BASE= 指到别的实例');
  process.exit(2);
}

/* 起跑前确认: 要注入的文件当前必须是干净的.
   否则 git checkout 恢复会把未提交的改动一起冲掉. */
const dirty = gitStatusClean();
const badDirty = picked.map((c) => c.file).filter((f) => dirty.includes(f));
if (badDirty.length) {
  say('\n!! 这些文件有未提交改动, 拒绝注入(恢复会冲掉它们):');
  badDirty.forEach((f) => say('   ' + f));
  say('   先提交或 stash, 再跑本脚本.');
  process.exit(2);
}

/* ⚠ 一个**已知的**边界, 实测过, 写在这里免得以后被当成 bug 排查:
   上面的检查只覆盖"本次要注入的那几个文件". 如果工作区里别处有未提交改动,
   本脚本不会碰它 -- 因为恢复用的是 `git checkout -- <注入的那个文件>`,
   按路径恢复, 不影响其他文件.

   但如果某人在本脚本**运行期间**手动改了正在被注入的那个文件, 恢复时那处改动会丢.
   这个窗口没法用文件锁消除(套件跑起来要几十秒), 所以只能靠"跑的时候别动那几个文件".
   实测: 先给 app.css 加一行脏内容, 再跑只注入 index.html 的项 -- 放行且 app.css 的
   脏内容原样保留, 符合预期. 改成给 index.html 加脏内容再跑同一项 -- 正确拒绝, exit 2. */

say(`\n=== 故障注入: ${picked.length} 项 ===`);
say(`服务: ${BASE}`);

let totalChecks = 0;
const failures = [];

for (const c of picked) {
  say(`\n${'='.repeat(64)}`);
  say(`[${c.id}] ${c.file}`);
  say(`  为什么: ${c.why}`);

  const abs = path.join(ROOT, c.file);
  const before = fs.readFileSync(abs);

  try {
    /* ---- 注入 ---- */
    if (c.bom) {
      const b = Buffer.from([0xEF, 0xBB, 0xBF]);
      fs.writeFileSync(abs, Buffer.concat([b, before]));
      say('  注入: 前置 UTF-8 BOM');
    } else {
      const src = before.toString('utf8');
      const hits = src.split(c.find).length - 1;
      if (hits !== 1) {
        say(`  [SKIP] 锚点在文件里出现 ${hits} 次(要求恰好 1 次), 拒绝注入以免改错地方`);
        failures.push(`${c.id}: 锚点出现 ${hits} 次`);
        continue;
      }
      fs.writeFileSync(abs, src.replace(c.find, c.replace));
      say('  注入: 已替换锚点');
    }
    touch(c.file);
    /* 等一小会儿让 mtime 刻度过去, 并让服务端下一次请求 stat 到新值 */
    await new Promise((r) => setTimeout(r, 250));

    /* ---- 跑套件 ---- */
    for (const s of c.suites) {
      const want = c.expect[s];
      if (!want) {
        say(`  [SKIP] ${s}: 清单里没写期望, 不跑(不写期望等于不验)`);
        failures.push(`${c.id}: ${s} 没写期望`);
        continue;
      }
      const r = runSuite(s);
      const cnt = parseCounts(r.out);
      const isRed = r.code !== 0;
      const got = isRed ? 'red' : 'green';
      totalChecks++;

      const ok = got === want;
      if (!ok) failures.push(`${c.id} / ${s}: 期望 ${want} 实际 ${got} (exit ${r.code})`);
      const cntStr = cnt
        ? (cnt.violations !== undefined ? `违规 ${cnt.violations} 处`
          : (cnt.pass !== null ? `${cnt.pass} 通过 / ${cnt.fail} 失败` : `失败 ${cnt.fail}`))
        : '计数解析不出';
      say(`  ${ok ? '[OK]  ' : '[FAIL]'} ${s.padEnd(12)} 期望 ${want.padEnd(5)} 实际 ${got.padEnd(5)}`
        + ` exit=${String(r.code).padEnd(3)} ${cntStr}`);

      /* 期望红却绿了 -- 把套件最后几行打出来, 便于判断是"套件没用"还是"注入没生效" */
      if (!ok && want === 'red' && got === 'green') {
        const tail = r.out.trim().split('\n').slice(-6);
        tail.forEach((l) => say('           | ' + l));
      }
    }
    if (c.note) say(`  备注: ${c.note}`);
  } finally {
    /* ---- 无条件恢复 ---- */
    try {
      restore(c.file);
      /* 恢复后也 touch 一下: 否则服务端可能还缓存着注入后的内容 */
      touch(c.file);
      await new Promise((r) => setTimeout(r, 250));
      const after = fs.readFileSync(abs);
      const same = Buffer.compare(before, after) === 0;
      say(`  恢复: ${same ? '已还原(逐字节一致)' : '[WARN] 与注入前不一致!'}`);
      if (!same) failures.push(`${c.id}: 恢复后内容与注入前不一致`);
    } catch (e) {
      say(`  恢复失败: ${e && e.message}`);
      failures.push(`${c.id}: 恢复失败 ${e && e.message}`);
    }
  }
}

say(`\n${'='.repeat(64)}`);
say(`合计 ${totalChecks} 项检查, ${failures.length} 项不符预期`);
if (failures.length) {
  failures.forEach((f) => say('  [FAIL] ' + f));
  process.exitCode = 1;
} else {
  say('  全部注入项的结果与期望一致: 该红的都红了, 没有恒绿套件.');
}

/* 收尾再确认一次工作区: 注入的文件必须干净. 这一条比上面任何一条都重要 --
   留下注入改动比漏检危险得多. */
const dirtyAfter = gitStatusClean();
const badAfter = picked.map((c) => c.file).filter((f) => dirtyAfter.includes(f));
if (badAfter.length) {
  say('\n!! 收尾时这些文件仍不干净, 必须人工处理:');
  badAfter.forEach((f) => say('   ' + f));
  process.exitCode = 1;
} else {
  say('  工作区: 注入过的文件均已恢复干净.');
}
