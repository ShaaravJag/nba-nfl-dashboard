// Marks the app files as a new version: `npm run stamp`, before pushing a change
// to anything in public/. It writes each file's fingerprint into sw.js, which is
// how a phone knows there's something new and that the files belong together.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const PUBLIC = new URL('../public/', import.meta.url);
const SW = new URL('sw.js', PUBLIC);
const fingerprint = (body) => createHash('sha256').update(body).digest('hex');

/**
 * Everything the app needs to start, as { '/': bytes, '/app.js': bytes, ... },
 * found by following links and imports from the page. A stray file in public/
 * isn't included: if it never got pushed, no phone could finish downloading.
 */
export async function appFiles(read = (path) => readFile(new URL(path === '/' ? 'index.html' : path.slice(1), PUBLIC))) {
  const files = {};
  const queue = ['/'];
  for (const path of queue) {
    if (path in files) continue;
    files[path] = await read(path);
    const text = String(files[path]);
    const found = path === '/' ? text.matchAll(/(?:href|src)="(\/[^"]+)"/g)
      : path.endsWith('.js') ? text.matchAll(/(?:from|import)\s*\(?'\.(\/[^']+)'/g) : [];
    // Icons aren't needed to start, and phones keep their own copy of the app's.
    for (const [, next] of found) if (!next.startsWith('/icons/')) queue.push(next);
  }
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** sw.js with its version and list of files brought up to date. */
export function stamp(source, files) {
  const list = Object.entries(files).map(([path, body]) => `  '${path}': '${fingerprint(body)}',\n`).join('');
  const version = `bt-${fingerprint(list).slice(0, 12)}`;
  const next = source.replace(/const VERSION = [\s\S]*?\n};\n/, () => `const VERSION = '${version}';\nconst FILES = {\n${list}};\n`);
  if (!next.includes(version)) throw new Error('sw.js has no VERSION and FILES to fill in');
  return next;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const before = await readFile(SW, 'utf8');
  const after = stamp(before, await appFiles());
  if (after !== before) await writeFile(SW, after);
  console.log(after === before ? 'Already up to date' : `Stamped as ${after.match(/VERSION = '(.+)'/)[1]}`);
}
