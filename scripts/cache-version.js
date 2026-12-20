// Stämplar sw.js CACHE_NAME med en hash av de filer service workern cachar.
// Utan hash-stämpel måste versionen bumpas för hand, och glöms den fastnar
// mobiler i gammal cache (cache-first). Kör med --check i CI för att fånga
// en sw.js som inte matchar källfilerna.

import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { posix, resolve } from 'path';
import { fileURLToPath } from 'url';

// sw.js själv ingår inte — dess innehåll ändras av den här stämplingen.
const HASHED_FILES = [
  'index.html',
  'js/app-main.js',
  'js/app-state.js',
  'js/app-actions.js',
  'js/app-render.js',
  'js/app-ui.js',
  'js/app-auto-scroll.js',
  'js/app-editor.js',
  'js/chords.js',
  'js/haften.js',
  'style.css',
  'manifest.json',
];

const SW_FILE = 'sw.js';
const CACHE_NAME_RE = /const CACHE_NAME = '([^']*)';/;
const ENTRY = 'js/app-main.js';

// GitHub Pages serverar modulerna obuntlade. En modul som saknas i HASHED_FILES
// bumpar inte CACHE_NAME när den ändras, och en som saknas i PRECACHE_URLS
// finns inte offline — båda lämnar mobilerna med trasig eller gammal kod.
export function moduleGaps(swSource = readFileSync(SW_FILE, 'utf8')) {
  const seen = new Set();
  const queue = [ENTRY];
  while (queue.length) {
    const f = queue.shift();
    if (seen.has(f)) continue;
    seen.add(f);
    const code = readFileSync(f, 'utf8');
    for (const m of code.matchAll(/(?:from|import)\s*'(\.\.?\/[\w./-]+\.js)'/g)) {
      queue.push(posix.join(posix.dirname(f), m[1]));
    }
  }
  const gaps = [];
  // modulepreload i index.html låter webbläsaren hämta modulerna parallellt i
  // stället för en importnivå i taget. En post som fattas ger tillbaka väntan,
  // en överbliven ger en 404.
  const preloads = [...readFileSync('index.html', 'utf8')
    .matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]);
  for (const f of seen) {
    if (!HASHED_FILES.includes(f)) gaps.push(`${f} importeras men saknas i HASHED_FILES i scripts/cache-version.js.`);
    if (!swSource.includes(`'./${f}'`)) gaps.push(`${f} importeras men saknas i PRECACHE_URLS i ${SW_FILE}.`);
    if (!preloads.includes(f)) gaps.push(`${f} importeras men saknas som modulepreload i index.html.`);
  }
  for (const f of preloads) {
    if (!seen.has(f)) gaps.push(`index.html har modulepreload för ${f}, som inte importeras från ${ENTRY}.`);
  }
  return gaps;
}

// Radslut normaliseras till LF — arbetsträdet har CRLF på Windows (core.autocrlf)
// men LF på CI-runnern, och hashen måste bli densamma i båda.
export function cacheNameFor(files = HASHED_FILES) {
  const hash = createHash('sha256');
  for (const f of files) {
    hash.update(f);
    hash.update(readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
  }
  return `latbok-${hash.digest('hex').slice(0, 8)}`;
}

function readSw() {
  const source = readFileSync(SW_FILE, 'utf8');
  const match = source.match(CACHE_NAME_RE);
  if (!match) throw new Error(`Hittade ingen CACHE_NAME-rad i ${SW_FILE}`);
  return { source, current: match[1] };
}

// Versionen i inställningsbladet stämplas från package.json före hashningen —
// index.html ingår i hashen, så en ny version ger också nytt CACHE_NAME.
const VERSION_FILE = 'index.html';
const VERSION_RE = /(<span id="appVersion">)([^<]*)(<\/span>)/;
const FIX_HINT = 'Kör "npm run cache" (eller "npm run dist") och committa ändringen.';

// --check samlar alla fel innan den avslutar, så CI visar allt som är inaktuellt
// på en gång i stället för bara det första.
function main(check) {
  const errors = moduleGaps();

  const version = `v${JSON.parse(readFileSync('package.json', 'utf8')).version}`;
  const html = readFileSync(VERSION_FILE, 'utf8');
  const htmlMatch = html.match(VERSION_RE);
  if (!htmlMatch) throw new Error(`Hittade ingen appVersion-span i ${VERSION_FILE}`);
  const shownVersion = htmlMatch[2];

  if (shownVersion === version) {
    if (check) console.log(`appVersion är aktuell (${version})`);
  } else if (check) {
    errors.push(`${VERSION_FILE} visar '${shownVersion}' men package.json har '${version}'.`);
  } else {
    writeFileSync(VERSION_FILE, html.replace(VERSION_RE, `$1${version}$3`));
    console.log(`appVersion ${shownVersion} → ${version}`);
  }

  const expected = cacheNameFor();
  const { source, current } = readSw();

  if (current === expected) {
    console.log(`CACHE_NAME är ${check ? '' : 'redan '}aktuell (${current})`);
  } else if (check) {
    errors.push(`${SW_FILE} har CACHE_NAME '${current}' men källfilerna ger '${expected}'.`);
  } else {
    writeFileSync(SW_FILE, source.replace(CACHE_NAME_RE, `const CACHE_NAME = '${expected}';`));
    console.log(`CACHE_NAME ${current} → ${expected}`);
  }

  if (errors.length) {
    console.error([...errors, FIX_HINT].join('\n'));
    process.exit(1);
  }
}

// Bara när skriptet körs direkt — en import av cacheNameFor() ska inte skriva filer.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.includes('--check'));
}
