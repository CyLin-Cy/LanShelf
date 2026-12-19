/* 一次性性能对比: 静态文件"全量 200" vs "304 协商" 两条路径.
   用 node 自带 http 客户端(不经 shell, 引号不会被吃掉).
   用法: node test/perfcheck.mjs                                               */
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/perfcheck.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = 8798;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-perf-'));

function get(pathname, headers = {}) {
  if (!headers['Sec-Fetch-Site'] && !headers['sec-fetch-site']) headers['Sec-Fetch-Site'] = 'same-origin';
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, headers }, (res) => {
      let bytes = 0;
      res.on('data', (c) => { bytes += c.length; });
      res.on('end', () => resolve({ status: res.statusCode, etag: res.headers.etag, bytes, ms: performance.now() - t0 }));
    });
    req.on('error', reject);
    req.end();
  });
}

const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  env: {
    ...process.env, PORT: String(PORT),
    LANSHELF_DATA: path.join(tmp, 'data'),
    LANSHELF_CACHE: path.join(tmp, 'cache'),
    BROWSE_ROOT: tmp,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const stat = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  return { min: s[0], p50: s[Math.floor(s.length / 2)], max: s[s.length - 1] };
};

try {
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    try { await get('/index.html', { 'If-None-Match': '"none"' }); break; } catch {}
  }
  const first = await get('/index.html', { 'If-None-Match': '"none"' });
  console.log(`ETag = ${first.etag}\n`);

  const run = async (label, headers, n = 40) => {
    const rows = [];
    for (let i = 0; i < n; i++) rows.push(await get('/index.html', headers));
    const ms = rows.map((r) => r.ms);
    const st = stat(ms);
    const bytes = rows[rows.length - 1].bytes;
    console.log(`${label}`);
    console.log(`  状态 ${rows[0].status}   正文 ${bytes} 字节   耗时 min/p50/max = `
      + `${st.min.toFixed(3)} / ${st.p50.toFixed(3)} / ${st.max.toFixed(3)} ms`);
  };

  await run('A 全量 200(浏览器没有可用副本时)', { 'If-None-Match': '"none"' });
  await run('B 304(浏览器有副本, 带 ETag 问一句)', { 'If-None-Match': first.etag });
  await run('C 完全不带 If-None-Match(旧 no-store 下浏览器每次就是这样)', {});
} finally {
  try { child.kill(); } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
