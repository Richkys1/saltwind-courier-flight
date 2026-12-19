// Saltwind Courier — hand-in program.
//
// The game itself is plain static files under game/ (open game/index.html in a
// desktop browser; no build step, no network). This program copies game/ and
// screenshots/ into the output directory and writes dossier.json there with
// the vendored make.fun library, which is the summary the judge reads.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// One hard-won detail: the output directory itself is never deleted. In the
// grader it is a mount whose parent is read-only, so removing and recreating
// it throws. Instead its contents are cleared, child by child, and the fresh
// entry is written into the directory that is already there. That also makes
// reruns clean: nothing from a previous entry can linger in the output.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, so a local run refuses exactly what the grader would:
// at most 4 screenshots of 256 KiB, a bounded game tree, bounded paths.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function clearDirectoryContents(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const child of readdirSync(dir)) {
    rmSync(join(dir, child), { recursive: true, force: true });
  }
}

function copyEntryInto(dir: string): void {
  cpSync(join(repoRoot, 'game'), join(dir, 'game'), { recursive: true });
  mkdirSync(join(dir, 'screenshots'), { recursive: true });
  if (existsSync(join(repoRoot, 'screenshots'))) {
    cpSync(join(repoRoot, 'screenshots'), join(dir, 'screenshots'), { recursive: true });
  }
}

clearDirectoryContents(outputDir);
copyEntryInto(outputDir);

try {
  // buildDossier is deterministic for a fixed tree, so two runs of this
  // program produce a byte-identical dossier.json.
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
  console.log(`Saltwind Courier handed in: game/, screenshots/ and dossier.json written to ${outputDir}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // The grader keeps a run's output from us, so this message is for local
  // runs: it names the first cap or rule the entry broke.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
