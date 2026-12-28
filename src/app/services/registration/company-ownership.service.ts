/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { MAX_SHAREHOLDERS, type OwnershipPayload, type Shareholder } from './company-ownership';

/** Person being added or edited, as typed. */
export interface ShareholderDraft {
  /** Position in the list; -1 for a new one. */
  index: number;
  value: Record<string, unknown>;
}

/**
 * Shareholders declared during a company registration. In memory only, like the rest of the step: it
 * survives going to the terms or back to step 1, and is cleared with the registration.
 */
@Injectable({ providedIn: 'root' })
export class CompanyOwnershipService {
  private people: Shareholder[] = [];

  private nobody = false;

  /** The open form, so what is half typed is not lost. */
  draft: ShareholderDraft | null = null;

  get list(): Shareholder[] {
    return this.people;
  }

  /** Declared that nobody has 25 % or more. */
  get none(): boolean {
    return this.nobody;
  }

  set none(value: boolean) {
    this.nobody = value && !this.people.length;
  }

  /** Something was declared, and nobody is half captured. */
  get complete(): boolean {
    return !this.draft && (this.nobody || this.people.length > 0);
  }

  save(person: Shareholder, index = -1): void {
    if (index >= 0) {
      this.people = this.people.map((s, i) => (i === index ? person : s));
    } else if (this.people.length < MAX_SHAREHOLDERS) {
      this.people = [...this.people, person];
    }
    this.nobody = false;
    this.draft = null;
  }

  remove(index: number): void {
    this.people = this.people.filter((_, i) => i !== index);
  }

  payload(): OwnershipPayload {
    return this.nobody ? { noMajorShareholders: true } : { shareholders: this.people };
  }

  reset(): void {
    this.people = [];
    this.nobody = false;
    this.draft = null;
  }
}
