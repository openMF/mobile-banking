#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Activa la marca (institución) con la que se construye la app.
// Uso: npm run brand:use -- <id>            (p. ej. npm run brand:use -- mifos)
//
// Cambia de golpe todo lo que depende de la marca: colores, fuente, imágenes, nombres, textos legales, y el
// identificador y el nombre de la app en Android y iOS. No modifica ningún archivo versionado: enlaza brands/.active →
// brands/<id> y escribe brands/.active.json (los dos ignorados por git).
// Las marcas de otras instituciones viven en su propio repositorio, clonado en brands/<id>/ (docs/branding.md).
import { activateBrand, activeBrandId, brandWarnings, envBrandId, listBrands, validateBrand } from './brand-lib.mjs';

const id = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!id) {
  console.error(`Uso: npm run brand:use -- <id>\nMarcas disponibles: ${listBrands().join(', ')}\nActiva: ${activeBrandId() || 'ninguna'}`);
  process.exit(2);
}
const errors = validateBrand(id);
if (errors.length) {
  console.error(`✗ brands/${id} no está completa:\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
const from = activeBrandId();
const brand = activateBrand(id);

console.log(`✓ Marca activa: ${id} (${brand.name})${from && from !== id ? `  [antes: ${from}]` : ''}`);
console.log(`  App: ${brand.native.appName} · ${brand.native.appId}. Cada marca se instala como una app distinta.`);
for (const w of brandWarnings(id)) console.log(`⚠ ${w}`);

// Colours of one institution with the server of another: the most likely mistake when switching.
const envBrand = envBrandId();
if (envBrand !== id) {
  console.log(`\n⚠ Los env/*.env ${envBrand ? `son de la marca "${envBrand}"` : 'no dicen de qué marca son'}: la app usaría ese servidor con la marca ${id}.`);
  console.log(`  Cámbialos con: npm run env:init -- --force   (respalda los actuales en env/env.bak/)`);
}
console.log('\nSiguiente: npm run verify. android:deploy regenera íconos y splash si la marca cambió.');
