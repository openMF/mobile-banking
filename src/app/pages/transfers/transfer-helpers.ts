/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Funciones puras para el flujo de transferencias.
 * No dependen de Angular ni de servicios: se prueban aisladamente.
 */

/** Formato de fecha para Fineract: "dd MMMM yyyy" en America/Mexico_City (ej. "06 December 2026"). */
export function fineractTransferDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Mexico_City'
  }).format(now);
}

/** Parsea "dd MMMM yyyy" en America/Mexico_City (ej. "07 December 2026" -> Date local del 7 de diciembre de 2026).
 * Devuelve null si el texto no tiene ese formato, si el mes es desconocido o si el día es imposible. */
export function parseFineractTransferDate(text: string): Date | null {
  const m = (text || '').match(/^(\d{1,2}) ([A-Za-z]+) (\d{4})$/);
  if (!m) {
    return null;
  }
  const day = parseInt(m[1], 10);
  const monthName = m[2];
  const year = parseInt(m[3], 10);
  const monthIndex = ['january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december']
    .indexOf(monthName.toLowerCase());
  if (monthIndex < 0) {
    return null;
  }
  const date = new Date(year, monthIndex, day);
  if (date.getDate() !== day || date.getMonth() !== monthIndex || date.getFullYear() !== year) {
    return null;
  }
  return date;
}

/**
 * Decisión de segundo factor (71a IV de la 14/2017).
 * - protegida → 'challenge' (step-up obligatorio)
 * - no protegida y monto > umbral → 'block'
 * - no protegida y monto ≤ umbral → 'send'
 */
export type SecondFactorDecision = 'challenge' | 'block' | 'send';

interface StepUpConfigLike {
  enabled: boolean;
  protectedActions?: string[];
}

export function secondFactorDecision(
  config: StepUpConfigLike | null,
  action: string,
  amount: number,
  maxWithoutFactor: number
): SecondFactorDecision {
  if (config?.enabled && config.protectedActions?.includes(action)) {
    return 'challenge';
  }
  if (amount > maxWithoutFactor) {
    return 'block';
  }
  return 'send';
}

/** Monto máximo sin segundo factor. Sin respaldo fijo: si UDI falta o ≤ 0, el umbral es 0 (falla segura). */
export function maxAmountWithoutSecondFactor(udi: number, udisThreshold: number): number {
  if (!udi || udi <= 0) {
    return 0;
  }
  return udisThreshold * udi;
}

/** Deriva el payload del challenge de step-up del cuerpo de la transferencia (mismos 5 valores, toBe). */
export function stepUpPayload(body: any): { fromAccountId: number; fromAccountType: number; toAccountId: number; toAccountType: number; transferAmount: number } {
  return {
    fromAccountId: body.fromAccountId,
    fromAccountType: body.fromAccountType,
    toAccountId: body.toAccountId,
    toAccountType: body.toAccountType,
    transferAmount: body.transferAmount
  };
}

/** Longitud máxima del concepto (Manual 5.3.4 §8.2, §8.4.1): A 40, constante, nunca menor. */
export const CONCEPT_MAX_LENGTH = 40;

