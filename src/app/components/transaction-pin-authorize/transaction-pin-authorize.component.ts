/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, inject } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { BRAND } from '@core/brand/brand';
import { TransactionPinService } from '@services/transaction-pin/transaction-pin.service';
import { apiErrorInfo, errorIs } from '@services/transaction-pin/transaction-pin-helpers';

/**
 * Resultado del modal.
 * - `accept` + `authorizationToken`: NIP correcto y operación autorizada.
 * - `accept` + `pendingAdditionalFactor`: NIP correcto, pero el servidor pide además un código
 *   (monto alto o recuperación reciente); quien abrió el modal completa ese paso.
 */
export interface TransactionPinAuthorizeResult {
  accept: boolean;
  authorizationToken?: string;
  pendingAdditionalFactor?: boolean;
  additionalFactorReason?: string | null;
  reason?: 'cancel' | 'forgot' | 'locked' | 'expired';
  retryAfterSeconds?: number;
}

/**
 * Autoriza UNA operación con el NIP de transacciones (POST /self/transaction-authorizations/challenges/{id}/verify).
 * Recibe el challengeId de una autorización ya ligada a esa operación (monto, origen, destino); verifica el
 * NIP dentro del modal y devuelve el authorizationToken de un solo uso, o que falta el factor adicional.
 * El NIP nunca sale del componente.
 * Contrato: dismiss(TransactionPinAuthorizeResult).
 */
@Component({
  selector: 'app-transaction-pin-authorize',
  templateUrl: './transaction-pin-authorize.component.html',
  styleUrls: ['./transaction-pin-authorize.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class TransactionPinAuthorizeComponent {
  public readonly brand = BRAND;

  @Input() challengeId: string | null = null;

  /** Resumen de lo que se autoriza (p. ej. «$1,500.00 a Ana Pérez»). */
  @Input() summary: string | null = null;

  @Input() attemptsRemaining: number | null = null;

  public error: string | null = null;

  public verifying = false;

  private readonly modalController = inject(ModalController);

  private readonly transactionPinService = inject(TransactionPinService);

  private readonly translate = inject(TranslateService);

  private readonly cdr = inject(ChangeDetectorRef);

  onCompleted(pin: string): void {
    if (this.verifying || !this.challengeId) {
      return;
    }
    this.verifying = true;
    this.error = null;
    this.cdr.markForCheck();
    this.transactionPinService.verifyAuthorization(this.challengeId, pin).then(res => {
      this.verifying = false;
      if (res.status === 'AUTHORIZED' && res.authorizationToken) {
        this.close({ accept: true, authorizationToken: res.authorizationToken });
      } else if (res.status === 'PENDING_ADDITIONAL_FACTOR') {
        this.close({ accept: true, pendingAdditionalFactor: true, additionalFactorReason: res.additionalFactorReason });
      } else {
        this.close({ accept: false, reason: 'expired' });
      }
    }).catch(err => {
      this.verifying = false;
      const info = apiErrorInfo(err);
      if (errorIs(info, 'transaction.pin.invalid')) {
        this.attemptsRemaining = info.attemptsRemaining;
        this.error = this.translate.instant('Incorrect transaction PIN') +
          (info.attemptsRemaining !== null ? ` ${  this.translate.instant('Attempts left: {{count}}', { count: info.attemptsRemaining })}` : '');
      } else if (errorIs(info, 'transaction.pin.locked') || errorIs(info, 'stepup.locked')) {
        this.close({ accept: false, reason: 'locked', retryAfterSeconds: info.retryAfterSeconds ?? undefined });
        return;
      } else if (errorIs(info, 'transaction.authorization.expired') || errorIs(info, 'transaction.authorization.invalid')
          || errorIs(info, 'transaction.authorization.consumed')) {
        this.close({ accept: false, reason: 'expired' });
        return;
      } else {
        this.error = this.translate.instant('Can not proccess the request right now. Try again later');
      }
      this.cdr.markForCheck();
    });
  }

  onPadChange(): void {
    if (this.error) {
      this.error = null;
      this.cdr.markForCheck();
    }
  }

  onForgot(): void {
    this.close({ accept: false, reason: 'forgot' });
  }

  onCancel(): void {
    this.close({ accept: false, reason: 'cancel' });
  }

  private close(result: TransactionPinAuthorizeResult): void {
    this.modalController.dismiss(result);
  }
}
