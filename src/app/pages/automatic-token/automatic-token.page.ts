/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Input } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { StepUpService } from '@services/stepup/step-up.service';
import { BRAND } from '@core/brand/brand';
import { apiErrorInfo, errorIs, lockMinutes } from '@services/transaction-pin/transaction-pin-helpers';

/** «ABCDE-FGHJK», como los entrega el servidor. */
const RECOVERY_CODE_LENGTH = 11;

/** Mayúsculas y guion en su lugar mientras se escribe. */
export function formatRecoveryCode(value: string): string {
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  return clean.length > 5 ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean;
}

/**
 * Pantalla de verificación de segundo factor (step-up).
 * Reemplaza al «Soft Token» simulado.
 * Recibe challengeId, maskedDestination, otpLength, attemptsRemaining, resendCooldownSeconds como parámetros.
 * Contrato: dismiss({ accept: boolean, stepUpToken?: string }).
 * verify se ejecuta dentro del modal; el OTP nunca sale del componente.
 */
@Component({
    selector: 'app-automatic-token',
    templateUrl: './automatic-token.page.html',
    styleUrls: ['./automatic-token.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AutomaticTokenPage implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  @Input() maskedDestination: string | null = null;
  @Input() otpLength: number = 6;
  @Input() attemptsRemaining: number | null = null;

  /** Segundos entre reenvíos (resendCooldownSeconds de la configuración); null = no se ofrece reenviar. */
  @Input() resendCooldownSeconds: number | null = null;

  @Input() challengeId: string | null = null;

  /** Por qué se pide el código (llave de traducción); vacío = texto general. */
  @Input() intro: string | null = null;

  /** Challenge de la clave dinámica: también vale un código de recuperación. */
  @Input() allowRecoveryCode = false;

  /** `true` mientras se escribe un código de recuperación en lugar de los 6 dígitos. */
  public recovery = false;

  public otp = '';
  public showOtp = false;
  public error: string | null = null;
  private timer: any;
  public verifying = false;
  public resendSecondsLeft = 0;

  constructor(private modalController: ModalController, private cdr: ChangeDetectorRef, private stepUpService: StepUpService, private translate: TranslateService) { }

  ngOnInit() {
    this.startCooldown(this.resendCooldownSeconds);
  }

  ngOnDestroy() {
    clearInterval(this.timer);
  }

  /** Cuenta regresiva hasta poder reenviar. Dura lo que dice el servidor, sin comparar su hora con la del teléfono. */
  private startCooldown(seconds: number | null) {
    clearInterval(this.timer);
    const resendAt = Date.now() + (seconds || 0) * 1000;
    const tick = () => {
      this.resendSecondsLeft = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      if (!this.resendSecondsLeft) {
        clearInterval(this.timer);
      }
      this.cdr.markForCheck();
    };
    this.timer = setInterval(tick, 1000);
    tick();
  }

  get canResend(): boolean {
    return this.resendSecondsLeft === 0 && !this.verifying;
  }

  onToggleOtp() {
    this.showOtp = !this.showOtp;
  }

  onAccept() {
    if (this.verifying) {
      return;
    }
    if (!this.complete) {
      this.error = this.translate.instant('Code incomplete');
      return;
    }
    this.verifying = true;
    this.error = null;
    const request = this.recovery
      ? this.stepUpService.verifyRecoveryCode(this.challengeId, this.otp)
      : this.stepUpService.verify(this.challengeId, this.otp);
    request.then(res => {
      this.verifying = false;
      this.modalController.dismiss({
        accept: true,
        stepUpToken: res.stepUpToken
      });
    }).catch(err => {
      this.verifying = false;
      this.otp = '';
      this.error = this.stepUpError(err);
      this.cdr.markForCheck();
    });
  }

  onCancel() {
    this.modalController.dismiss({
      accept: false
    });
  }

  onResend() {
    if (!this.challengeId) {
      return;
    }
    this.stepUpService.resend(this.challengeId).then(challenge => {
      this.challengeId = challenge.challengeId;
      this.attemptsRemaining = challenge.attemptsRemaining;
      this.otp = '';
      this.error = null;
      this.startCooldown(this.resendCooldownSeconds);
    }).catch(err => {
      const info = apiErrorInfo(err);
      if (errorIs(info, 'stepup.resend.cooldown')) {
        this.startCooldown(info.retryAfterSeconds);
        return;
      }
      this.error = errorIs(info, 'stepup.resend.limit')
        ? this.translate.instant('You cannot request more codes. Cancel and start again.')
        : this.translate.instant('Could not resend code');
      this.cdr.markForCheck();
    });
  }

  /** Mensaje para un error de verificar el código (códigos error.msg.selfservice.stepup.*). */
  private stepUpError(err: unknown): string {
    const info = apiErrorInfo(err);
    if (errorIs(info, 'stepup.otp.invalid')) {
      if (info.attemptsRemaining !== null) {
        this.attemptsRemaining = info.attemptsRemaining;
      }
      return this.translate.instant('Incorrect verification code');
    }
    if (errorIs(info, 'stepup.otp.expired') || errorIs(info, 'stepup.invalid')) {
      return this.translate.instant('The code expired. Request a new one.');
    }
    if (errorIs(info, 'stepup.locked') || errorIs(info, 'stepup.rate.limited')) {
      this.attemptsRemaining = null;
      return this.translate.instant('Too many incorrect codes. Try again in {{minutes}} min.', { minutes: lockMinutes(info.retryAfterSeconds) });
    }
    return this.translate.instant('Can not proccess the request right now. Try again later');
  }

  toggleRecovery() {
    this.recovery = !this.recovery;
    this.otp = '';
    this.error = null;
  }

  get complete(): boolean {
    return this.recovery ? this.otp.length === RECOVERY_CODE_LENGTH : !!this.otp && this.otp.length === this.otpLength;
  }

  get maxLength(): number {
    return this.recovery ? RECOVERY_CODE_LENGTH : this.otpLength;
  }

  onOtpInput(event: any) {
    const { value } = event.target as HTMLInputElement;
    this.otp = this.recovery ? formatRecoveryCode(value) : value.replace(/[^0-9]/g, '').slice(0, this.otpLength);
    this.error = null;
  }

  get otpInputType(): string {
    return this.showOtp || this.recovery ? 'text' : 'password';
  }

  get otpPlaceholder(): string {
    return this.recovery ? 'XXXXX-XXXXX' : '•'.repeat(this.otpLength);
  }

  get attemptsText(): string {
    if (this.attemptsRemaining === null || this.attemptsRemaining === undefined) {
      return '';
    }
    return this.translate.instant('Attempts left: {{count}}', { count: this.attemptsRemaining });
  }
}
