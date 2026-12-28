/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { BRAND } from '@core/brand/brand';
import { TransactionAuthorizationFlowService } from '@components/transaction-pin-authorize/transaction-authorization-flow.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { TransactionPinService } from '@services/transaction-pin/transaction-pin.service';
import {
  MANAGE_TRANSACTION_PIN,
  RESET_TRANSACTION_PIN,
  TransactionPinStatus,
  apiErrorInfo,
  errorIs,
  lockMinutes,
  pinErrorMessage,
  pinWeakness,
  pinWeaknessMessage
} from '@services/transaction-pin/transaction-pin-helpers';

export type PinFlowMode = 'enroll' | 'change' | 'reset';
export type PinFlowStep = 'current' | 'new' | 'confirm' | 'password';

/**
 * Ajustes › NIP de transacciones: crear, cambiar o recuperar el NIP de 6 dígitos que autoriza transferencias.
 *
 * Flujo (FR-01/06/07): se capturan los NIP en el teclado propio → contraseña de la cuenta (alta y cambio) → se
 * verifica la identidad con un código por SMS/correo (step-up MANAGE_TRANSACTION_PIN o RESET_TRANSACTION_PIN) →
 * se envía con el stepUpToken. Los NIP y la contraseña solo viven en memoria de esta página y se borran al terminar, al cancelar y al salir.
 */
