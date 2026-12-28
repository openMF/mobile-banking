#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Guardián de la barra inferior: falla si una pantalla que debe tenerla la pierde.
// Uso: npm run check:bottom-bar   (también corre dentro de npm run verify)
//
// Si quitarla de una pantalla es intencional, explícalo en el pull request y actualiza esta lista.
import { readFileSync, existsSync } from 'node:fs';

/** Pantalla → archivo y pestaña activa que debe declarar su <app-bottom-bar>. */
const REQUIRED = [
  { screen: 'Inicio (Dashboard)', file: 'src/app/pages/dashboard/dashboard.page.html', active: 'home' },
  { screen: 'Movimientos de ahorro', file: 'src/app/pages/dashboard/components/movements/movements.page.html', active: 'home' },
  { screen: 'Detalle del préstamo', file: 'src/app/pages/dashboard/components/loan-detail/loan-detail.page.html', active: 'home' },
  { screen: 'Búsqueda', file: 'src/app/pages/dashboard/components/search/search.page.html', active: 'search' },
  { screen: 'Transferir', file: 'src/app/pages/transfers/transfers.page.html', active: 'transfers' },
  { screen: 'Sucursales (/branches)', file: 'src/app/pages/help/components/offices/offices.page.html', active: 'branches' },
  { screen: 'Ayuda', file: 'src/app/pages/help/help.page.html', active: 'help' },
  { screen: 'Actividad (/notifications)', file: 'src/app/pages/notifications/notifications.page.html', active: 'notifications' },
];

const problems = [];
for (const { screen, file, active } of REQUIRED) {
  if (!existsSync(file)) {
    problems.push(`${screen}: no existe ${file}`);
    continue;
  }
  // Ignore commented-out markup: a bar inside <!-- … --> is not on screen.
  const html = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const tag = html.match(/<app-bottom-bar\b[^>]*>/);
  if (!tag) {
    problems.push(`${screen}: ${file} ya no tiene <app-bottom-bar>`);
  } else if (!new RegExp(`\\bactive="${active}"`).test(tag[0])) {
    problems.push(`${screen}: <app-bottom-bar> debe llevar active="${active}" (${file})`);
  }
}

// The bar component must keep its keyboard guard: never hidden unless a text field has the focus.
const bar = 'src/app/components/bottom-bar/bottom-bar.component.ts';
if (existsSync(bar) && !/isEditableElement\(/.test(readFileSync(bar, 'utf8'))) {
  problems.push(`${bar}: la barra solo puede ocultarse con el teclado si hay un campo de texto con foco (isEditableElement)`);
}

if (problems.length) {
  console.error('✗ barra inferior:');
  for (const p of problems) {
    console.error(`  - ${p}`);
  }
  console.error('  Si quitarla es intencional, explícalo en el pull request y actualiza la lista de este script.');
  process.exit(1);
}
console.log(`✓ barra inferior: presente en ${REQUIRED.length} pantallas (${REQUIRED.map(r => r.screen).join(', ')})`);
