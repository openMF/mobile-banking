/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { BRAND } from '@core/brand/brand';

/** Data shown in "Revisa tu transferencia" (everything the user is about to authorize). */
export interface TransferReview {
  amount: number;
  fromAccountNo: string;
  toName: string;
  toAccountNumber: string;
  toBank: string | null;
  isOwnAccount: boolean;
  isSpei: boolean;
  concept: string;
  reference: string;
  rfc: string | null;
}

/** Bottom sheet that replaces the "¿Desea confirmar la transferencia?" dialog. Returns { confirm: true }. */
@Component({
    selector: 'app-transfer-review',
    templateUrl: './transfer-review.component.html',
    styleUrls: ['./transfer-review.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TransferReviewComponent {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  @Input() review: TransferReview;

  constructor(private modalController: ModalController) {}

  /** "•••• 2847" */
  mask(account: string): string {
    const digits = String(account || '');
    return digits.length > 4 ? `•••• ${digits.slice(-4)}` : digits;
  }

  confirm() {
    this.modalController.dismiss({ confirm: true });
  }

  edit() {
    this.modalController.dismiss({ confirm: false });
  }
}
