// Gravity Yard — the hand-in program (Node 22, standard library only).
// The game itself is the static site in game/ (open game/index.html in a
// desktop browser and play; it makes no network requests). This program
// copies game/ and screenshots/ into the output directory and writes
// dossier.json there with the vendored make.fun library, after a quick
// scan of the caps the scorer enforces, so a bad hand-in fails loudly
// here instead of quietly at grading time.
//
// Run locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally with:
//   node serve.ts        then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// My own pre-scan: walk game/ counting entries and bytes, and weigh the
// screenshots. Returns one human line per problem found.
function prescan(): string[] {
  const problems: string[] = [];
  let files = 0, bytes = 0;
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (Buffer.byteLength(p) > caps.game_path_max_bytes) problems.push(`path over 1000 bytes: ${p}`);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) { files++; bytes += statSync(p).size; }
      else problems.push(`not a plain file or directory: ${p}`);
    }
  };
  walk(join(here, 'game'));
  if (files > caps.game_max_files) problems.push(`game/ has ${files} files, over the ${caps.game_max_files} cap`);
  if (bytes > caps.game_max_bytes) problems.push(`game/ is ${bytes} bytes, over the ${caps.game_max_bytes} cap`);
  const shotsDir = join(here, 'screenshots');
  if (existsSync(shotsDir)) {
    const shots = readdirSync(shotsDir).filter((n) => /\.(png|jpe?g)$/i.test(n));
    if (shots.length > caps.screenshots.max) problems.push(`${shots.length} screenshots, over the ${caps.screenshots.max} cap`);
    for (const s of shots) {
      const size = statSync(join(shotsDir, s)).size;
      if (size > caps.screenshots.max_bytes) problems.push(`screenshot ${s} is ${size} bytes, over the ${caps.screenshots.max_bytes} cap`);
    }
  }
  return problems;
}

const problems = prescan();
if (problems.length) {
  for (const p of problems) console.error(`gravity-yard: ${p}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('gravity-yard: game/, screenshots/ and dossier.json are in', out);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`gravity-yard: dossier refused: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
