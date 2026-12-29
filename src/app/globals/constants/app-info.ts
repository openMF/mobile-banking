/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BRAND } from '@core/brand/brand';

/**
 * App identity shown to users (side menu, "Nosotros").
 * Keep APP_VERSION in sync with versionName in android/app/build.gradle on every release.
 * scripts/dev/app-version.mjs checks it (docs/releasing.md).
 */
export const APP_NAME = BRAND.native.appName;
export const APP_VERSION = '1.0.0';
