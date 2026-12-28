#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Imprime un valor de la marca activa para los scripts de shell.
// Uso: node scripts/brand/brand-info.mjs id | native.iconBackground | native.appId | ...
import { loadBrand, syncActiveBrand } from './brand-lib.mjs';
const key = process.argv[2] || 'id';
const id = syncActiveBrand();
if (key === 'id') { console.log(id); process.exit(0); }
const v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), loadBrand(id));
if (v == null) { console.error(`brand.ts de ${id} no tiene ${key}`); process.exit(1); }
console.log(typeof v === 'object' ? JSON.stringify(v) : v);
