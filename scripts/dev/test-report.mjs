#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Compara la salida de `npm run test:ci` con la línea base de pruebas que fallan.
// Uso: node scripts/dev/test-report.mjs <log> [--update]
//   --update  reescribe baseline/test-failures.txt con los fallos actuales (solo si la tarea lo justifica).
import { readFileSync, writeFileSync } from 'node:fs';

const [, , logPath, flag] = process.argv;
const BASELINE = 'scripts/dev/baseline/test-failures.txt';
const raw = readFileSync(logPath, 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '\n');

const executed = [...raw.matchAll(/Executed (\d+) of (\d+)(?: \((\d+) FAILED\))?(?: \((?:skipped (\d+)\))?)?.*?\((?:[\d.]+ secs) \/ [\d.]+ secs\)/g)].pop();
if (!executed) {
  console.error('✗ test: no se encontró el resumen de Karma («Executed N of M»). ¿Compiló la suite?');
  process.exit(1);
}
const total = Number(executed[2]);
const failedCount = Number(executed[3] || 0);

// Líneas «<Navegador> (<SO>) <Suite> <prueba> FAILED»: se quita el prefijo del navegador.
const failures = [...new Set(raw.split('\n'))]
  .map((l) => l.trim())
  .filter((l) => / FAILED$/.test(l) && /\) /.test(l))
  .map((l) => l.replace(/^.*?\(.*?\)\s+/, '').replace(/ FAILED$/, '').trim())
  .filter(Boolean);
const current = [...new Set(failures)].sort();

if (flag === '--update') {
  writeFileSync(BASELINE, current.join('\n') + '\n');
  console.log(`✓ línea base de pruebas actualizada: ${current.length} pruebas que fallan (de ${total})`);
  process.exit(0);
}

const baseline = new Set(readFileSync(BASELINE, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean));
const newFailures = current.filter((t) => !baseline.has(t));
const fixed = [...baseline].filter((t) => !current.includes(t));

console.log(`test: ${total} ejecutadas · ${failedCount} fallan · base ${baseline.size} fallos conocidos`);
if (fixed.length) {
  console.log(`  ↑ ya pasan (${fixed.length}); si es intencional, actualiza la base con --update:`);
  fixed.forEach((t) => console.log(`    + ${t}`));
}
if (newFailures.length) {
  console.error(`✗ fallos NUEVOS respecto a la base (${newFailures.length}):`);
  newFailures.forEach((t) => console.error(`    - ${t}`));
  process.exit(1);
}
console.log('✓ test: sin fallos nuevos');
