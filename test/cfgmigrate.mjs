/* 配置目录迁移 (server.js 的 migrateLegacyConfig) 的验证 (2026-12-13).

   背景: 2026-12-11 把十份配置从程序目录根搬进 config/ 子目录, 迁移函数有 20 行:
   "目标已存在就跳过, 只搬缺的, 搬不动只记日志不让启动失败". 这段代码在全部既有
   套件里**一次都没被执行过** -- 18 个套件都用 LANSHELF_DATA 指向临时目录, 而迁移
   函数第一行就是 `if (DATA_DIR !== CONFIG_DIR) return;`, 于是永远早退.

   为什么必须实测: 迁移是"用户升级时唯一会跑到的路径", 而它跑坏的后果是配置丢一半.
   读码能看出逻辑形状, 看不出"目标已存在时到底覆盖没覆盖".

   做法: 每个用例复制一份最小程序目录 (server.js + package.json + public/), 在复制件
   的根上摆出待迁移的文件, 起实例, 等端口应答 (迁移发生在 listen 之前, 应答即完成),
   然后关掉进程, 直接查文件系统与启动日志.

   ⚠ 为什么不复用真实程序目录: 迁移会真的移动用户的配置. 复制件隔离, 全程不碰
     E:/LanShelf/config.
   ⚠ 复制件里不设 LANSHELF_DATA (除了用例 4 要验"显式指定时迁移不跑"),
     因为设了它 DATA_DIR 就不等于 CONFIG_DIR, 迁移直接早退.

   用法: node test/cfgmigrate.mjs
   产物: %TEMP%\lanshelf-cfgmigrate\*.log
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .mjs, 含子目录. 本套件自起服务,
   被 --test 拉起会与其它套件抢端口. 这一行把"靠人记住"变成"代码可判". */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/cfgmigrate.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'lanshelf-cfgmigrate');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

fs.mkdirSync(OUT, { recursive: true });

/* 十份待迁移配置. 与 server.js 的 LEGACY_CONFIG_FILES 同序, 但**不从源码抄**:
   这里独立写一份, 少一个就能立刻发现清单被改过. */
const LEGACY = [
  'folders.json', 'users.json', 'covers.json', 'thumbs.json', 'theme.json',
  'browse.json', 'search.json', 'admin.json', 'admin-secret.key', 'file-token.key',
];

/** 复制一份最小程序目录. public/ 只需 index.html (启动路径不读别的). */
function mkApp(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cfg-' + tag + '-'));
  fs.copyFileSync(path.join(ROOT, 'server.js'), path.join(dir, 'server.js'));
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(dir, 'package.json'));
  fs.mkdirSync(path.join(dir, 'public'));
  fs.copyFileSync(path.join(ROOT, 'public', 'index.html'), path.join(dir, 'public', 'index.html'));
  return dir;
}

