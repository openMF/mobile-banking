/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * NIP de transacciones: reglas puras (sin Angular) para la app.
 *
 * El backend (selfservice-plugin, /self/transaction-pin) es quien decide y aplica todo:
 * estas funciones solo anticipan la respuesta para dar una mejor experiencia
 * (avisar de un NIP débil antes de pedir el código, o pedir el segundo factor antes de que el servidor lo exija).
 * El NIP nunca se guarda, nunca se registra en logs y nunca sale de memoria salvo en el cuerpo de la petición.
 */

/** Longitud fija del NIP de transacciones (FR-01). */
export const TRANSACTION_PIN_LENGTH = 6;

/** Acciones de step-up que administran el NIP: siempre por SMS, correo o app autenticadora, nunca con el NIP. */
export const MANAGE_TRANSACTION_PIN = 'MANAGE_TRANSACTION_PIN';
export const RESET_TRANSACTION_PIN = 'RESET_TRANSACTION_PIN';

/** Estado del NIP (FR-09). */
export type TransactionPinState = 'NOT_ENROLLED' | 'ACTIVE' | 'TEMPORARILY_LOCKED' | 'RESET_REQUIRED' | 'DISABLED';

/** Respuesta de GET /self/transaction-pin/status. */
export interface TransactionPinStatus {
  enabled: boolean;
  status: TransactionPinState;
  pinLength: number;
  maxAttempts: number;
  attemptsRemaining: number | null;
  retryAfterSeconds: number | null;
  protectedActions: string[];
  additionalFactorThreshold: number | null;
  /** Total del día desde el que también se pide un código (`null` = nunca). */
  additionalFactorDailyThreshold?: number | null;
  /** Lo autorizado hoy con el NIP (`null` sin umbral diario). */
  dailyAmountAuthorized?: number | null;
  additionalFactorRequiredUntil: string | null;
  challengeTtlSeconds: number;
  grantTtlSeconds: number;
  enrollAction: string;
  resetAction: string;
  /** Cada operación pide el NIP y la clave dinámica. */
  authenticatorAlways?: boolean;
}

/** Motivo por el que un NIP propuesto es débil (mismo criterio que el backend, FR-02). */
export type PinWeakness = 'format' | 'repeated' | 'sequential' | 'pattern' | 'common';

const COMMON_PINS = new Set([
  '123321', '654456', '112233', '332211', '998877', '778899', '159753', '357951', '147258', '258369',
  '369258', '852456', '456852', '789456', '147852', '258963', '963852', '741852', '852963', '159357',
  '753159', '102030', '010203', '112358', '131313', '696969', '007007', '000007', '100000', '200000',
  '111222', '222111', '121314', '123654', '321654', '110011', '001100', '199999', '200001', '520520',
  '520131', '123789', '987321', '142536', '102938'
]);

/** `true` si el valor son exactamente 6 dígitos ASCII. */
export function isWellFormedPin(pin: string | null | undefined): boolean {
  return typeof pin === 'string' && /^[0-9]{6}$/.test(pin);
}

/** Devuelve el primer motivo de debilidad, o `null` si el NIP es aceptable. */
export function pinWeakness(pin: string | null | undefined): PinWeakness | null {
  if (!isWellFormedPin(pin)) {
    return 'format';
  }
  const d = pin.split('').map(Number);
  if (d.every(x => x === d[0])) {
    return 'repeated';
  }
  const isSequence = (step: number) => d.every((x, i) => i === 0 || x === (((d[i - 1] + step) % 10) + 10) % 10);
  if (isSequence(1) || isSequence(-1)) {
    return 'sequential';
  }
  const repeatsBlock = (n: number) => d.every((x, i) => i < n || x === d[i - n]);
  if (repeatsBlock(2) || repeatsBlock(3) || new Set(d).size <= 2) {
    return 'pattern';
  }
  if (COMMON_PINS.has(pin)) {
    return 'common';
  }
  return null;
}

/** Llave de traducción del mensaje para cada motivo de debilidad. */
export function pinWeaknessMessage(weakness: PinWeakness): string {
  switch (weakness) {
    case 'format': return 'Transaction PIN must be 6 digits';
    case 'repeated': return 'Transaction PIN cannot repeat the same digit';
    case 'sequential': return 'Transaction PIN cannot be a sequence';
    case 'pattern': return 'Transaction PIN cannot follow a pattern';
    default: return 'Transaction PIN is too common';
  }
}

