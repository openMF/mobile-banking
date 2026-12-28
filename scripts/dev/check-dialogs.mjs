#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Evita que vuelvan las ventanas y avisos con el diseño antiguo (docs/architecture.md).
//  1. Toda alerta de Ionic lleva cssClass 'fb-alert' (mejor aún: usa HelpersService).
//  2. Sin alert()/confirm()/prompt() del navegador ni HTML inyectado en una ventana.
//  3. Todo ion-select dice su `interface` (sin ella Ionic abre una alerta de opciones).
//  4. Ninguna pantalla nueva usa el encabezado o pie antiguos. Las pendientes están en baseline/legacy-ui.txt:
//     al modernizar una, borra su línea (la lista solo puede bajar).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const BASELINE = 'scripts/dev/baseline/legacy-ui.txt';
const walk = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name).split('\\').join('/')]);
const files = walk('src/app');
const problems = [];
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const report = (file, text, index, message) => problems.push(`${file}:${lineOf(text, index)} ${message}`);

for (const file of files.filter(f => f.endsWith('.ts') && !f.endsWith('.spec.ts'))) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/alert(?:Controller|Ctrl)\s*\.create\(/g)) {
    // `cssClass` va entre las primeras opciones de la llamada.
    if (!/cssClass:[^\n]*fb-alert/.test(text.slice(m.index, m.index + 300))) {
      report(file, text, m.index, "alerta sin cssClass 'fb-alert' (al inicio de las opciones)");
    }
  }
  for (const m of text.matchAll(/(?:\bwindow\.(?:alert|confirm|prompt)|^\s*alert|[=(!]\s*(?:alert|confirm|prompt))\(/gm)) {
    report(file, text, m.index, 'ventana del navegador: usa HelpersService');
  }
  for (const m of text.matchAll(/insertAdjacentHTML/g)) {
    report(file, text, m.index, 'HTML inyectado: usa HelpersService.askInAlert o un componente');
  }
}

const legacy = [];
for (const file of files.filter(f => f.endsWith('.html'))) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/<ion-select[\s>][^>]*>/g)) {
    if (!/\binterface\]?=/.test(m[0])) { report(file, text, m.index, 'ion-select sin `interface`'); }
  }
  if (/<app-(?:header|footer|wrapper|rounding-button)\b|<ion-toolbar color="primary"/.test(text)) { legacy.push(file); }
}
const pending = readFileSync(BASELINE, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
for (const f of legacy.filter(f => !pending.includes(f))) { problems.push(`${f} usa el encabezado o pie antiguos`); }
for (const f of pending.filter(f => !legacy.includes(f))) { problems.push(`${f} ya no es antigua: borra su línea de ${BASELINE}`); }

if (problems.length) {
  console.error(`✗ ventanas y avisos (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ ventanas y avisos con el diseño actual; pantallas antiguas pendientes: ${pending.length}`);
