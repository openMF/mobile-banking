/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ModalController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { AutomaticTokenPage } from '@pages/automatic-token/automatic-token.page';
import { DynamicKeyService } from '@services/dynamic-key/dynamic-key.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { StepUpChallenge, StepUpConfig, StepUpService } from '@services/stepup/step-up.service';
import { TransactionPinService } from '@services/transaction-pin/transaction-pin.service';
import {
  PinBlockedPlan,
  TransactionAuthorizationChallenge,
  TransactionPinStatus,
  additionalFactorMessage,
  apiErrorInfo,
  errorIs,
  lockMinutes,
  pinPlan,
  pinRequiredFor
} from '@services/transaction-pin/transaction-pin-helpers';
import { TransactionPinAuthorizeComponent, TransactionPinAuthorizeResult } from './transaction-pin-authorize.component';

/**
 * Resultado de pedir la autorización de una operación.
 * - `not-required`: el NIP no protege la operación; se envía sin autorización.
 * - `authorized`: NIP correcto; `token` va en X-Transaction-Authorization (un solo uso).
 * - `stopped`: la persona canceló o el NIP no se puede usar (ya se le avisó). `leaving` cuando además se
 *   abrió Ajustes › NIP de transacciones: quien llamó cierra su propio modal.
 */
export type AuthorizationOutcome =
  | { kind: 'not-required' }
  | { kind: 'authorized'; token: string }
  | { kind: 'stopped'; leaving: boolean };

/**
 * Autoriza operaciones con el NIP: challenge → modal del NIP → código adicional si el servidor lo pide.
 * Lo comparten transferencias y beneficiarios. Quien lo use importa en su módulo TransactionPinAuthorizeModule
 * y AutomaticTokenPageModule, y muestra los errores de la API (se propagan).
 */
@Injectable({ providedIn: 'root' })
export class TransactionAuthorizationFlowService {

  private readonly modalController = inject(ModalController);

  private readonly helpersService = inject(HelpersService);

  private readonly translate = inject(TranslateService);

  private readonly router = inject(Router);

  private readonly stepUpService = inject(StepUpService);

  private readonly transactionPinService = inject(TransactionPinService);

  private readonly dynamicKeyService = inject(DynamicKeyService);

  /** Estado del NIP. */
  getStatus(): Promise<TransactionPinStatus> {
    return this.transactionPinService.getStatus();
  }

  /**
   * Autoriza `action` si el NIP la protege. Sin estado del NIP (servidor anterior, error de red) se envía sin
   * autorización: el servidor la rechaza si hacía falta.
   */
  async authorizeIfRequired(action: string, payload: Record<string, unknown>, summary: string): Promise<AuthorizationOutcome> {
    const status = await this.getStatus().catch(() => null);
    if (!pinRequiredFor(status, action)) {
      return { kind: 'not-required' };
    }
    const plan = pinPlan(status);
    if (plan.kind !== 'pin') {
      return { kind: 'stopped', leaving: await this.explainBlocked(plan) };
    }
    return this.authorize(action, payload, summary);
  }

  /**
   * 1. challenge ligado a la operación y a sus parámetros exactos;
   * 2. modal del NIP → AUTHORIZED (token) o PENDING_ADDITIONAL_FACTOR;
   * 3. si falta el factor adicional: código de step-up por SMS/correo/app de la MISMA operación y payload
   *    → /additional-factor → AUTHORIZED.
   * «¿Olvidaste tu NIP?» lleva a Ajustes › NIP de transacciones en modo recuperación.
   */
  async authorize(action: string, payload: Record<string, unknown>, summary: string): Promise<AuthorizationOutcome> {
    let challenge: TransactionAuthorizationChallenge;
    try {
      challenge = await this.transactionPinService.createAuthorization(action, payload);
    } catch (err) {
      if (errorIs(apiErrorInfo(err), 'stepup.totp.not.enrolled')) {
        return { kind: 'stopped', leaving: await this.offerDynamicKey() };
      }
      if (this.explainRateLimit(err)) {
        return { kind: 'stopped', leaving: false };
      }
      throw err;
    }
    const modal = await this.modalController.create({
      component: TransactionPinAuthorizeComponent,
      componentProps: { challengeId: challenge.challengeId, summary }
    });
    await modal.present();
    const { data } = await modal.onDidDismiss<TransactionPinAuthorizeResult>();
    if (data?.accept && data.authorizationToken) {
      return { kind: 'authorized', token: data.authorizationToken };
    }
    if (data?.accept && data.pendingAdditionalFactor) {
      const stepUpToken = await this.requestOtpToken(action, payload, undefined, additionalFactorMessage(data.additionalFactorReason));
      if (!stepUpToken) {
        return { kind: 'stopped', leaving: false };
      }
      const result = await this.transactionPinService.completeAdditionalFactor(challenge.challengeId, stepUpToken);
      if (result.status === 'AUTHORIZED' && result.authorizationToken) {
        return { kind: 'authorized', token: result.authorizationToken };
      }
      this.helpersService.showErrorMessage('Transaction PIN', 'Your verification expired. Try again.');
      return { kind: 'stopped', leaving: false };
    }
    if (data?.reason === 'forgot') {
      this.openPinSettings('reset');
      return { kind: 'stopped', leaving: true };
    }
    if (data?.reason === 'locked') {
      this.showLocked(data.retryAfterSeconds);
    } else if (data?.reason === 'expired') {
      this.helpersService.showErrorMessage('Transaction PIN', 'Your verification expired. Try again.');
    }
    return { kind: 'stopped', leaving: false };
  }

