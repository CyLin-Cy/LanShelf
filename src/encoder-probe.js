'use strict';

/* Q-09 A3 (T-20261218-08): ffmpeg encoder probe with an instance-owned cache.
   execFileSync is injected so tests can exercise the real probe without spawning ffmpeg. */

function createEncoderProbe(deps) {
  const d = deps || {};
  const execFileSync = d.execFileSync;
  if (typeof execFileSync !== 'function') throw new TypeError('createEncoderProbe: missing execFileSync');
  const x264Probe = new Map();

  function ffmpegEncoderAvailable(ff, enc) {
    const key = `${ff}|${enc}`;
    if (x264Probe.has(key)) return x264Probe.get(key);
    let has = false;
    try {
      const out = execFileSync(ff, ['-hide_banner', '-encoders'], { windowsHide: true, timeout: 15000, encoding: 'utf8' });
      has = String(out).split(/\r?\n/).some((l) => l.trim().split(/\s+/)[1] === enc);
    } catch (_) { has = false; }
    x264Probe.set(key, has);
    return has;
  }

  function reset() { x264Probe.clear(); }

  return { ffmpegEncoderAvailable, reset };
}

module.exports = { createEncoderProbe };
