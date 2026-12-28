/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ENDPOINTS } from '@globals/endpoints';
import { silentRequest } from '@globals/http-context';
import { environment } from '@env';
import { maxAmountWithoutSecondFactor } from '@pages/transfers/transfer-helpers';

/** Configuración de step-up devuelta por GET /self/stepup/config. */
export interface StepUpConfig {
  enabled: boolean;
  protectedActions: string[];
  availableChannels: string[];
  otpLength: number;
  otpTtlSeconds: number;
  maxAttempts: number;
  resendCooldownSeconds: number;
  maxResends: number;
  grantTtlSeconds: number;
  sessionBound: boolean;
}

/** Respuesta de POST /self/stepup/challenges. */
export interface StepUpChallenge {
  challengeId: string;
  action: string;
  channel: string;
  maskedDestination: string;
  expiresAt: string;
  attemptsRemaining: number;
  resendAvailableAt: string;
  resendsRemaining: number;
}

/** Respuesta de POST /self/stepup/challenges/{id}/verify. */
export interface StepUpVerifyResult {
  stepUpToken: string;
  action: string;
  expiresAt: string;
}

@Injectable({ providedIn: 'root' })
export class StepUpService {

  constructor(private http: HttpClient) {}

  /** Lee la configuración de step-up del tenant. */
  getConfig(): Promise<StepUpConfig> {
    return this.http.get<StepUpConfig>(ENDPOINTS.stepupConfig, silentRequest()).toPromise();
  }

  /** Crea un challenge de step-up. */
  startChallenge(action: string, payload: any, channel: string): Promise<StepUpChallenge> {
    return this.http.post<StepUpChallenge>(ENDPOINTS.stepupChallenges, { action, channel, payload }, silentRequest()).toPromise();
  }

  /** Verifica el OTP de un challenge y devuelve el stepUpToken. */
  verify(challengeId: string, otp: string): Promise<StepUpVerifyResult> {
    return this.http.post<StepUpVerifyResult>(ENDPOINTS.stepupVerify(challengeId), { otp }, silentRequest()).toPromise();
  }

  /** Un código de recuperación en lugar de la clave dinámica (solo en challenges TOTP). */
  verifyRecoveryCode(challengeId: string, recoveryCode: string): Promise<StepUpVerifyResult> {
    return this.http.post<StepUpVerifyResult>(ENDPOINTS.stepupVerify(challengeId), { recoveryCode }, silentRequest()).toPromise();
  }

  /** Reenvía el OTP de un challenge. */
  resend(challengeId: string): Promise<StepUpChallenge> {
    return this.http.post<StepUpChallenge>(ENDPOINTS.stepupResend(challengeId), {}, silentRequest()).toPromise();
  }

  /** Umbral de segunda factor en UDIS (1,500 por la 71a IV de la 14/2017). */
  get secondFactorUdisThreshold(): number {
    return Number((environment as any).SECOND_FACTOR_UDIS) || 1500;
  }

  /** Valor de la UDI del 1 de enero de 2026. Sin respaldo fijo: si falta o ≤ 0, el umbral es 0 (falla segura). */
  get udiValueJan1(): number {
    return Number((environment as any).UDI_VALUE_JAN1);
  }

  /** Monto máximo sin segundo factor (1,500 UDIS). Si falta UDI_VALUE_JAN1 o es ≤ 0, el umbral es 0 (falla segura). */
  get maxAmountWithoutSecondFactor(): number {
    return maxAmountWithoutSecondFactor(this.udiValueJan1, this.secondFactorUdisThreshold);
  }
}