/** Configuración de step-up necesaria para decidir (subconjunto de StepUpConfig). */
export interface StepUpConfigForPin {
  enabled: boolean;
  protectedActions?: string[];
  availableChannels?: string[];
}

/**
 * Plan de autorización de una transferencia.
 * - `pin`: challenge de /self/transaction-authorizations + NIP; el servidor puede pedir además un
 *   código (PENDING_ADDITIONAL_FACTOR) por monto alto o recuperación reciente.
 * - `otp`: flujo de código de step-up (sin NIP).
 * - `send`: sin factor adicional.
 * - `block`: monto sobre el umbral regulatorio y sin step-up que lo proteja.
 * - `pin-setup` / `pin-locked` / `pin-reset` / `pin-disabled`: el NIP es obligatorio pero no se puede usar.
 */
export type TransferAuthorizationPlan =
  | { kind: 'otp' }
  | { kind: 'send' }
  | { kind: 'block' }
  | PinPlan;

/** El NIP es obligatorio pero no se puede usar. */
export type PinBlockedPlan =
  | { kind: 'pin-setup' }
  | { kind: 'pin-locked'; retryAfterSeconds: number }
  | { kind: 'pin-reset' }
  | { kind: 'pin-disabled' };

export type PinPlan = { kind: 'pin' } | PinBlockedPlan;

/** Qué hacer con una operación protegida por el NIP según su estado. */
export function pinPlan(pin: TransactionPinStatus): PinPlan {
  switch (pin.status) {
    case 'NOT_ENROLLED': return { kind: 'pin-setup' };
    case 'TEMPORARILY_LOCKED': return { kind: 'pin-locked', retryAfterSeconds: Math.max(1, Number(pin.retryAfterSeconds) || 60) };
    case 'RESET_REQUIRED': return { kind: 'pin-reset' };
    case 'DISABLED': return { kind: 'pin-disabled' };
    default: return { kind: 'pin' };
  }
}

/** Por qué, además del NIP, se pide un código (llave de traducción), o `null` si no se sabe. */
export function additionalFactorMessage(reason: string | null | undefined): string | null {
  switch (reason) {
    case 'amount.threshold': return 'This amount also needs a verification code.';
    case 'amount.daily.threshold': return 'You reached the daily amount you can authorize with only your PIN. Enter the verification code we sent you.';
    case 'authenticator.required': return 'Type your dynamic key. You can see it on the phone where you activated it.';
    case 'recent.recovery': return 'You reset your PIN recently, so we also need a verification code.';
    default: return null;
  }
}

/** `true` cuando el tenant exige el NIP para `action`. */
export function pinRequiredFor(pin: TransactionPinStatus | null | undefined, action: string): boolean {
  return !!pin?.enabled && (pin.protectedActions || []).includes(action);
}

/**
 * Decide cómo autorizar una transferencia.
 * Sin estado del NIP (servidor anterior, error de red) se usa el flujo de step-up: el servidor rechaza si faltara algo.
 */
export function transferAuthorizationPlan(
  config: StepUpConfigForPin | null,
  pin: TransactionPinStatus | null,
  action: string,
  amount: number,
  maxWithoutFactor: number
): TransferAuthorizationPlan {
  // El NIP es independiente de la lista de step-up: con el plugin (PR 370), /self/stepup/config ya no
  // incluye las transferencias protegidas por el NIP.
  if (pinRequiredFor(pin, action)) {
    return pinPlan(pin);
  }
  if (config?.enabled && config.protectedActions?.includes(action)) {
    return { kind: 'otp' };
  }
  if (amount > maxWithoutFactor) {
    return { kind: 'block' };
  }
  return { kind: 'send' };
}

/** Respuesta de POST /self/transaction-authorizations/challenges. */
export interface TransactionAuthorizationChallenge {
  challengeId: string;
  operationType: string;
  authorizationMethods: string[];
  expiresIn: number;
  status: string;
}

/**
 * Respuesta de verify / additional-factor: AUTHORIZED con `authorizationToken` (un solo uso, para
 * X-Transaction-Authorization) o PENDING_ADDITIONAL_FACTOR sin token.
 */
export interface TransactionAuthorizationResult {
  status: 'AUTHORIZED' | 'PENDING_ADDITIONAL_FACTOR';
  authorizationToken: string | null;
  expiresIn: number;
  additionalFactorReason: 'authenticator.required' | 'amount.threshold' | 'amount.daily.threshold' | 'recent.recovery' | null;
}