@Component({
  selector: 'app-transaction-pin',
  templateUrl: './transaction-pin.page.html',
  styleUrls: ['./transaction-pin.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class TransactionPinPage implements OnInit, OnDestroy {
  public readonly brand = BRAND;

  public status: TransactionPinStatus | null = null;

  public loading = true;

  public loadError = false;

  /** null = vista general; si no, el flujo en curso. */
  public mode: PinFlowMode | null = null;

  public step: PinFlowStep = 'new';

  public error: string | null = null;

  public submitting = false;

  private currentPin = '';

  private newPin = '';

  /** Contraseña de la cuenta, mientras se escribe. */
  public password = '';

  /** Código ya verificado: una contraseña equivocada no lo gasta, así que no se pide otro. */
  private stepUpToken: string | null = null;

  private readonly route = inject(ActivatedRoute);

  private readonly translate = inject(TranslateService);

  private readonly helpersService = inject(HelpersService);

  private readonly authorizationFlow = inject(TransactionAuthorizationFlowService);

  private readonly transactionPinService = inject(TransactionPinService);

  private readonly cdr = inject(ChangeDetectorRef);

  ngOnInit(): void {
    const requested = this.route.snapshot.queryParamMap.get('mode');
    this.loadStatus().then(() => {
      if (requested === 'enroll' && this.canEnroll) {
        this.start('enroll');
      } else if (requested === 'reset' && this.canReset) {
        this.start('reset');
      }
    });
  }

  ngOnDestroy(): void {
    this.forgetPins();
  }

  // ---------------------------------------------------------------- estado

  loadStatus(): Promise<void> {
    this.loading = true;
    this.loadError = false;
    this.cdr.markForCheck();
    return this.transactionPinService.getStatus().then(status => {
      this.status = status;
    }).catch(() => {
      this.status = null;
      this.loadError = true;
    }).finally(() => {
      this.loading = false;
      this.cdr.markForCheck();
    });
  }

  get available(): boolean {
    return !!this.status?.enabled;
  }

  get canEnroll(): boolean {
    return this.available && this.status.status === 'NOT_ENROLLED';
  }

  get canChange(): boolean {
    return this.available && this.status.status === 'ACTIVE';
  }

  get canReset(): boolean {
    return this.available && ['ACTIVE', 'TEMPORARILY_LOCKED', 'RESET_REQUIRED'].includes(this.status.status);
  }

  /** Llave de traducción del estado. */
  get statusLabel(): string {
    switch (this.status?.status) {
      case 'ACTIVE': return 'PIN active';
      case 'TEMPORARILY_LOCKED': return 'PIN temporarily locked';
      case 'RESET_REQUIRED': return 'PIN must be reset';
      case 'DISABLED': return 'PIN disabled';
      default: return 'PIN not set up';
    }
  }

  get statusTone(): 'ok' | 'warn' | 'off' {
    switch (this.status?.status) {
      case 'ACTIVE': return 'ok';
      case 'TEMPORARILY_LOCKED':
      case 'RESET_REQUIRED': return 'warn';
      default: return 'off';
    }
  }

  get lockedMinutes(): number {
    return lockMinutes(this.status?.retryAfterSeconds);
  }

  // ---------------------------------------------------------------- flujo

  start(mode: PinFlowMode): void {
    this.forgetPins();
    this.mode = mode;
    this.step = mode === 'change' ? 'current' : 'new';
    this.error = null;
    this.cdr.markForCheck();
  }

  /** Con la clave dinámica obligatoria y sin activar, se ofrece activarla antes de pedir los NIP. */
  async startChange(): Promise<void> {
    if (this.submitting) {
      return;
    }
    this.submitting = true;
    try {
      if (await this.authorizationFlow.dynamicKeyReady(this.status)) {
        this.start('change');
      }
    } finally {
      this.submitting = false;
      this.cdr.markForCheck();
    }
  }

  cancel(): void {
    this.forgetPins();
    this.mode = null;
    this.error = null;
    this.cdr.markForCheck();
  }

  get stepTitle(): string {
    if (this.step === 'current') {
      return 'Enter your current PIN';
    }
    if (this.step === 'confirm') {
      return 'Confirm your new PIN';
    }
    if (this.step === 'password') {
      return 'Enter your account password';
    }
    return this.mode === 'enroll' ? 'Create your transaction PIN' : 'Enter your new PIN';
  }

  get stepHint(): string {
    if (this.step === 'current') {
      return 'The 6-digit PIN you use to authorize transfers.';
    }
    if (this.step === 'confirm') {
      return 'Type it once more to make sure.';
    }
    if (this.step === 'password') {
      return 'The one you use to sign in. It confirms that it is you.';
    }
    return 'Avoid birthdays, repeated digits and sequences like 123456.';
  }

  /** Recuperar no pide la contraseña: el código es la prueba. */
  private get steps(): PinFlowStep[] {
    switch (this.mode) {
      case 'change': return ['current', 'new', 'confirm', 'password'];
      case 'enroll': return ['new', 'confirm', 'password'];
      default: return ['new', 'confirm'];
    }
  }

  get stepNumber(): number {
    return this.steps.indexOf(this.step) + 1;
  }

  get stepCount(): number {
    return this.steps.length;
  }

  onPadChange(): void {
    if (this.error) {
      this.error = null;
      this.cdr.markForCheck();
    }
  }

  onPinCompleted(pin: string): void {
    if (this.submitting) {
      return;
    }
    if (this.step === 'current') {
      this.currentPin = pin;
      this.step = 'new';
    } else if (this.step === 'new') {
      const weakness = pinWeakness(pin);
      if (weakness) {
        this.error = pinWeaknessMessage(weakness);
      } else {
        this.newPin = pin;
        this.step = 'confirm';
      }
    } else {
      if (pin !== this.newPin) {
        this.newPin = '';
        this.step = 'new';
        this.error = 'PINs do not match';
      } else if (this.mode === 'reset') {
        this.submit();
      } else {
        this.step = 'password';
      }
    }
    this.cdr.markForCheck();
  }

  onPasswordInput(event: Event): void {
    const value = (event as CustomEvent<{ value?: string | null }>).detail?.value;
    this.password = value ?? '';
    this.onPadChange();
  }

  submitPassword(): void {
    if (this.submitting || !this.password) {
      return;
    }
    this.submit();
  }

  /**
   * Verifica la identidad (SMS/correo/app) y envía. Con una contraseña equivocada se conservan los NIP y el
   * código; los demás errores reinician el flujo.
   */
  private async submit(): Promise<void> {
    const {mode} = this;
    const confirmPin = this.newPin;
    this.error = null;
    this.submitting = true;
    this.cdr.markForCheck();
    try {
      const token = this.stepUpToken || await this.authorizationFlow.requestOtpToken(mode === 'reset' ? RESET_TRANSACTION_PIN : MANAGE_TRANSACTION_PIN, {});
      if (!token) {
        this.cancel();
        return;
      }
      this.stepUpToken = token;
      if (mode === 'enroll') {
        await this.transactionPinService.enroll(this.newPin, confirmPin, this.password, token);
      } else if (mode === 'change') {
        await this.transactionPinService.change(this.currentPin, this.newPin, confirmPin, this.password, token);
      } else {
        await this.transactionPinService.resetConfirm(this.newPin, confirmPin, token);
      }
      this.forgetPins();
      this.mode = null;
      await this.loadStatus();
      this.helpersService.showActionAlert(
        'Transaction PIN',
        mode === 'enroll' ? 'Your transaction PIN is ready' : mode === 'change' ? 'Your transaction PIN was changed' : 'Your transaction PIN was reset',
        'Accept'
      );
    } catch (err) {
      const info = apiErrorInfo(err);
      if (errorIs(info, 'transaction.pin.password.invalid') || errorIs(info, 'transaction.pin.password.required')) {
        this.password = '';
        this.error = pinErrorMessage(info);
        return;
      }
      if (this.step === 'password' && errorIs(info, 'stepup.invalid')) {
        // El código venció mientras corregía la contraseña: el siguiente intento pide otro.
        this.stepUpToken = null;
        this.error = pinErrorMessage(info);
        return;
      }
      this.forgetPins();
      if (errorIs(info, 'transaction.pin.password.locked')) {
        this.mode = null;
        this.helpersService.showErrorMessage('Too many incorrect passwords', this.translate.instant('Try again in {{minutes}} min.', { minutes: lockMinutes(info.retryAfterSeconds) }));
      } else if (errorIs(info, 'transaction.pin.locked')) {
        this.mode = null;
        await this.loadStatus();
        this.helpersService.showErrorMessage('Transaction PIN locked', this.translate.instant('Try again in {{minutes}} min or reset your PIN.', { minutes: lockMinutes(info.retryAfterSeconds) }));
      } else if (errorIs(info, 'transaction.pin.invalid')) {
        this.step = 'current';
        this.error = this.translate.instant('Incorrect transaction PIN') +
          (info.attemptsRemaining !== null ? ` ${  this.translate.instant('Attempts left: {{count}}', { count: info.attemptsRemaining })}` : '');
      } else {
        this.step = mode === 'change' ? 'current' : 'new';
        this.error = pinErrorMessage(info);
      }
    } finally {
      this.submitting = false;
      this.cdr.markForCheck();
    }
  }

  private forgetPins(): void {
    this.currentPin = '';
    this.newPin = '';
    this.password = '';
    this.stepUpToken = null;
  }
}
