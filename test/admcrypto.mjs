/* 纯 JS 密码学原语的对拍检查 (2026-10-21).
   为什么必须有这一支: 远程管理员登录用的 SHA-256 / HMAC / PBKDF2 是**手写在页面里的**
   (明文 HTTP 下 crypto.subtle 不存在, 详见 index.html 那段注释). 手写密码学的错误
   通常不是"崩了", 而是"某一种长度下算错一位" -- 只有和 node:crypto 逐位对拍才看得见.

   做法: 直接 require public/fbc.js 真实模块, 和 node:crypto 比 sha256 / hmac / pbkdf2,
   再加一组 NIST 风格的定值向量.

   用法: node test/admcrypto.mjs
*/
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const HTML = path.join(ROOT, 'public', 'index.html');
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + String(extra).slice(0, 240) : '')); }
};

const FBC = require(path.join(ROOT, 'public', 'fbc.js'));
const html = fs.readFileSync(HTML, 'utf8');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(html.indexOf('const FBC = (function () {') < 0 && html.includes('<script src="/fbc.js"></script>'), 'index.html no longer inlines FBC and loads /fbc.js');
ok(srv.includes("'/fbc.js'") && srv.includes('<script src="/fbc.js"></script>'), 'server.js serves /fbc.js and injects it into serveSettings');

const B = (x) => Buffer.from(x);
const hex = (u8) => Buffer.from(u8).toString('hex');

// ---------------------------------------------------------------- 1. SHA-256
console.log('\n== 1. SHA-256 ==');
const shaCases = [
  ['', '空串'],
  ['abc', 'abc'],
  ['a'.repeat(55), '55 字节(填充前刚好差 1)'],
  ['a'.repeat(56), '56 字节(要补一整块)'],
  ['a'.repeat(63), '63 字节'],
  ['a'.repeat(64), '64 字节(整块)'],
  ['a'.repeat(65), '65 字节'],
  ['中文测试: 中文占三字节', 'UTF-8 中文'],
  ['😀🎬 表情(代理对)', 'UTF-8 代理对'],
];
for (const [msg, label] of shaCases) {
  const want = crypto.createHash('sha256').update(Buffer.from(msg, 'utf8')).digest('hex');
  const got = hex(FBC.sha256(FBC.utf8(msg)));
  ok(want === got, 'sha256 ' + label, got + ' != ' + want);
}
ok(hex(FBC.sha256(FBC.utf8('abc'))) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  'NIST 向量: sha256("abc")');

// ---------------------------------------------------------------- 2. HMAC
console.log('\n== 2. HMAC-SHA256 ==');
const keyLens = [0, 1, 32, 63, 64, 65, 100, 200];
for (const kl of keyLens) {
  const key = crypto.randomBytes(kl);
  const msg = crypto.randomBytes(37);
  const want = crypto.createHmac('sha256', key).update(msg).digest('hex');
  const got = hex(FBC.hmac(new Uint8Array(key), new Uint8Array(msg)));
  ok(want === got, `hmac 密钥 ${kl} 字节`, got + ' != ' + want);
}
ok(hex(FBC.hmac(FBC.utf8('key'), FBC.utf8('The quick brown fox jumps over the lazy dog')))
  === 'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
  'RFC 4231 风格定值向量');

// ---------------------------------------------------------------- 3. PBKDF2
console.log('\n== 3. PBKDF2-HMAC-SHA256 ==');
for (const iter of [1, 2, 3, 1000, 4096]) {
  const pass = crypto.randomBytes(11);
  const salt = crypto.randomBytes(16);
  const want = crypto.pbkdf2Sync(pass, salt, iter, 32, 'sha256').toString('hex');
  const got = hex(FBC.pbkdf2(new Uint8Array(pass), new Uint8Array(salt), iter));
  ok(want === got, `pbkdf2 iter=${iter}`, got + ' != ' + want);
}
{
  const want = crypto.pbkdf2Sync('password', 'salt', 1, 32, 'sha256').toString('hex');
  ok(hex(FBC.pbkdf2(FBC.utf8('password'), FBC.utf8('salt'), 1)) === want, 'pbkdf2 口令/盐都是字符串');
}

// ---------------------------------------------------------------- 4. 随机对拍
console.log('\n== 4. 200 组随机对拍 ==');
let bad = 0;
for (let i = 0; i < 200; i++) {
  const msg = crypto.randomBytes(1 + Math.floor(Math.random() * 300));
  if (hex(FBC.sha256(new Uint8Array(msg))) !== crypto.createHash('sha256').update(msg).digest('hex')) bad++;
  const key = crypto.randomBytes(Math.floor(Math.random() * 90));
  if (hex(FBC.hmac(new Uint8Array(key), new Uint8Array(msg)))
    !== crypto.createHmac('sha256', key).update(msg).digest('hex')) bad++;
}
ok(bad === 0, '200 组随机 sha256 + hmac 全对', bad + ' 组不一致');

// ---------------------------------------------------------------- 5. 实际登录用到的量级
console.log('\n== 5. 150000 轮的实际耗时 ==');
{
  const pass = FBC.utf8('secret123');
  const salt = crypto.randomBytes(16);
  const t0 = Date.now();
  const got = hex(FBC.pbkdf2(pass, new Uint8Array(salt), 150000));
  const ms = Date.now() - t0;
  const want = crypto.pbkdf2Sync(Buffer.from(pass), salt, 150000, 32, 'sha256').toString('hex');
  ok(got === want, `150000 轮结果与 node:crypto 一致(${ms} ms)`, got + ' != ' + want);
  ok(ms < 8000, `150000 轮在 8 秒内(${ms} ms, 手机上会再慢 2~3 倍)`);
}

// ---------------------------------------------------------------- 6. 编解码
console.log('\n== 6. base64 / hex / xor ==');
{
  const raw = crypto.randomBytes(45);
  ok(Buffer.from(FBC.unb64(FBC.b64(new Uint8Array(raw)))).equals(raw), 'base64 往返');
  ok(FBC.hex(new Uint8Array(raw)) === raw.toString('hex'), 'hex 与 Buffer 一致');
  const x = crypto.randomBytes(32), y = crypto.randomBytes(32);
  const z = FBC.xor(new Uint8Array(x), new Uint8Array(y));
  const want = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) want[i] = x[i] ^ y[i];
  ok(Buffer.from(z).equals(want), 'xor 逐字节');
  // xor 两次回到原值(登录协议的 proof 就是这么还原 ClientKey 的)
  ok(Buffer.from(FBC.xor(FBC.xor(new Uint8Array(x), new Uint8Array(y)), new Uint8Array(y))).equals(x), 'xor 自反');
}

// ---------------------------------------------------------------- 7. utf8
console.log('\n== 7. UTF-8 编码 ==');
for (const s of ['', 'ascii', '中文', '混合 abc 中文 123', '😀🎬', 'e\u0301']) {
  ok(Buffer.from(FBC.utf8(s)).equals(Buffer.from(s, 'utf8')), 'utf8 ' + JSON.stringify(s));
}

console.log(`\n== 结果: ${pass} 通过 / ${fail} 失败 ==`);
process.exit(fail ? 1 : 0);
