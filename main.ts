// main.ts — the hand-in program for Ember Tide (Node 22, standard library
// only). It takes this directory's game/ and screenshots/ and hands them in
// to the output directory (MAKEFUN_OUTPUT_DIR, or /output inside the grader):
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// It clears only the *contents* of the output directory, never the directory
// itself, copies game/ and screenshots/ in a fixed order, and writes
// dossier.json with the vendored make.fun library's buildDossier. The run is
// deterministic: same inputs, byte-identical outputs, no timestamps anywhere.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (gate.json): only text_max_bytes shapes the bytes;
// the rest refuse an entry the scorer would refuse — more than 4 screenshots
// or one over 256 KiB, more than 993 files in game/ or 48 MiB of game files,
// or a path under game/ over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function clearContents(dir: string): void {
  // Safety rule: remove entries *inside* the output directory, never the
  // directory itself (so a mistaken MAKEFUN_OUTPUT_DIR cannot wipe a parent).
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).sort()) {
    rmSync(join(dir, name), { recursive: true, force: true });
  }
}

mkdirSync(out, { recursive: true });
clearContents(out);
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`dossier.json written to ${join(out, 'dossier.json')} (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
