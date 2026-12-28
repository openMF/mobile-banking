#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Verifica la arquitectura de marca (corre dentro de npm run verify):
//  1. Cada carpeta brands/<id>/ está completa, con sus plantillas de entorno, y su _brand.scss compila.
//  2. src/ no trae colores de marca escritos a mano: SCSS, plantillas y TS usan tokens (brand.$x, var(--brand-x)).
//     Se permiten grises puros (r = g = b), blanco y negro.
//  3. src/ no nombra a ninguna institución de brands/ fuera de allowlist.json: los nombres salen de BRAND o de
//     {{institution}} / {{institutionShort}} en las traducciones.
//  4. Ningún archivo versionado nombra a una institución cuya marca vive en su propio repositorio (nombres, id de
//     Android, dominios). Solo puede revisarlo donde esa marca está clonada, que es donde el error puede ocurrir.
//  5. src/assets/ no trae copias de imágenes de una marca (logos, tarjetas, fondos): se sirven desde /assets/brand/.
//  6. Los encabezados usan la textura y los brillos de la marca, y los componentes de Ionic su paleta.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { URL } from 'node:url';
import {
  BRANDS_DIR, ENV_TEMPLATES, ROOT, brandWarnings, envDirOf, isTrackedBrand, listBrands, loadBrand, syncActiveBrand, validateBrand, validateBrandEnv
} from './brand-lib.mjs';
import { withoutHeader } from '../license/file-headers.mjs';

let ok = true;
const fail = (msg) => { ok = false; console.error(`✗ ${msg}`); };

// 1. Brands
const active = syncActiveBrand();
const brands = listBrands();
if (!brands.includes(active)) fail(`la marca activa "${active}" no existe en brands/`);
for (const id of brands) {
  const errors = [...validateBrand(id), ...validateBrandEnv(id)];
  if (errors.length) fail(`brands/${id}${id === active ? ' (ACTIVA)' : ''}:\n    - ${errors.join('\n    - ')}`);
}

// 2 and 3. Sources
const allow = JSON.parse(readFileSync(join(ROOT, 'scripts/brand/allowlist.json'), 'utf8')).names || {};
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== 'environments') walk(p); continue; }
    if (/\.(scss|html|ts)$/.test(f) && !f.endsWith('.spec.ts')) files.push(p);
  }
})(join(ROOT, 'src'));

const neutral = (r, g, b) => r === g && g === b;
const hexToRgb = (h) => {
  const x = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
};
const names = new Set();
for (const id of brands) {
  try {
    const b = loadBrand(id);
    for (const n of [b.name, b.shortName, b.legalName]) if (n && n.length >= 4) names.add(n);
  } catch { /* reported above */ }
}

