// Skybound Flight — the entry program for make.fun's "Make the best flight
// game" bounty. It runs on Node 22 with the standard library only, no build
// step and no install: it gathers the two things an entry is — the playable
// game in game/ and its screenshots in screenshots/ — copies them into the
// output directory, and writes the dossier.json the judge reads, using the
// vendored make.fun library.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// With no MAKEFUN_OUTPUT_DIR set, the output directory is /output, the
// grader's own path. Serve the game locally while developing with
// `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** The directory this file lives in: game/ and screenshots/ sit beside it. */
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
/** Where the entry goes: the grader's /output, or the caller's override. */
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Copy a directory from the repo into the output, creating it first. */
function copyInto(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
copyInto('game');
copyInto('screenshots');

// The gate's own caps, so this program fails exactly where the scorer
// would: the dossier text cap shapes the bytes, while the other caps only
// refuse (more than 4 screenshots or one over 256 KiB; more than 993
// entries or 48 MiB in game/, or a game path over 1000 bytes — game/ shares
// /output's own 1000-entry cap with screenshots/ and dossier.json).
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