/** Caracteres válidos del Apéndice B del Manual 5.3.4. No incluye Á É Í Ó Ú Ü ü < = > [ ] ^ { } ~, |, ` . */
const CONCEPT_PATTERN = /^[ !"#$%&'()*+,\-.\/0-9:;?@A-Z\\_a-záéíóúñÑ¿¡]*$/;

/**
 * Compone la transferDescription que se envía al plugin (único campo de texto, ≤ 200).
 * - concepto y referencia: "<concepto> - REF <referencia>"
 * - solo concepto: "<concepto>"
 * - solo referencia: "Transferencia - REF <referencia>"
 * - ninguno: "Transferencia"
 */
export function buildTransferDescription(concept: string, reference: string): string {
  const c = (concept || '').trim().replace(/\s+/g, ' ');
  const r = (reference || '').trim();
  if (c && r) {
    return `${c} - REF ${r}`;
  }
  if (c) {
    return c;
  }
  if (r) {
    return `Transferencia - REF ${r}`;
  }
  return 'Transferencia';
}

/**
 * Valida el concepto contra el Apéndice B y la longitud máxima de 40.
 * No convierte el texto a mayúsculas ni le quita acentos.
 */
export function validateConcept(concept: string): { ok: boolean; invalidChar?: string } {
  const c = (concept || '').trim().replace(/\s+/g, ' ');
  if (c.length > CONCEPT_MAX_LENGTH) {
    return { ok: false };
  }
  if (!CONCEPT_PATTERN.test(c)) {
    const match = c.match(/[^ !"#$%&'()*+,\-.\/0-9:;?@A-Z\\_a-záéíóúñÑ¿¡]/);
    return { ok: false, invalidChar: match ? match[0] : undefined };
  }
  return { ok: true };
}

/**
 * Valida la referencia: de 1 a 7 dígitos, solo números, opcional (vacío = válido).
 * Se guarda como texto para conservar ceros a la izquierda.
 */
export function validateReference(reference: string): { ok: boolean } {
  const r = (reference || '').trim();
  if (!r) {
    return { ok: true };
  }
  return { ok: /^[0-9]{1,7}$/.test(r) };
}

/**
 * Construye el cuerpo exacto de POST /self/accounttransfers.
 * Nunca incluye type, channel, note ni alias: type va en la query string.
 */
export function buildTransferRequest(
  from: { accountId: number; accountType: { id: number }; officeId: number; clientId: number },
  to: { accountId: number; accountType: { id: number }; officeId: number; clientId: number },
  amount: number,
  concept: string,
  reference: string,
  today: string
): TransferRequestBody {
  return {
    fromOfficeId: from.officeId,
    fromClientId: from.clientId,
    fromAccountId: from.accountId,
    fromAccountType: from.accountType.id,
    toOfficeId: to.officeId,
    toClientId: to.clientId,
    toAccountId: to.accountId,
    toAccountType: to.accountType.id,
    transferAmount: amount,
    transferDate: today,
    transferDescription: buildTransferDescription(concept, reference),
    dateFormat: 'dd MMMM yyyy',
    locale: 'en'
  };
}

/**
 * Forma del error HTTP devuelto por el plugin para mapear la causa de rechazo.
 */
interface TransferError {
  error?: {
    errors?: Array<{ userMessageGlobalisationCode?: string; parameterName?: string }>;
  };
  status?: number;
  name?: string;
}

/**
 * Cuerpo exacto de POST /self/accounttransfers.
 */
interface TransferRequestBody {
  fromOfficeId: number;
  fromClientId: number;
  fromAccountId: number;
  fromAccountType: number;
  toOfficeId: number;
  toClientId: number;
  toAccountId: number;
  toAccountType: number;
  transferAmount: number;
  transferDate: string;
  transferDescription: string;
  dateFormat: string;
  locale: string;
}

/**
 * Mapea el código de error del servidor a la causa que ve el usuario (tabla 2.5).
 * Nunca muestra el cuerpo crudo del servidor.
 */
export function transferRejectionCause(err: TransferError): string {
  const code = err?.error?.errors?.[0]?.userMessageGlobalisationCode || '';

  if (code === 'error.msg.beneficiary.transfer.amount.limit.for.beneficiary.exceeded') {
    return 'The amount is over the limit you set for this beneficiary. You can change it in the beneficiary.';
  }
  if (code?.startsWith('error.msg.beneficiary.daily.tpt.transfer.limit.for.fromaccountid.')) {
    return 'You went over the daily limit of transfers to other people for this account.';
  }
  if (code?.startsWith('error.msg.beneficiary.invalid.account.details.with.officeName.')) {
    return 'The destination account is not valid.';
  }
  if (code?.startsWith('error.msg.beneficiary.invalid.beneficiary.id.')) {
    return 'The beneficiary no longer exists. Refresh your list.';
  }
  if (code === 'error.msg.selfservice.transaction.authorization.required') {
    return 'This transfer needs your transaction PIN. Try again.';
  }
  if (code === 'error.msg.selfservice.transaction.authorization.additional.factor.required') {
    return 'This transfer also needs a verification code. Try again.';
  }
  if (code === 'error.msg.selfservice.transaction.authorization.operation.mismatch') {
    return 'The transfer changed after you authorized it. Check it and try again.';
  }
  if (code === 'error.msg.selfservice.transaction.authorization.expired'
      || code === 'error.msg.selfservice.transaction.authorization.consumed'
      || code === 'error.msg.selfservice.transaction.authorization.invalid') {
    return 'The authorization with your PIN expired or was already used. Try again.';
  }
  if (code === 'validation.msg.transferapproval.approvalId.dual.approval.required') {
    return 'This transfer needs a second authorization and cannot be completed in the app.';
  }
  if (code === 'error.msg.savingsaccount.transaction.insufficient.account.balance') {
    return 'There is not enough balance in the source account.';
  }
  if (
    code === 'error.msg.savings.account.transaction.max.amount.overcome' ||
    code === 'error.msg.savings.account.transaction.max.amount.operation' ||
    code === 'error.msg.savings.account.transaction.max.number.overcome'
  ) {
    return 'You went over your transfer limit. Check your limits in Settings.';
  }
  if (code?.startsWith('error.msg.selfservice.stepup.')) {
    return 'Authorization error. Try again.';
  }
  if (code?.startsWith('validation.msg.')) {
    return 'We could not process the transfer. Check the details.';
  }
  if (err?.status === 0 || err?.status === 504 || err?.name === 'TimeoutError') {
    return 'We could not confirm your transfer. Check your movements before you try again.';
  }
  return 'We could not process the transfer. Try again later.';
}

/**
 * Valida una CLABE de 18 dígitos según el algoritmo del Manual de Operación del SPEI 5.3.4 §6.15:
 * pesos 3, 7, 1 repetidos sobre los primeros 17 dígitos; verificador = (10 − suma mod 10) mod 10.
 */
export function validateClabe(clabe: string): { ok: boolean; invalidChar?: string } {
  const c = (clabe || '').replace(/[\s-]/g, '');
  if (c.length !== 18) {
    return { ok: false };
  }
  if (!/^[0-9]{18}$/.test(c)) {
    const match = c.match(/[^0-9]/);
    return { ok: false, invalidChar: match ? match[0] : undefined };
  }
  const weights = [3, 7, 1];
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += parseInt(c[i], 10) * weights[i % 3];
  }
  const expectedCheckDigit = (10 - (sum % 10)) % 10;
  const actualCheckDigit = parseInt(c[17], 10);
  if (expectedCheckDigit !== actualCheckDigit) {
    return { ok: false, invalidChar: c[17] };
  }
  return { ok: true };
}

/**
 * Enmascara el nombre del beneficiario para notificación y comprobante (BX-G11, V.D.1):
 * primera palabra completa y las demás con su inicial más asteriscos, conservando la longitud.
 * Ejemplo: "JUAN PÉREZ LÓPEZ" → "JUAN P**** L****"
 */
export function maskName(name: string): string {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return '';
  }
  if (words.length === 1) {
    return words[0];
  }
  return words.map((w, i) => (i === 0 ? w : w.charAt(0) + '*'.repeat(w.length - 1))).join(' ');
}

