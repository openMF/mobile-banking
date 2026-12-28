/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  additionalFactorMessage,
  type TransactionPinStatus,
  apiErrorInfo,
  isWellFormedPin,
  lockMinutes,
  pinErrorMessage,
  pinWeakness,
  transferAuthorizationPlan
} from './transaction-pin-helpers';

function status(overrides: Partial<TransactionPinStatus> = {}): TransactionPinStatus {
  return {
    enabled: true,
    status: 'ACTIVE',
    pinLength: 6,
    maxAttempts: 5,
    attemptsRemaining: 5,
    retryAfterSeconds: null,
    protectedActions: ['OWN_TRANSFER', 'TPT_TRANSFER'],
    additionalFactorThreshold: null,
    additionalFactorRequiredUntil: null,
    challengeTtlSeconds: 120,
    grantTtlSeconds: 60,
    enrollAction: 'MANAGE_TRANSACTION_PIN',
    resetAction: 'RESET_TRANSACTION_PIN',
    ...overrides
  };
}

const CONFIG = { enabled: true, protectedActions: ['OWN_TRANSFER', 'TPT_TRANSFER'], availableChannels: ['SMS'] };

describe('transaction-pin-helpers', () => {
  describe('pinWeakness (mismo criterio que el backend)', () => {
    it('acepta un NIP sin patrón', () => {
      expect(pinWeakness('284719')).toBeNull();
      expect(pinWeakness('530926')).toBeNull();
    });
    it('exige 6 dígitos ASCII', () => {
      ['', '12345', '1234567', '12a456', null, undefined].forEach(p => expect(pinWeakness(p as any)).toBe('format'));
      expect(isWellFormedPin('000000')).toBeTrue();
    });
    it('rechaza repetidos, secuencias, patrones y comunes', () => {
      expect(pinWeakness('777777')).toBe('repeated');
      expect(pinWeakness('123456')).toBe('sequential');
      expect(pinWeakness('654321')).toBe('sequential');
      expect(pinWeakness('890123')).toBe('sequential');
      expect(pinWeakness('121212')).toBe('pattern');
      expect(pinWeakness('123123')).toBe('pattern');
      expect(pinWeakness('110001')).toBe('pattern');
      expect(pinWeakness('159753')).toBe('common');
    });
  });

  describe('transferAuthorizationPlan', () => {
    it('NIP activo → pin (el servidor decide si además pide un código)', () => {
      expect(transferAuthorizationPlan(CONFIG, status(), 'TPT_TRANSFER', 100, 0)).toEqual({ kind: 'pin' });
      expect(transferAuthorizationPlan(CONFIG, status({ additionalFactorThreshold: 5000 }), 'TPT_TRANSFER', 9000, 0)).toEqual({ kind: 'pin' });
    });
    it('el NIP no depende de la lista de step-up (plugin PR 370)', () => {
      const stepUpWithoutTransfers = { enabled: true, protectedActions: ['CHANGE_PASSWORD'], availableChannels: ['SMS'] };
      expect(transferAuthorizationPlan(stepUpWithoutTransfers, status(), 'TPT_TRANSFER', 1, 0)).toEqual({ kind: 'pin' });
    });
    it('estados que impiden usar el NIP', () => {
      expect(transferAuthorizationPlan(CONFIG, status({ status: 'NOT_ENROLLED' }), 'TPT_TRANSFER', 1, 0).kind).toBe('pin-setup');
      expect(transferAuthorizationPlan(CONFIG, status({ status: 'RESET_REQUIRED' }), 'TPT_TRANSFER', 1, 0).kind).toBe('pin-reset');
      expect(transferAuthorizationPlan(CONFIG, status({ status: 'DISABLED' }), 'TPT_TRANSFER', 1, 0).kind).toBe('pin-disabled');
      expect(transferAuthorizationPlan(CONFIG, status({ status: 'TEMPORARILY_LOCKED', retryAfterSeconds: 600 }), 'TPT_TRANSFER', 1, 0))
        .toEqual({ kind: 'pin-locked', retryAfterSeconds: 600 });
    });
    it('sin NIP (servidor anterior o error) → flujo previo de código', () => {
      expect(transferAuthorizationPlan(CONFIG, null, 'TPT_TRANSFER', 1, 0)).toEqual({ kind: 'otp' });
    });
    it('NIP apagado en el tenant → flujo previo', () => {
      expect(transferAuthorizationPlan(CONFIG, status({ enabled: false }), 'TPT_TRANSFER', 1, 0)).toEqual({ kind: 'otp' });
    });
    it('acción no protegida por el NIP → reglas previas (bloqueo por UDIS o envío)', () => {
      const config = { enabled: false, protectedActions: [] };
      const pinForOwnOnly = status({ protectedActions: ['OWN_TRANSFER'] });
      expect(transferAuthorizationPlan(config, pinForOwnOnly, 'TPT_TRANSFER', 50000, 1000).kind).toBe('block');
      expect(transferAuthorizationPlan(config, pinForOwnOnly, 'TPT_TRANSFER', 500, 1000).kind).toBe('send');
    });
  });

  it('mensajes de los errores de autorización', () => {
    const msg = (code: string) => pinErrorMessage(apiErrorInfo({ status: 403, error: { userMessageGlobalisationCode: `error.msg.selfservice.transaction.authorization.${code}` } }));
    expect(msg('expired')).toBe('Your verification expired. Try again.');
    expect(msg('consumed')).toBe('Your verification expired. Try again.');
    expect(msg('operation.mismatch')).toBe('The transfer changed after you authorized it. Review it and try again.');
    expect(msg('additional.factor.required')).toBe('This transfer also needs a verification code. Try again.');
  });

  it('explica por qué se pide el código adicional', () => {
    expect(additionalFactorMessage('amount.threshold')).toContain('amount');
    expect(additionalFactorMessage('amount.daily.threshold')).toContain('daily');
    expect(additionalFactorMessage('recent.recovery')).toContain('recently');
    expect(additionalFactorMessage('otro')).toBeNull();
  });

  it('NIP deshabilitado por el personal y contraseña incorrecta tienen su propio mensaje', () => {
    const msg = (code: string) => pinErrorMessage(apiErrorInfo({ status: 409, error: { userMessageGlobalisationCode: `error.msg.selfservice.transaction.pin.${code}` } }));
    expect(msg('disabled')).toBe('Your transaction PIN is disabled. Contact your institution.');
    expect(msg('feature.disabled')).toBe('Transaction PIN is not available');
    expect(msg('password.invalid')).toBe('Incorrect password');
  });

  describe('apiErrorInfo / pinErrorMessage', () => {
    it('lee código, intentos y espera del cuerpo Fineract', () => {
      const info = apiErrorInfo({ status: 403, error: { userMessageGlobalisationCode: 'error.msg.selfservice.transaction.pin.invalid', attemptsRemaining: 3 } });
      expect(info.code).toBe('error.msg.selfservice.transaction.pin.invalid');
      expect(info.attemptsRemaining).toBe(3);
      expect(pinErrorMessage(info)).toBe('Incorrect transaction PIN');
    });
    it('lee el código de errors[0] cuando no hay uno global', () => {
      const info = apiErrorInfo({ status: 400, error: { errors: [{ userMessageGlobalisationCode: 'error.msg.selfservice.transaction.pin.weak' }] } });
      expect(pinErrorMessage(info)).toBe('Transaction PIN is too easy to guess');
    });
    it('un error desconocido da un mensaje genérico', () => {
      expect(pinErrorMessage(apiErrorInfo({ status: 0 }))).toBe('Can not proccess the request right now. Try again later');
    });
  });

  it('lockMinutes redondea hacia arriba', () => {
    expect(lockMinutes(1800)).toBe(30);
    expect(lockMinutes(61)).toBe(2);
    expect(lockMinutes(null)).toBe(1);
  });
});
