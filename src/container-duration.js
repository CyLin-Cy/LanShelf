'use strict';

/* Q-09 A3 (T-20261218-08): AVI/ASF/FLV header duration parsers extracted from server.js.
   Pure Buffer helpers; server.js keeps readChunkSync/probeHeaderOnly IO orchestration. */

function riffDuration(buf) {
  if (buf.length < 12) return 0;
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'AVI ') return 0;
  let us = 0, frames = 0;
  const walk = (start, end) => {
    let p = start;
    while (p + 8 <= end) {
      const id = buf.toString('latin1', p, p + 4);
      const size = buf.readUInt32LE(p + 4);
      const body = p + 8;
      if (body + size > end) return;
      if (id === 'LIST' && buf.toString('latin1', body, body + 4) === 'hdrl') {
        walk(body + 4, Math.min(body + size, end));
      } else if (id === 'avih' && size >= 24) {
        us = buf.readUInt32LE(body);
        frames = buf.readUInt32LE(body + 16);
      }
      if (us > 0 && frames > 0) return;
      p = body + size + (size & 1);
    }
  };
  walk(12, buf.length);
  if (!(us > 0) || !(frames > 0)) return 0;
  const sec = (us * frames) / 1e6;
  return (sec > 0 && sec < 7 * 24 * 3600) ? Math.round(sec * 1000) / 1000 : 0;
}

const ASF_HEADER_GUID = Buffer.from('3026b2758e66cf11a6d900aa0062ce6c', 'hex');
const ASF_FILEPROP_GUID = Buffer.from('a1dcab8c47a9cf118ee400c00c205365', 'hex');

/** WMV/ASF total duration: File Properties Play Duration (100ns) minus Preroll (ms). */
function asfDuration(buf) {
  if (buf.length < 80 || !buf.subarray(0, 16).equals(ASF_HEADER_GUID)) return 0;
  let p = 30;
  while (p + 24 <= buf.length) {
    const size = Number(buf.readBigUInt64LE(p + 16));
    if (!(size >= 24) || p + size > buf.length) break;
    if (buf.subarray(p, p + 16).equals(ASF_FILEPROP_GUID) && size >= 24 + 64) {
      const body = p + 24;
      const play = Number(buf.readBigUInt64LE(body + 40));
      const preroll = Number(buf.readBigUInt64LE(body + 56));
      if (!(play > 0)) return 0;
      const sec = play / 1e7 - preroll / 1000;
      return (sec > 0 && sec < 7 * 24 * 3600) ? Math.round(sec * 1000) / 1000 : 0;
    }
    p += size;
  }
  return 0;
}

/** FLV total duration: heuristic AMF0 duration number in the header window. */
function flvDuration(buf) {
  if (buf.length < 16 || buf.toString('latin1', 0, 3) !== 'FLV') return 0;
  const idx = buf.indexOf(Buffer.from('duration', 'latin1'));
  if (idx < 0 || idx + 9 > buf.length || buf[idx + 8] !== 0x00) return 0;
  const sec = buf.readDoubleBE(idx + 9);
  return (sec > 0 && sec < 7 * 24 * 3600) ? Math.round(sec * 1000) / 1000 : 0;
}

module.exports = { riffDuration, asfDuration, flvDuration, ASF_HEADER_GUID, ASF_FILEPROP_GUID };
