/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';

/**
 * What the person typed in a registration step 2 (Personas: CURP and birth date; Empresas: representative and
 * mobile number), so going back to step 1, to the terms or to the identity check never empties the form.
 * In memory only (never stored on disk); cleared when a new registration starts and after the activation.
 */
@Injectable({ providedIn: 'root' })
export class RegistrationDraftService {
  private readonly drafts = new Map<string, Record<string, unknown>>();

  get(key: string): Record<string, unknown> | null {
    return this.drafts.get(key) ?? null;
  }

  save(key: string, value: Record<string, unknown>): void {
    this.drafts.set(key, { ...value });
  }

  reset(): void {
    this.drafts.clear();
  }
}
