#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Crea env/.env, env/.preprod.env y env/.prod.env desde las plantillas de una marca (brands/<id>/env/) si no existen.
// Nunca sobrescribe un archivo existente, salvo con --force (antes lo respalda en env/env.bak/<archivo>.<fecha>).
// Los env/*.env, env/.brand y env/env.bak/ están en .gitignore y no se commitean.
//
// Uso:
//   npm run env:init                               plantillas de la marca activa
//   npm run env:init -- --brand <id>               plantillas de otra marca de brands/
//   npm run env:init -- --force                    reemplaza los env/*.env actuales (respaldo en env/env.bak/)
import { existsSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ENV_DIR, ENV_TEMPLATES, ID_RE, activeBrandId, envBrandId, envDirOf, syncActiveBrand } from '../brand/brand-lib.mjs';

const args = process.argv.slice(2);
const brandIdx = args.indexOf('--brand');
const force = args.includes('--force');
const active = syncActiveBrand();
const brand = brandIdx >= 0 ? args[brandIdx + 1] : active;
if (!ID_RE.test(brand || '')) {
  console.error('Uso: npm run env:init -- [--brand <id>] [--force]');
  process.exit(2);
}
const srcDir = envDirOf(brand);
const rel = `brands/${brand}/env`;
if (!existsSync(srcDir)) {
  console.error(`✗ no existe ${rel}/ con las plantillas de la marca ${brand}`);
  process.exit(1);
}
const missing = ENV_TEMPLATES.filter((f) => !existsSync(join(srcDir, f)));
if (missing.length) {
  console.error(`✗ faltan plantillas en ${rel}/: ${missing.join(', ')}`);
  process.exit(1);
}

// Files of another brand that stay in place would mix two servers: all or nothing.
const targets = ENV_TEMPLATES.map((f) => [join(srcDir, f), join(ENV_DIR, f.replace(/\.example$/, ''))]);
const existing = targets.filter(([, dst]) => existsSync(dst));
const previous = envBrandId();
if (existing.length && !force && previous && previous !== brand) {
  console.error(`✗ los env/*.env actuales son de la marca "${previous}". Para cambiarlos por los de "${brand}": npm run env:init -- --brand ${brand} --force`);
  process.exit(1);
}

let created = 0;
for (const [src, dst] of targets) {
  const name = `env/${basename(dst)}`;
  if (existsSync(dst)) {
    if (!force) {
      console.log(`= ${name} ya existe (no se toca; usa --force para reemplazarlo)`);
      continue;
    }
    if (readFileSync(dst, 'utf8') === readFileSync(src, 'utf8')) {
      console.log(`= ${name} ya es igual a ${rel}/${basename(src)}`);
      continue;
    }
    mkdirSync(join(ENV_DIR, 'env.bak'), { recursive: true });
    // One backup per run (never overwrites an earlier one: it may hold the real gateway keys).
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = join('env.bak', `${basename(dst)}.${stamp}`);
    copyFileSync(dst, join(ENV_DIR, backup));
    console.log(`  respaldo de ${name} en env/${backup}`);
  }
  copyFileSync(src, dst);
  created++;
  console.log(`+ ${name} creado desde ${rel}/${basename(src)}: revisa sus valores (y los PENDIENTE)`);
}
// Without --force, files that were already there may belong to any brand: only a complete set gets the mark.
if (force || created === targets.length) writeFileSync(join(ENV_DIR, '.brand'), `${brand}\n`);
if (created === 0) console.log('Sin cambios.');

// The visual brand (brand:use) and the environment (env:init) should be the same institution.
if (activeBrandId() !== brand) {
  console.log(`\n⚠ La marca activa es "${activeBrandId()}" pero estos env/*.env son de "${brand}". Usa el mismo id: npm run brand:use -- ${brand}`);
}
