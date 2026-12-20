'use strict';

/* Q-09 A3 (T-20261218-08): FBC pure-JS crypto primitives extracted from index.html.
   Classic script for browsers (global FBC), CommonJS export for node test/admcrypto.mjs require. */

/* ==================== 管理通道密码学原语 (纯 JS) BEGIN ====================
   为什么不用 WebCrypto: crypto.subtle 只在**安全上下文**里存在(https / localhost / file),
   而局域网访问是 http://192.168.x.x -- 那里 crypto.subtle 是 undefined.
   远程管理员登录必须能在明文 HTTP 下工作, 所以只能自己实现.

   手写的是**对称原语**(SHA-256 / HMAC / PBKDF2), 不是协议: 算法公开,逐字节可对照,
   test/admcrypto.mjs 直接 require 本模块, 用 200 组随机输入 + NIST 向量和 node:crypto 对拍.
   ⚠ 改这里一定要跑那支测试, 光看代码看不出错.

   一处性能上的讲究: PBKDF2 要跑 15 万轮, 每轮两次 HMAC. 如果每次都重新把密钥补成 64 字节
   再压一遍, 光这块就占掉一半时间. 所以 hmacPre() 先把 ipad/opad 两个状态算好,
   后面每轮只压消息块 -- 手机上也只要 0.3~1 秒.

   这段里全是位运算, 故意写得紧凑, 没有拆成"可读版本再优化": 拆开以后两个版本迟早会走偏.
   ==================== 管理通道密码学原语 BEGIN-END-MARK ==================== */
const FBC = (function () {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const IV = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);

  function words(b) {
    const W = new Uint32Array(64);
    for (let i = 0; i < 16; i++) {
      W[i] = (b[i * 4] << 24) | (b[i * 4 + 1] << 16) | (b[i * 4 + 2] << 8) | b[i * 4 + 3];
    }
    return W;
  }

  function compress(H, W) {
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15], y = W[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  function out(H) {
    const o = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
      o[i * 4] = H[i] >>> 24; o[i * 4 + 1] = (H[i] >>> 16) & 255;
      o[i * 4 + 2] = (H[i] >>> 8) & 255; o[i * 4 + 3] = H[i] & 255;
    }
    return o;
  }

  /** 前缀已经吸收进 H0 的情况(前缀长度 prefixLen 字节). HMAC 就是靠它省掉每轮压密钥的. */
  function hashPrefix(H0, msg, prefixLen) {
    const H = new Uint32Array(H0);
    const len = msg.length;
    const rem = len & 63;
    const pad = (rem < 56 ? 56 : 120) - rem;
    const buf = new Uint8Array(len + pad + 8);
    buf.set(msg, 0);
    buf[len] = 0x80;
    const bits = (prefixLen + len) * 8;
    const dv = new DataView(buf.buffer);
    dv.setUint32(buf.length - 8, Math.floor(bits / 4294967296));
    dv.setUint32(buf.length - 4, bits >>> 0);
    for (let off = 0; off < buf.length; off += 64) compress(H, words(buf.subarray(off, off + 64)));
    return out(H);
  }

  function sha256(msgBytes) { return hashPrefix(IV, msgBytes, 0); }

  function hmacPre(keyBytes) {
    let k = keyBytes;
    if (k.length > 64) k = sha256(k);
    const ip = new Uint8Array(64), op = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      const b = i < k.length ? k[i] : 0;
      ip[i] = b ^ 0x36; op[i] = b ^ 0x5c;
    }
    const inner = new Uint32Array(IV), outer = new Uint32Array(IV);
    compress(inner, words(ip));
    compress(outer, words(op));
    return { inner, outer };
  }

  function hmacRun(pre, msg) {
    return hashPrefix(pre.outer, hashPrefix(pre.inner, msg, 64), 64);
  }

  function hmac(keyBytes, msgBytes) { return hmacRun(hmacPre(keyBytes), msgBytes); }

  /** PBKDF2-HMAC-SHA256, 只出 32 字节(一整个块), 正好够 SCRAM 的 K. */
  function pbkdf2(passBytes, saltBytes, iterations) {
    const pre = hmacPre(passBytes);
    const s1 = new Uint8Array(saltBytes.length + 4);
    s1.set(saltBytes, 0);
    s1[s1.length - 1] = 1;
    let u = hmacRun(pre, s1);
    const t = u.slice();
    for (let i = 1; i < iterations; i++) {
      u = hmacRun(pre, u);
      for (let j = 0; j < 32; j++) t[j] ^= u[j];
    }
    return t;
  }

  function utf8(s) {
    const str = String(s);
    const outArr = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) outArr.push(c);
      else if (c < 0x800) outArr.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        // 代理对(emoji 之类): 合成一个码点再按 4 字节编
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        outArr.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else if (c >= 0xd800 && c <= 0xdfff) outArr.push(0xef, 0xbf, 0xbd);   // 孤立代理项 -> U+FFFD
      else outArr.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(outArr);
  }

  function toBytes(x) { return typeof x === 'string' ? utf8(x) : (x instanceof Uint8Array ? x : new Uint8Array(x)); }

  function b64(bytes) {
    let s = '';
    const b = toBytes(bytes);
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }

  function unb64(str) {
    const s = atob(String(str));
    const o = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
    return o;
  }

  function hex(bytes) {
    let s = '';
    for (const b of toBytes(bytes)) s += (b < 16 ? '0' : '') + b.toString(16);
    return s;
  }

  function xor(a, b) {
    const o = new Uint8Array(a.length);
    for (let i = 0; i < a.length; i++) o[i] = a[i] ^ b[i];
    return o;
  }

  return { sha256, hmac, hmacPre, hmacRun, pbkdf2, utf8, toBytes, b64, unb64, hex, xor };
})();
/* ==================== 管理通道密码学原语 END ==================== */

if (typeof module !== 'undefined' && module.exports) module.exports = FBC;