/** Error de la API leído del cuerpo Fineract: código global y detalles. */
export interface ApiErrorInfo {
  code: string;
  status: number;
  attemptsRemaining: number | null;
  retryAfterSeconds: number | null;
  reason: string | null;
}

/** Lee el código y los detalles de un error HTTP del plugin (StepUpExceptionMapper / validación Fineract). */
export function apiErrorInfo(err: unknown): ApiErrorInfo {
  const e = (err || {}) as { status?: unknown; error?: Record<string, unknown> & { errors?: { userMessageGlobalisationCode?: string }[] } };
  const body = e.error || {};
  const code = String(body.userMessageGlobalisationCode || body.errors?.[0]?.userMessageGlobalisationCode || '');
  const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    code,
    status: Number(e.status) || 0,
    attemptsRemaining: num(body.attemptsRemaining),
    retryAfterSeconds: num(body.retryAfterSeconds),
    reason: body.reason ? String(body.reason) : null
  };
}

/** `true` si el código de error termina con `suffix` (los prefijos cambian entre stepup y transaction.pin). */
export function errorIs(info: ApiErrorInfo, suffix: string): boolean {
  return !!info.code && info.code.endsWith(suffix);
}

/** `true` si el error viene del NIP o de su autorización. */
export function isPinError(info: ApiErrorInfo): boolean {
  return info.code.includes('.transaction.pin.') || info.code.includes('.transaction.authorization.');
}

/** Minutos (redondeados hacia arriba, mínimo 1) para mostrar un bloqueo. */
export function lockMinutes(retryAfterSeconds: number | null | undefined): number {
  return Math.max(1, Math.ceil((Number(retryAfterSeconds) || 60) / 60));
}

/** Mensaje traducible para un error de la API de NIP. */
export function pinErrorMessage(info: ApiErrorInfo): string {
  if (errorIs(info, 'transaction.pin.weak')) {
    return 'Transaction PIN is too easy to guess';
  }
  if (errorIs(info, 'transaction.pin.reused')) {
    return 'Transaction PIN was used recently';
  }
  if (errorIs(info, 'transaction.pin.same.as.current')) {
    return 'New PIN must be different';
  }
  if (errorIs(info, 'transaction.pin.confirmation.mismatch')) {
    return 'PINs do not match';
  }
  if (errorIs(info, 'transaction.pin.format')) {
    return 'Transaction PIN must be 6 digits';
  }
  if (errorIs(info, 'transaction.pin.invalid')) {
    return 'Incorrect transaction PIN';
  }
  if (errorIs(info, 'transaction.pin.locked')) {
    return 'Transaction PIN locked';
  }
  if (errorIs(info, 'transaction.pin.already.enrolled')) {
    return 'You already have a transaction PIN';
  }
  if (errorIs(info, 'transaction.pin.not.enrolled')) {
    return 'You do not have a transaction PIN yet';
  }
  if (errorIs(info, 'transaction.pin.disabled')) {
    return 'Your transaction PIN is disabled. Contact your institution.';
  }
  if (errorIs(info, 'transaction.pin.password.invalid')) {
    return 'Incorrect password';
  }
  if (errorIs(info, 'transaction.pin.password.required')) {
    return 'Enter your account password';
  }
  if (errorIs(info, 'transaction.pin.feature.disabled')) {
    return 'Transaction PIN is not available';
  }
  if (errorIs(info, 'transaction.pin.misconfigured')) {
    return 'Transaction PIN is temporarily unavailable';
  }
  if (errorIs(info, 'transaction.authorization.expired') || errorIs(info, 'transaction.authorization.consumed')
      || errorIs(info, 'transaction.authorization.invalid') || errorIs(info, 'transaction.authorization.required')
      || errorIs(info, 'stepup.invalid') || errorIs(info, 'stepup.required') || errorIs(info, 'stepup.otp.expired')) {
    return 'Your verification expired. Try again.';
  }
  if (errorIs(info, 'transaction.authorization.operation.mismatch')) {
    return 'The transfer changed after you authorized it. Review it and try again.';
  }
  if (errorIs(info, 'transaction.authorization.additional.factor.required')) {
    return 'This transfer also needs a verification code. Try again.';
  }
  return 'Can not proccess the request right now. Try again later';
}
