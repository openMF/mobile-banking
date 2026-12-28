/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpContext, HttpContextToken } from '@angular/common/http';

/**
 * Background requests the user didn't trigger (session refresh, logout, status checks, profile photo).
 * Their network failures are handled where they're made and must never open a global dialog.
 */
export const SILENT_NETWORK_ERRORS = new HttpContextToken<boolean>(() => false);

export const silentRequest = () => ({ context: new HttpContext().set(SILENT_NETWORK_ERRORS, true) });
