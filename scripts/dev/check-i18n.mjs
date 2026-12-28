#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Verifica que es.json y en.json sean JSON válido, tengan exactamente las mismas claves y ningún valor vacío.
import { readFileSync } from 'node:fs';

const files = { es: 'src/assets/i18n/es.json', en: 'src/assets/i18n/en.json' };
const data = {};
let ok = true;
for (const [lang, path] of Object.entries(files)) {
  try {
    data[lang] = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    console.error(`✗ ${path}: JSON inválido (${e.message})`);
    process.exit(1);
  }
}
const es = new Set(Object.keys(data.es));
const en = new Set(Object.keys(data.en));
const onlyEs = [...es].filter((k) => !en.has(k));
const onlyEn = [...en].filter((k) => !es.has(k));
if (onlyEs.length) { ok = false; console.error(`✗ claves solo en es.json (${onlyEs.length}):\n  ${onlyEs.join('\n  ')}`); }
if (onlyEn.length) { ok = false; console.error(`✗ claves solo en en.json (${onlyEn.length}):\n  ${onlyEn.join('\n  ')}`); }
for (const lang of ['es', 'en']) {
  const empty = Object.entries(data[lang]).filter(([, v]) => typeof v === 'string' && v.trim() === '').map(([k]) => k);
  if (empty.length) { ok = false; console.error(`✗ valores vacíos en ${lang}.json: ${empty.join(', ')}`); }
}
if (ok) console.log(`✓ i18n: ${es.size} claves en es.json y en.json`);
process.exit(ok ? 0 : 1);
