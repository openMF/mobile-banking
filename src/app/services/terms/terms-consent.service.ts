/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';

export type TermsDecision = 'accepted' | 'declined';

/**
 * Terms and Conditions consent during registration (kept in memory for the app session).
 *
 * The «Acepto los Términos y Condiciones» checkbox of registration step 2 is enabled only after the user has
 * scrolled the whole document (`markRead`), and «Aceptar» on the terms page only works after that too. The terms
 * page leaves its decision here and step 2 picks it up when it is shown again (`takeDecision`), so the result does
 * not depend on query parameters of a reused page.
 */
@Injectable({ providedIn: 'root' })
export class TermsConsentService {
  private read = false;

  private decision: TermsDecision | null = null;

  /** True once the user has reached the end of the document in this session. */
  get isRead(): boolean {
    return this.read;
  }

  markRead(): void {
    this.read = true;
  }

  /** Records the acceptance; refused (returns false) while the document has not been read to the end. */
  accept(): boolean {
    if (!this.read) {
      return false;
    }
    this.decision = 'accepted';
    return true;
  }

  decline(): void {
    this.decision = 'declined';
  }

  /** Returns the pending decision once and clears it. */
  takeDecision(): TermsDecision | null {
    const d = this.decision;
    this.decision = null;
    return d;
  }

  reset(): void {
    this.read = false;
    this.decision = null;
  }
}