const colorHits = [];
const nameHits = [];
for (const file of files) {
  const rel = relative(ROOT, file);
  if (rel.startsWith('src/theme/')) continue; // the token contract itself
  // The licence header names Mifos in every file: it is not the brand. Its lines stay, empty, so line numbers are right.
  const lines = withoutHeader(readFileSync(file, 'utf8'), file, { keepLines: true }).split('\n');
  lines.forEach((line, i) => {
    const code = rel.endsWith('.scss') ? line.replace(/\/\/.*$/, '') : line;
    for (const m of code.matchAll(/(?<![\w&{-])#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/g)) {
      if (rel.endsWith('.html') && /\bid=|href=|#\w+\s*=/.test(code.slice(Math.max(0, m.index - 6), m.index + 1))) continue;
      const [r, g, b] = hexToRgb(m[1]);
      if (!neutral(r, g, b)) colorHits.push(`${rel}:${i + 1}  ${m[0]}`);
    }
    for (const m of code.matchAll(/\brgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
      if (!neutral(+m[1], +m[2], +m[3])) colorHits.push(`${rel}:${i + 1}  ${m[0]})`);
    }
    if (!allow[rel]) {
      for (const n of names) if (code.includes(n)) nameHits.push(`${rel}:${i + 1}  "${n}"`);
    }
  });
}
// 4. Institutions with their own private repository: not one tracked file may name them.
const external = brands.filter((id) => !isTrackedBrand(id));
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const privateHits = new Set();
for (const id of external) {
  const words = new Set([`brands/${id}`]);
  try {
    const b = loadBrand(id);
    for (const w of [b.name, b.shortName, b.legalName, b.native.appId, b.native.appName, hostOf(b.officialSiteUrl)]) words.add(w);
    for (const f of ENV_TEMPLATES) {
      const p = join(envDirOf(id), f);
      if (!existsSync(p)) continue;
      for (const m of readFileSync(p, 'utf8').matchAll(/https?:\/\/[^\s"']+/g)) words.add(hostOf(m[0]));
    }
  } catch { /* reported above */ }
  // What the brand shares with the ones of this repository (a gateway, for example) is not private.
  const shared = brands.filter((x) => !external.includes(x)).flatMap((x) => ['brand.ts', ...ENV_TEMPLATES.map((f) => `env/${f}`)]
    .map((f) => join(BRANDS_DIR, x, f)).filter(existsSync).map((p) => readFileSync(p, 'utf8').toLowerCase())).join('\n');
  const patterns = [...words].filter((w) => w && w.length >= 5 && !shared.includes(w.toLowerCase()));
  if (!patterns.length) continue;
  // File and folder names too (Java packages use "/" where the id has ".").
  for (const f of execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')) {
    if (existsSync(join(ROOT, f)) && patterns.some((w) => f.toLowerCase().replace(/\//g, '.').includes(w.toLowerCase().replace(/\//g, '.')))) privateHits.add(`${f}  (nombre del archivo)`);
  }
  try {
    const out = execFileSync('git', ['grep', '--untracked', '-nIiF', ...patterns.flatMap((w) => ['-e', w]), '--', '.', ':!package-lock.json'],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    for (const l of out.split('\n').filter(Boolean)) privateHits.add(l.length > 160 ? `${l.slice(0, 160)}…` : l);
  } catch (e) {
    if (e.status !== 1) fail(`no se pudo revisar si se nombra a ${id}: ${e.message}`); // 1: no matches
  }
}
if (privateHits.size) {
  fail(`archivos de este repositorio que nombran a una institución con repositorio propio (${privateHits.size}). Usa "la institución" y example.org:\n    ${[...privateHits].slice(0, 60).join('\n    ')}`);
}

// 5. Brand images copied back into src/assets (same bytes as a file in brands/*/assets).
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const listFiles = (dir) => {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...listFiles(p)); else out.push(p);
  }
  return out;
};
const brandImages = new Map();
for (const id of brands) {
  for (const p of listFiles(join(ROOT, 'brands', id, 'assets'))) brandImages.set(hash(p), relative(ROOT, p));
}
const copies = listFiles(join(ROOT, 'src/assets'))
  .filter((p) => /\.(png|jpe?g|svg|webp|gif)$/i.test(p))
  .map((p) => [relative(ROOT, p), brandImages.get(hash(p))])
  .filter(([, b]) => b);
if (copies.length) {
  fail(`imágenes de marca copiadas en src/assets (${copies.length}). Usa la de la marca vía BRAND (brand.logos / brand.cards):\n    ${copies.map(([s, b]) => `${s} = ${b}`).join('\n    ')}`);
}

// 6. Headers: texture and lights of the brand, and Ionic components with the brand palette.
const effectHits = [];
for (const file of files) {
  const rel = relative(ROOT, file);
  const text = readFileSync(file, 'utf8');
  if (rel.endsWith('.scss') && !rel.startsWith('src/app/components/header/')) {
    if (text.includes('hero-pattern.svg')) effectHits.push(`${rel}: usa @include brand.texture(...) en lugar de hero-pattern.svg`);
    for (const m of text.matchAll(/\.glow--\w+\s*\{[^}]*\}/g)) {
      if (!m[0].includes('brand.$hero-glow') && m[0].includes('gradient')) effectHits.push(`${rel}: los brillos usan brand.$hero-glow y brand.$hero-glow-alt`);
    }
  }
  if (rel.endsWith('.html') && text.includes('glow--gold') && !/class="\w+__pattern"/.test(text)) {
    effectHits.push(`${rel}: el encabezado tiene brillos pero le falta la textura (<span class="hero__pattern">)`);
  }
}
if (!/:root:root\s*\{[^}]*--ion-color-/.test(readFileSync(join(ROOT, 'src/theme/variables.scss'), 'utf8').replace(/#\{[^}]*\}/g, 'x').replace(/@each[^{]*\{/g, ''))) {
  effectHits.push('src/theme/variables.scss: la paleta de Ionic va en ":root:root"; si no, core.css la reemplaza por su azul');
}
if (effectHits.length) fail(`efectos de marca (${effectHits.length}):\n    ${effectHits.join('\n    ')}`);

if (colorHits.length) {
  fail(`colores escritos a mano en src/ (${colorHits.length}). Usa un token: brand.$x en SCSS, var(--brand-x) en plantillas/TS.\n    ${colorHits.slice(0, 40).join('\n    ')}`);
}
if (nameHits.length) {
  fail(`nombres de institución escritos a mano en src/ (${nameHits.length}). Usa brand.name / brand.shortName o {{institution}} en es/en.json.\n    ${nameHits.slice(0, 40).join('\n    ')}`);
}

for (const w of brandWarnings(active)) console.log(`⚠ ${w}`);
if (ok) {
  console.log(`✓ marca: activa "${active}"; ${brands.length} marca(s) completas (${brands.join(', ')}), cada una con sus plantillas de env; src/ sin colores, nombres ni imágenes de institución`
    + `${external.length ? `; ningún archivo nombra a: ${external.join(', ')}` : ''}`);
}
process.exit(ok ? 0 : 1);
