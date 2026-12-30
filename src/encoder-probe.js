'use strict';

/* Q-09 A3 (T-20261218-08): ffmpeg encoder probe with an instance-owned cache.
   execFileSync is injected so tests can exercise the real probe without spawning ffmpeg.
   T-20261230-14 (M-03): positive results are cached without expiry; negative results
   (execFileSync threw/timed out, or the encoder is absent) expire after negTtlMs
   (default 120000 ms) so a fixed ffmpeg or a transient failure can recover without reset(). */

const DEFAULT_NEG_TTL_MS = 120000;

function createEncoderProbe(deps) {
  const d = deps || {};
  const execFileSync = d.execFileSync;
  if (typeof execFileSync !== 'function') throw new TypeError('createEncoderProbe: missing execFileSync');
  const now = typeof d.now === 'function' ? d.now : Date.now;
  const negRaw = Number(d.negTtlMs);
  const negTtlMs = (d.negTtlMs !== undefined && d.negTtlMs !== null
    && Number.isFinite(negRaw) && negRaw >= 0) ? negRaw : DEFAULT_NEG_TTL_MS;
  const x264Probe = new Map();

  function ffmpegEncoderAvailable(ff, enc) {
    const key = `${ff}|${enc}`;
    const hit = x264Probe.get(key);
    /* exp === 0: positive result, cached until reset(); exp > 0: negative result deadline. */
    if (hit && (hit.exp === 0 || now() < hit.exp)) return hit.has;
    let has = false;
    try {
      const out = execFileSync(ff, ['-hide_banner', '-encoders'], { windowsHide: true, timeout: 15000, encoding: 'utf8' });
      has = String(out).split(/\r?\n/).some((l) => l.trim().split(/\s+/)[1] === enc);
    } catch (_) { has = false; }
    if (has) x264Probe.set(key, { has: true, exp: 0 });
    else if (negTtlMs > 0) x264Probe.set(key, { has: false, exp: now() + negTtlMs });
    else x264Probe.delete(key);
    return has;
  }

  function reset() { x264Probe.clear(); }

  return { ffmpegEncoderAvailable, reset };
}

module.exports = { createEncoderProbe };