  /**
   * Challenge por SMS/correo/app → modal de código → stepUpToken. `intro` dice por qué se pide.
   * null: la persona canceló, o ya pidió demasiados códigos (aquí se le avisa cuánto esperar).
   * Con la clave dinámica en este teléfono no se pide nada: la app contesta con ella.
   */
  async requestOtpToken(
    action: string, payload: Record<string, unknown>, knownConfig?: StepUpConfig, intro?: string | null
  ): Promise<string | null> {
    const config = knownConfig || await this.stepUpService.getConfig();
    const channels = config.availableChannels || [];
    const channel = channels.includes('TOTP') ? 'TOTP' : channels[0] || 'SMS';
    let challenge: StepUpChallenge;
    try {
      challenge = await this.stepUpService.startChallenge(action, payload, channel);
    } catch (err) {
      if (this.explainRateLimit(err)) {
        return null;
      }
      throw err;
    }
    const totp = channel === 'TOTP';
    if (totp) {
      await this.waitForDynamicKey();
      const token = await this.dynamicKeyService.verifyChallenge(challenge.challengeId);
      if (token) {
        return token;
      }
    }
    const modal = await this.modalController.create({
      component: AutomaticTokenPage,
      componentProps: {
        challengeId: challenge.challengeId,
        maskedDestination: challenge.maskedDestination,
        attemptsRemaining: challenge.attemptsRemaining,
        resendCooldownSeconds: totp ? null : config.resendCooldownSeconds ?? null,
        otpLength: totp ? 6 : config.otpLength,
        allowRecoveryCode: totp,
        intro: intro || (totp ? 'Type your dynamic key. You can see it on the phone where you activated it.' : null)
      }
    });
    await modal.present();
    const { data } = await modal.onDidDismiss();
    return data?.accept && data.stepUpToken ? data.stepUpToken : null;
  }

  /**
   * Cambiar el NIP también exige la clave dinámica cuando el servidor la pide en cada operación. Sin activarla se
   * ofrece hacerlo antes de escribir nada. `false`: no se puede seguir (ya se avisó). Si no se puede consultar,
   * se sigue: el servidor decide.
   */
  async dynamicKeyReady(status: TransactionPinStatus | null): Promise<boolean> {
    if (!status?.authenticatorAlways) {
      return true;
    }
    const config = await this.stepUpService.getConfig().catch(() => null);
    if (!config || (config.availableChannels || []).includes('TOTP')) {
      return true;
    }
    await this.offerDynamicKey();
    return false;
  }

  /** Avisa por qué no se puede usar el NIP y ofrece resolverlo. `true` si se abrió Ajustes. */
  async explainBlocked(plan: PinBlockedPlan): Promise<boolean> {
    switch (plan.kind) {
      case 'pin-setup':
        return this.offerPinSettings('You need a transaction PIN', 'Create your transaction PIN to authorize your operations.', 'Create PIN', 'enroll');
      case 'pin-reset':
        return this.offerPinSettings('PIN must be reset', 'Reset your transaction PIN to keep authorizing your operations.', 'Reset PIN', 'reset');
      case 'pin-locked':
        this.showLocked(plan.retryAfterSeconds);
        return false;
      default:
        this.helpersService.showErrorMessage('PIN disabled', 'Contact your institution to enable it.');
        return false;
    }
  }

  /** Tras varias operaciones seguidas hay que esperar la siguiente clave (menos de 30 s). */
  private async waitForDynamicKey(): Promise<void> {
    const wait = await this.dynamicKeyService.waitForCode();
    if (wait > 0) {
      this.helpersService.presentLoading('Preparing your next dynamic key…');
      await new Promise(resolve => setTimeout(resolve, wait));
      await this.helpersService.hideLoading();
    }
  }

  /** El servidor exige la clave dinámica en cada operación y la persona no la ha activado. */
  private async offerDynamicKey(): Promise<boolean> {
    const role = await this.helpersService.showActionAlert(
      'Activate your dynamic key', 'You need it to authorize your operations. You only do it once.', 'Activate', 'Not now');
    if (role !== 'primary') {
      return false;
    }
    this.router.navigate(['/soft-token']);
    return true;
  }

  /** `true` si el servidor rechazó por pedir demasiados códigos seguidos (ya se avisó cuánto esperar). */
  private explainRateLimit(err: unknown): boolean {
    const info = apiErrorInfo(err);
    if (!errorIs(info, 'stepup.rate.limited')) {
      return false;
    }
    this.helpersService.showErrorMessage(
      'You requested too many codes',
      this.translate.instant('Try again in {{minutes}} min.', { minutes: lockMinutes(info.retryAfterSeconds) })
    );
    return true;
  }

  private showLocked(retryAfterSeconds?: number | null): void {
    this.helpersService.showErrorMessage(
      'Transaction PIN locked',
      this.translate.instant('Try again in {{minutes}} min or reset your PIN.', { minutes: lockMinutes(retryAfterSeconds) })
    );
  }

  private async offerPinSettings(title: string, text: string, primary: string, mode: 'enroll' | 'reset'): Promise<boolean> {
    const role = await this.helpersService.showActionAlert(title, text, primary, 'Cancel');
    if (role !== 'primary') {
      return false;
    }
    this.openPinSettings(mode);
    return true;
  }

  private openPinSettings(mode: 'enroll' | 'reset'): void {
    this.router.navigate(['/settings/transaction-pin'], { queryParams: { mode } });
  }
}
