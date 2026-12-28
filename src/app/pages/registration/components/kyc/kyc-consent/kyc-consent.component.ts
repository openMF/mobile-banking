/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { BRAND } from '@core/brand/brand';
import { KycSessionService } from '@services/kyc/kyc-session.service';

/**
 * Express consent for biometric data (LFPDPPP: sensitive personal data). Asked BEFORE any camera is
 * opened; the ID and liveness cards stay locked until it is given. Its version and time go with the
 * evidence stored in Fineract.
 */
@Component({
  selector: 'app-kyc-consent',
  templateUrl: './kyc-consent.component.html',
  styleUrls: ['./kyc-consent.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class KycConsentComponent {
  readonly brand = BRAND;

  readonly session = inject(KycSessionService);

  /** Details of the notice (collapsed by default). */
  expanded = false;

  get accepted(): boolean {
    return this.session.state.consent.accepted;
  }

  set accepted(value: boolean) {
    this.session.setConsent(!!value);
  }
}