/** 起实例, 等端口应答, 返回 { log, stop }. 日志落 OUT/<tag>.log. */
async function run(dir, port, tag, extraEnv) {
  const logPath = path.join(OUT, tag + '.log');
  const fd = fs.openSync(logPath, 'w');
  const env = Object.assign({}, process.env, {
    PORT: String(port),
    SEARCH_ENGINE: 'index',
    SHARP_DISABLE: '1',
  }, extraEnv || {});
  // 复制件里不能留 LANSHELF_DATA / LANSHELF_LOG_DIR: 前者会让迁移早退, 后者会改日志去向.
  delete env.LANSHELF_DATA;
  delete env.LANSHELF_CACHE;
  delete env.LANSHELF_LOG_DIR;
  if (extraEnv && extraEnv.LANSHELF_DATA) env.LANSHELF_DATA = extraEnv.LANSHELF_DATA;
  const child = spawn(process.execPath, [path.join(dir, 'server.js')], {
    cwd: dir, env, stdio: ['ignore', fd, fd],
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try { await fetch('http://127.0.0.1:' + port + '/'); up = true; } catch (_) { /* 还没起来 */ }
  }
  const stop = async () => {
    try { child.kill(); } catch (_) { /* 已退 */ }
    await sleep(300);
    try { fs.closeSync(fd); } catch (_) { /* 已关 */ }
  };
  const log = () => { try { return fs.readFileSync(logPath, 'utf8'); } catch { return ''; } };
  return { up, stop, log };
}

const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const listDir = (p) => { try { return fs.readdirSync(p).sort(); } catch { return []; } };

try {
  /* ================= 1. 老布局: 十份全在根上 ================= */
  console.log('\n== 1. 老布局十份全搬 ==');
  {
    const dir = mkApp('all');
    LEGACY.forEach((n, i) => fs.writeFileSync(path.join(dir, n), '{"i":' + i + '}'));
    const s = await run(dir, 8931, 'all');
    ok(s.up, '实例启动 (迁移发生在 listen 之前, 应答即迁移已完成)');
    const cfg = listDir(path.join(dir, 'config'));
    ok(LEGACY.every((n) => cfg.includes(n)), '十份全部出现在 config/ 里', JSON.stringify(cfg));
    const rootLeft = LEGACY.filter((n) => fs.existsSync(path.join(dir, n)));
    ok(rootLeft.length === 0, '程序目录根不再有平铺副本', JSON.stringify(rootLeft));
    ok(/配置已从程序目录根迁移到 config\//.test(s.log()), '启动日志有迁移那一行');
    const moved = LEGACY.filter((n) => /(^|\s|: )/.test('') || true);
    ok(LEGACY.every((n, i) => read(path.join(dir, 'config', n)) === '{"i":' + i + '}'),
      '内容逐份未变 (不是"建了空文件")');
    await s.stop();
    fs.rmSync(dir, { recursive: true, force: true });
    void moved;
  }

  /* ================= 2. 目标已存在: 不覆盖, 只搬缺的 ================= */
  console.log('\n== 2. config/ 已有同名文件时不覆盖 ==');
  {
    const dir = mkApp('merge');
    fs.mkdirSync(path.join(dir, 'config'));
    fs.writeFileSync(path.join(dir, 'config', 'thumbs.json'), '{"old":"KEEP"}');
    fs.writeFileSync(path.join(dir, 'thumbs.json'), '{"new":"SHOULD-NOT-WIN"}');
    fs.writeFileSync(path.join(dir, 'folders.json'), '{"root":"FROM-ROOT"}');
    const s = await run(dir, 8932, 'merge');
    ok(s.up, '实例启动');
    ok(read(path.join(dir, 'config', 'thumbs.json')) === '{"old":"KEEP"}',
      'config/ 里已有的那份没被根上的覆盖', read(path.join(dir, 'config', 'thumbs.json')));
    ok(read(path.join(dir, 'config', 'folders.json')) === '{"root":"FROM-ROOT"}',
      '缺的那份搬进来了', read(path.join(dir, 'config', 'folders.json')));
    ok(!fs.existsSync(path.join(dir, 'folders.json')), '搬走之后根上的源文件消失');
    ok(fs.existsSync(path.join(dir, 'thumbs.json')),
      '被跳过的那份**留在根上** (不删: 迁移只搬不移除已存在的目标)');
    ok(/迁移到 config\/: folders\.json\s*$/.test(s.log().replace(/[\r\n]+/g, '\n').trim())
      || /迁移到 config\/: folders\.json(?![\s\S]*thumbs\.json)/.test(s.log()),
      '日志只列真正搬走的那份', (s.log().match(/迁移到 config\/:.*/) || [''])[0]);
    await s.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  /* ================= 3. config/ 建不出来: 启动不失败 ================= */
  console.log('\n== 3. config/ 无法创建时仍能启动 ==');
  {
    const dir = mkApp('noconf');
    fs.writeFileSync(path.join(dir, 'config'), 'I am a file, not a directory');
    fs.writeFileSync(path.join(dir, 'folders.json'), '{"x":1}');
    const s = await run(dir, 8933, 'noconf');
    ok(s.up, '实例仍然启动 (迁移失败不阻断启动)');
    ok(/失败/.test(s.log()), '日志记下了失败原因', (s.log().match(/folders\.json \(失败[^)]*\)/) || [''])[0]);
    ok(fs.existsSync(path.join(dir, 'folders.json')), '搬不动的源文件原地保留, 没被删');
    await s.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  /* ================= 4. 显式 LANSHELF_DATA: 迁移不跑 ================= */
  console.log('\n== 4. 设了 LANSHELF_DATA 时不迁移 ==');
  {
    const dir = mkApp('envdata');
    const dataDir = path.join(dir, 'mydata');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'folders.json'), '{"x":1}');
    fs.writeFileSync(path.join(dir, 'thumbs.json'), '{"y":2}');
    const s = await run(dir, 8934, 'envdata', { LANSHELF_DATA: dataDir });
    ok(s.up, '实例启动');
    ok(!fs.existsSync(path.join(dir, 'config')), '没有建出 config/ (位置由用户指定)');
    ok(fs.existsSync(path.join(dir, 'folders.json')) && fs.existsSync(path.join(dir, 'thumbs.json')),
      '根上的平铺文件原样不动');
    ok(!/配置已从程序目录根迁移/.test(s.log()), '日志没有迁移那一行');
    await s.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
} catch (e) {
  fail++;
  console.log('\n[XX] 套件异常: ' + (e && e.stack || e));
}

console.log('\n' + (fail ? '[XX]' : '[ok]') + ' cfgmigrate  ' + pass + ' 通过 / ' + fail + ' 失败');
console.log('日志目录: ' + OUT);
process.exit(fail ? 1 : 0);
