/* T-20261218-12 (Q-09 step 6): local repeatable release gate. Node >= 22 required (verified locally on 26.15.0 per .node-version).
   Runs the fast static tier, the documentation tier and the package smoke.
   Pass --full to also run the isolated full regression (17+ minutes), which is
   NOT run by default and NOT claimed to have passed just because this script ran.

   Usage:
     node tools/dev/gate.mjs            # quick static + doc + package smoke
     node tools/dev/gate.mjs --full     # adds node test/runall.mjs --iso
     node tools/dev/gate.mjs --only=quick

   No account credentials are stored here. The package smoke uses a temporary
   random admin generated at runtime inside its own fixtures. */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const FULL = argv.includes('--full');
const onlyArg = argv.find((a) => a.startsWith('--only='));
console.log('[gate] node ' + process.versions.node);
const nodeMajor = Number(String(process.versions.node || '').split('.')[0]);
if (!Number.isFinite(nodeMajor) || nodeMajor < 22) {
  console.error('[gate] Node.js >= 22 required, current ' + process.versions.node);
  process.exit(1);
}

const steps = [
  { name: 'quick-static', cmds: [[process.execPath, ['test/runall.mjs', '--tier=quick']]] },
  { name: 'doc', cmds: [[process.execPath, ['test/runall.mjs', '--only=doc']]] },
  { name: 'package-smoke', cmds: [[process.execPath, ['test/packagesmoke.mjs']]] },
];
if (FULL) steps.push({ name: 'iso-full', cmds: [[process.execPath, ['test/runall.mjs', '--iso', '--tier=full']]] });

let failed = 0;
for (const s of steps) {
  if (onlyArg) {
    const want = onlyArg.slice('--only='.length).split(',').map((x) => x.trim()).filter(Boolean);
    if (!want.includes(s.name)) continue;
  }
  const t0 = Date.now();
  let stepFailed = false;
  for (const [cmd, args] of s.cmds) {
    const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) { failed++; stepFailed = true; }
  }
  console.log(`[gate] ${s.name} ${stepFailed ? 'FAILED' : 'ok'} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
console.log(`[gate] done failed=${failed}`);
process.exit(failed ? 1 : 0);
