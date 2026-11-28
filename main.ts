// Token Radar's entrypoint (Node 22, standard library only).
//
// Reads the sealed snapshot, scores every pre-token protocol with the radar-2 model in
// lib/model.ts, writes the ranked board to board.json, writes the dashboard's data beside
// the page, copies this repository's dashboard/ and screenshots/ into the output, and
// writes dossier.json with the vendored make.fun library.
//
// The dashboard is a static page with no network: dashboard/index.html, dashboard/app.css
// and dashboard/app.js read the data.js this program writes from the same board, so the
// page and the board can never disagree about a row.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

// The scorer's own caps: the text cap shapes the bytes, the rest refuse.
const DASHBOARD_TEXT_CAP = 65_536;
const SHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const FILE_NAME_OK = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// The value of `--name <value>` or `--name=<value>` in the arguments, else the fallback.
function flagValue(name: string, fallback: string): string {
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg === '--' + name && i + 1 < process.argv.length) return process.argv[i + 1]!;
    if (arg.startsWith('--' + name + '=')) return arg.slice(name.length + 3);
  }
  return fallback;
}

const inputArg = flagValue('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : path.join(inputArg, 'snapshot.json');
if (!fs.existsSync(inputFile)) {
  process.stderr.write('token radar: no snapshot at ' + inputFile + ': pass --input <snapshot.json|directory> or mount the sealed /input\n');
  process.exit(2);
}
const out = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(fs.readFileSync(inputFile, 'utf8'));
const built = buildRadar(snapshot);
const board = built.board;
const radar = built.radar;
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write('token radar: the model wrote a board the gate refuses: ' + issue + '\n');
  process.exit(1);
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'board.json'), JSON.stringify({ rows: board }) + '\n');
fs.writeFileSync(path.join(out, 'data.js'), dataScript(radar));

// Copy one directory's regular files into `to`, skipping names that start with a dot.
function copyDir(from: string, to: string): string[] {
  if (!fs.existsSync(from)) return [];
  fs.mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of fs.readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const source = path.join(from, name);
    if (!fs.statSync(source).isFile()) continue;
    fs.copyFileSync(source, path.join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashboardFiles = copyDir(path.join(here, 'dashboard'), path.join(out, 'dashboard'));
const shots = copyDir(path.join(here, 'screenshots'), path.join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write('token radar: screenshots/ holds ' + shots.length + ' image' + (shots.length === 1 ? '' : 's') + ': hand in 3, the board, a detail view and a filtered view\n');
  process.exit(1);
}
for (const name of shots) {
  if (!FILE_NAME_OK.test(name)) {
    process.stderr.write('token radar: screenshots/' + name + ': a name is letters, digits and . _ -, 1 to 128 characters\n');
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
fs.writeFileSync(path.join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: DASHBOARD_TEXT_CAP, screenshots: SHOT_LIMITS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  'token radar: ' + snapshot.protocols.length + ' protocols, ' + snapshot.watchlist.length + ' on the watchlist, ' + board.length + ' rows scored (' + radar.early_size + ' early, ' + radar.live_size + ' live set aside)\n' +
    'token radar: wrote ' + path.join(out, 'board.json') + ', ' + path.join(out, 'data.js') + ', ' + path.join(out, 'dashboard') + ' (' + dashboardFiles.length + ' files), ' + path.join(out, 'screenshots') + ' (' + shots.length + ' images) and ' + path.join(out, 'dossier.json') + '\n',
);
