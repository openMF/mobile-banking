/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ENDPOINTS } from '@globals/endpoints';
import { silentRequest } from '@globals/http-context';
import { TransactionAuthorizationChallenge, TransactionAuthorizationResult, TransactionPinStatus } from './transaction-pin-helpers';

/** Respuesta de enroll / change / reset: solo el nuevo estado (nunca el NIP ni su hash). */
export interface TransactionPinResult {
  status: string;
  changedAt: string;
}

/**
 * Cliente de /self/transaction-pin (selfservice-plugin).
 * Reglas: el NIP solo viaja en el cuerpo HTTPS de estas peticiones; nunca se guarda, nunca se registra,
 * nunca se manda en la URL. Alta y cambio llevan también la contraseña de la cuenta. Cada cambio exige el stepUpToken de un challenge verificado por SMS/correo/app.
 * No existe (a propósito) un endpoint para «validar» un NIP: se valida solo dentro de un challenge de
 * /self/transaction-authorizations ligado a una operación.
 */
@Injectable({ providedIn: 'root' })
export class TransactionPinService {

  private readonly http = inject(HttpClient);

  /** Estado y política del NIP del usuario. */
  getStatus(): Promise<TransactionPinStatus> {
    return this.http.get<TransactionPinStatus>(ENDPOINTS.transactionPinStatus, silentRequest()).toPromise();
  }

  /** Alta del primer NIP (requiere la contraseña y el stepUpToken de MANAGE_TRANSACTION_PIN). */
  enroll(pin: string, confirmPin: string, password: string, stepUpToken: string): Promise<TransactionPinResult> {
    return this.http.post<TransactionPinResult>(
      ENDPOINTS.transactionPinEnroll, { pin, confirmPin, password }, { ...silentRequest(), headers: { 'X-Step-Up-Token': stepUpToken } }
    ).toPromise();
  }

  /** Cambio con el NIP actual (requiere la contraseña y el stepUpToken de MANAGE_TRANSACTION_PIN). */
  change(currentPin: string, newPin: string, confirmPin: string, password: string, stepUpToken: string): Promise<TransactionPinResult> {
    return this.http.post<TransactionPinResult>(
      ENDPOINTS.transactionPinChange, { currentPin, newPin, confirmPin, password }, { ...silentRequest(), headers: { 'X-Step-Up-Token': stepUpToken } }
    ).toPromise();
  }

  /** Recuperación de un NIP olvidado (requiere stepUpToken de RESET_TRANSACTION_PIN). */
  resetConfirm(newPin: string, confirmPin: string, stepUpToken: string): Promise<TransactionPinResult> {
    return this.http.post<TransactionPinResult>(
      ENDPOINTS.transactionPinResetConfirm, { newPin, confirmPin }, { ...silentRequest(), headers: { 'X-Step-Up-Token': stepUpToken } }
    ).toPromise();
  }

  /**
   * Abre la autorización de UNA operación (p. ej. TPT_TRANSFER) con sus parámetros exactos.
   * Cambiar después la cuenta, el monto o el destino invalida la autorización.
   */
  createAuthorization(operationType: string, payload: Record<string, unknown>): Promise<TransactionAuthorizationChallenge> {
    return this.http.post<TransactionAuthorizationChallenge>(
      ENDPOINTS.transactionAuthorizationChallenges, { operationType, payload }, silentRequest()
    ).toPromise();
  }

  /** Verifica el NIP del challenge: AUTHORIZED con token, o PENDING_ADDITIONAL_FACTOR. */
  verifyAuthorization(challengeId: string, pin: string): Promise<TransactionAuthorizationResult> {
    return this.http.post<TransactionAuthorizationResult>(
      ENDPOINTS.transactionAuthorizationVerify(challengeId), { pin }, silentRequest()
    ).toPromise();
  }

  /** Completa el factor adicional con el stepUpToken de un código SMS/correo/app de la MISMA operación. */
  completeAdditionalFactor(challengeId: string, stepUpToken: string): Promise<TransactionAuthorizationResult> {
    return this.http.post<TransactionAuthorizationResult>(
      ENDPOINTS.transactionAuthorizationAdditionalFactor(challengeId), null,
      { ...silentRequest(), headers: { 'X-Step-Up-Token': stepUpToken } }
    ).toPromise();
  }
}
