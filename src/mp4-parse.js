'use strict';

/* Q-09 A3 (T-20261218-08): MP4 tkhd dimension parser extracted from server.js so tests
   require the real module instead of slicing server.js source text. Pure Buffer parser. */

function parseTkhdDims(hdr) {
  if (!hdr || hdr.length < 84) return null;
  const version = hdr[0];
  const base = version === 1 ? 88 : 76;
  if (hdr.length < base + 8) return null;
  const w = hdr.readUInt32BE(base) / 65536;
  const h = hdr.readUInt32BE(base + 4) / 65536;
  if (!(w > 0 && h > 0) || w > 65535 || h > 65535) return null;
  const mBase = version === 1 ? 52 : 40;
  // matrix must be complete; a short fake tkhd returns the stored size without rotation.
  if (hdr.length >= mBase + 36) {
    const a = hdr.readInt32BE(mBase);
    const b = hdr.readInt32BE(mBase + 4);
    const c = hdr.readInt32BE(mBase + 12);
    const d = hdr.readInt32BE(mBase + 16);
    const near0 = (v) => Math.abs(v) < 0.001 * 65536;
    if (near0(a) && near0(d) && !(near0(b) && near0(c))) {
      const det = (a * d - b * c) / 4294967296;
      if (Math.abs(det - 1) < 0.01) {
        const sw = Math.round(h);
        const sh = Math.round(w);
        if (sw > 0 && sh > 0 && sw <= 65535 && sh <= 65535) return { width: sw, height: sh };
      }
    }
  }
  return { width: Math.round(w), height: Math.round(h) };
}

module.exports = { parseTkhdDims };
