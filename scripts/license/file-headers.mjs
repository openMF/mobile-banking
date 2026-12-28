#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Todo archivo de código lleva el encabezado de la Mozilla Public License 2.0 (docs/architecture.md).
//   npm run headers:check   falla si a algún archivo le falta o si está cambiado (corre en npm run verify y en cada PR)
//   npm run headers:add     lo agrega a los que no lo tienen
// Revisa los archivos de git y los nuevos que git no ignora. Los de otros autores y los generados están en
// exceptions.json, por ruta exacta y con su motivo; la licencia de cada uno, en THIRD-PARTY-NOTICES.md.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const EXCEPTIONS = 'scripts/license/exceptions.json';

const TEXT = [
  'Copyright since 2026 Mifos Initiative',
  '',
  'This Source Code Form is subject to the terms of the Mozilla Public',
  'License, v. 2.0. If a copy of the MPL was not distributed with this',
  'file, You can obtain one at http://mozilla.org/MPL/2.0/.',
];
const HEADERS = {
  block: ['/**', ...TEXT.map((l) => ` * ${l}`.trimEnd()), ' */'],
  markup: ['<!--', ...TEXT.map((l) => `  ${l}`.trimEnd()), '-->'],
  hash: TEXT.map((l) => `# ${l}`.trimEnd()),
};

const BLOCK = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.scss', '.java', '.kt', '.kts', '.gradle', '.swift', '.m', '.h'];
const MARKUP = ['.html', '.xml'];
const HASH = ['.sh', '.py', '.rb', '.yml', '.yaml'];
const HASH_NAMES = ['Gemfile', 'Podfile', 'Fastfile', 'Appfile', 'Pluginfile', 'Matchfile'];

/** Comment style of the header for a file; null when it is not source code (images, JSON, Markdown, settings). */
export function styleOf(file) {
  const ext = extname(file).toLowerCase();
  if (BLOCK.includes(ext)) return 'block';
  if (MARKUP.includes(ext)) return 'markup';
  return HASH.includes(ext) || HASH_NAMES.includes(basename(file)) ? 'hash' : null;
}

/** Lines that have to stay first: the interpreter of a script, the XML declaration and the HTML doctype. */
const mustStayFirst = (line) => /^(#!|<\?xml\b|<!doctype\b)/i.test(line);

const linesOf = (text) => text.split(/\r?\n/);
const startOf = (lines) => (mustStayFirst(lines[0]) ? 1 : 0);

/**
 * A template that starts with text, like `{{amount}}<span>`, follows the header on its last line (`-->{{amount}}`): a
 * line break there would show on the screen as a space before the text.
 */
const isJoined = (text, style) => style === 'markup' && /^\s*[^<\s]/.test(text);

export function hasHeader(text, style) {
  const lines = linesOf(text);
  const start = startOf(lines);
  const size = HEADERS[style].length;
  const joined = style === 'markup' && lines[start + size - 1]?.startsWith('-->');
  if (!HEADERS[style].every((l, i) => lines[start + i] === l || (joined && i === size - 1))) return false;
  // Text on a line of its own after the header is the space that isJoined avoids.
  return !(lines[start + size - 1] === '-->' && isJoined(lines.slice(start + size).join('\n'), style));
}

/** The text without its header, for the checks that read what a file says (check-brand) and for brand:new. */
export function withoutHeader(text, file, { keepLines = false } = {}) {
  const style = styleOf(file);
  if (!style || !hasHeader(text, style)) return text;
  const lines = text.split('\n');
  const start = startOf(lines);
  const size = HEADERS[style].length;
  const last = lines[start + size - 1];
  if (style === 'markup' && last.trimEnd() !== '-->') { // joined to the text
    lines[start + size - 1] = last.slice('-->'.length);
    if (keepLines) lines.fill('', start, start + size - 1);
    else lines.splice(start, size - 1);
  } else if (keepLines) lines.fill('', start, start + size);
  else lines.splice(start, size + (lines[start + size]?.trim() === '' ? 1 : 0));
  return lines.join('\n');
}

export function withHeader(text, style) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = text.split(eol);
  const start = startOf(lines);
  const body = lines.slice(start).join(eol);
  if (isJoined(body, style)) return [...lines.slice(0, start), ...HEADERS[style]].join(eol) + body.trimStart();
  const gap = lines[start]?.trim() === '' ? [] : [''];
  return [...lines.slice(0, start), ...HEADERS[style], ...gap, ...lines.slice(start)].join(eol);
}

/** Someone else's notice, or ours with other words: never put a second one on top of it. */
const hasOtherNotice = (text) => /copyright|@license|licensed under|SPDX-License|Mozilla Public/i.test(linesOf(text).slice(0, 15).join('\n'));

function main() {
  const add = process.argv.includes('--add');
  const exceptions = JSON.parse(readFileSync(join(ROOT, EXCEPTIONS), 'utf8')).files;
  const tracked = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
  const files = [...new Set(tracked)].filter((f) => styleOf(f) && lstatSync(join(ROOT, f), { throwIfNoEntry: false })?.isFile());

  const problems = Object.keys(exceptions).filter((f) => !files.includes(f)).map((f) => `${f}: ya no existe; bórralo de ${EXCEPTIONS}`);
  let checked = 0;
  let added = 0;
  for (const file of files.filter((f) => !Object.hasOwn(exceptions, f))) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    if (!text.trim()) continue; // an empty file has nothing to license
    checked++;
    const style = styleOf(file);
    if (hasHeader(text, style)) continue;
    if (hasOtherNotice(text)) {
      problems.push(`${file}: ya trae otro aviso de licencia. Si es de otro autor, agrégalo a ${EXCEPTIONS} y a THIRD-PARTY-NOTICES.md; si es el nuestro, corrígelo`);
    } else if (add) {
      writeFileSync(join(ROOT, file), withHeader(text, style));
      added++;
    } else {
      problems.push(file);
    }
  }
  if (added) console.log(`✓ encabezado agregado a ${added} archivo(s)`);
  if (problems.length) {
    console.error(`✗ licencia: ${problems.length} archivo(s) sin el encabezado de la MPL 2.0 o con un problema. Si solo falta el encabezado: npm run headers:add\n  ${problems.slice(0, 60).join('\n  ')}`);
    process.exit(1);
  }
  console.log(`✓ licencia: ${checked} archivos con el encabezado de la MPL 2.0; ${Object.keys(exceptions).length} excepciones con motivo`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
