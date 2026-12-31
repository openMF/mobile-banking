#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Deja listos los archivos generados de la marca activa (brands/.active, brands/.active.json y brands/.active.xcconfig, ignorados por git).
// Corre solo: después de npm install y antes de cada build, serve y despliegue. La primera vez activa Mifos.
import { syncActiveBrand } from './brand-lib.mjs';

try {
  syncActiveBrand();
} catch (e) {
  console.error(`✗ marca activa: ${e.message}`);
  // npm install must finish even when the active brand's folder is gone; the build will report it again.
  process.exit(process.argv.includes('--install') ? 0 : 1);
}
