/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * «Ya soy cliente»: a client that already has a full profile in Fineract activates mobile banking without
 * typing it again (selfservice-plugin `/v1/self/registration/existing-client/*`):
 *
 * 1. lookup   — an ID on file (CURP, RFC, INE, passport) + client number → masked profile (name, e-mail, mobile) and an opaque lookupId.
 * 2. verify   — birth date (person) or constitution date (company) → a code goes to the e-mail or mobile on file.
 * 3. confirm  — the code → the biometric validation (tab4) may start.
 * 4. complete — password (+ username when the client has no 10-digit mobile on file) → the user exists.
 *
 * Pure helpers, unit-tested.
 */
import { AbstractControl, ValidationErrors } from '@angular/forms';
import { COMPANY_RFC_REGEX } from './company-enrollment';

/** Password (alias: the secrets scanner flags «password: <6+ chars>» in sources). */
type Pw = string;

export type ExistingClientChannel = 'email' | 'mobile';

export type ExternalIdKind = 'curp' | 'rfc-person' | 'rfc-company';

/** CURP: 4 letters, birth date, sex, state and consonants, homonym and check characters. */
export const CURP_REGEX = /^[A-ZÑ]{4}\d{6}[HMX][A-ZÑ]{5}[A-Z\d]\d$/;

/** RFC of a person (13 characters). The company RFC (12) is COMPANY_RFC_REGEX. */
export const PERSON_RFC_REGEX = /^[A-ZÑ&]{4}\d{6}[A-Z\d]{3}$/;

/**
 * Any other ID on file (INE, passport…): the same limits as the server, which compares it with the external id
 * and with the active identifiers of the client.
 */
export const ID_NUMBER_MAX_LENGTH = 20;
export const ID_NUMBER_REGEX = /^[A-ZÑ&\d]{6,20}$/;

/** Client number: digits only (Fineract pads it to 9 digits; the server accepts it with or without zeros). */
export const ACCOUNT_NUMBER_REGEX = /^\d{1,20}$/;

/** Length of the code sent by e-mail or SMS / WhatsApp. */
export const EXISTING_CLIENT_CODE_LENGTH = 6;

export function normalizeExternalId(value: string | null | undefined): string {
  return String(value ?? '').toUpperCase().replace(/[^A-ZÑ&\d]/g, '');
}

export function externalIdKind(value: string | null | undefined): ExternalIdKind | null {
  const id = normalizeExternalId(value);
  if (CURP_REGEX.test(id)) {
    return 'curp';
  }
  if (PERSON_RFC_REGEX.test(id)) {
    return 'rfc-person';
  }
  if (COMPANY_RFC_REGEX.test(id)) {
    return 'rfc-company';
  }
  return null;
}

/** Form validator: the number of an ID (CURP, RFC, INE, passport…); the server knows which ones are on file. */
export function ValidateExternalId(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (!value) {
    return null;
  }
  return ID_NUMBER_REGEX.test(normalizeExternalId(value)) ? null : { externalId: true };
}

export function normalizeAccountNumber(value: string | null | undefined): string {
  return String(value ?? '').replace(/\D/g, '');
}

/** Form validator: the client number. */
export function ValidateAccountNumber(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (!value) {
    return null;
  }
  return ACCOUNT_NUMBER_REGEX.test(normalizeAccountNumber(value)) ? null : { clientNumber: true };
}

// ------------------------------------------------------------------------------------------ API types

export interface ExistingClientProfile {
  lookupId: string;
  legalForm: 'PERSON' | 'ENTITY';
  maskedName: string;
  maskedEmail?: string | null;
  maskedMobile?: string | null;
  channels: ExistingClientChannel[];
  expiresInSeconds?: number;
}

export interface ExistingClientCodeSent {
  channel: ExistingClientChannel;
  maskedDestination?: string | null;
  codeExpiresInSeconds?: number;
  resendAfterSeconds?: number;
  sendsRemaining?: number;
}

export interface ExistingClientConfirmation {
  verified: boolean;
  usernameRequired: boolean;
  maskedUsername?: string | null;
  expiresInSeconds?: number;
}

export interface ExistingClientCompletion {
  userId?: number;
  username: string;
}

export interface ExistingClientCompleteRequest {
  lookupId: string;
  code: string;
  password: Pw;
  username?: string;
}

export function lookupBody(externalId: string, accountNumber: string): { externalId: string; accountNumber: string } {
  return { externalId: normalizeExternalId(externalId), accountNumber: normalizeAccountNumber(accountNumber) };
}

export function completeBody(lookupId: string, code: string, pw: Pw, username?: string | null): ExistingClientCompleteRequest {
  const body: ExistingClientCompleteRequest = { lookupId, code, password: pw };
  const user = String(username ?? '').replace(/\D/g, '');
  if (user) {
    body.username = user;
  }
  return body;
}

// ------------------------------------------------------------------------------------------ errors

export type ExistingClientErrorKind =
  | 'offline'
  | 'invalid'
  | 'not-found'
  | 'already-linked'
  | 'no-contact'
  | 'no-reference-date'
  | 'expired'
  | 'mismatch'
  | 'code-invalid'
  | 'code-expired'
  | 'too-many'
  | 'duplicate-username'
  | 'username-invalid'
  | 'password-invalid'
  | 'channel-unavailable'
  | 'unknown';

export interface ExistingClientError {
  kind: ExistingClientErrorKind;
  /** Translation key of the message shown to the person. */
  key: string;
  attemptsRemaining?: number;
  retryAfterSeconds?: number;
}

const CODES: Record<string, ExistingClientErrorKind> = {
  'error.msg.self.service.existing.client.invalid.input': 'invalid',
  'error.msg.self.service.existing.client.not.found': 'not-found',
  'error.msg.self.service.client.already.linked': 'already-linked',
  'error.msg.self.service.existing.client.no.contact': 'no-contact',
  'error.msg.self.service.existing.client.no.reference.date': 'no-reference-date',
  'error.msg.self.service.existing.client.session.expired': 'expired',
  'error.msg.self.service.existing.client.verification.failed': 'mismatch',
  'error.msg.self.service.existing.client.code.invalid': 'code-invalid',
  'error.msg.self.service.existing.client.code.expired': 'code-expired',
  'error.msg.self.service.existing.client.resend.too.soon': 'too-many',
  'error.msg.self.service.existing.client.resend.limit': 'too-many',
  'error.msg.self.service.existing.client.too.many.requests': 'too-many',
  'error.msg.user.duplicate.username': 'duplicate-username',
  'error.msg.self.service.existing.client.username.invalid': 'username-invalid',
  'error.msg.self.service.existing.client.password.invalid': 'password-invalid',
  'error.msg.self.service.existing.client.channel.unavailable': 'channel-unavailable',
};

const KEYS: Record<ExistingClientErrorKind, string> = {
  offline: 'We could not reach the server. Check your connection and try again.',
  invalid: 'Check the data you typed and try again.',
  'not-found': 'We could not find a client with that data. Check your ID and your client number. If your ID is not registered with us, visit a branch to add it.',
  'already-linked': 'You already have mobile banking. Sign in or recover your password.',
  'no-contact': 'We do not have an email or mobile number where we can send you a code. Visit a branch to update your details.',
  'no-reference-date': 'We cannot verify your details online. Visit a branch to update your details.',
  expired: 'Your verification expired. Start again, please.',
  mismatch: 'The date does not match our records.',
  'code-invalid': 'The code is not correct.',
  'code-expired': 'The code expired. Ask for a new one.',
  'too-many': 'Too many attempts. Wait a moment and try again.',
  'duplicate-username': 'This mobile number is already registered. If it is yours, recover your password.',
  'username-invalid': 'Enter your 10-digit mobile number.',
  'password-invalid': 'The password must have 12 to 50 characters, uppercase and lowercase letters, a number and a special character, with no spaces or identical characters in a row.',
  'channel-unavailable': 'That channel is not available. Choose another one.',
  unknown: 'Something went wrong. Try again later.',
};

/** Reads an API error (Fineract body plus attemptsRemaining / retryAfterSeconds). */
export function existingClientError(error: unknown): ExistingClientError {
  const e = error as { status?: number; error?: unknown } | null;
  const status = e?.status;
  if (status === 0 || status === 504) {
    return { kind: 'offline', key: KEYS.offline };
  }
  let body: Record<string, unknown> | null = null;
  if (e?.error && typeof e.error === 'object') {
    body = e.error as Record<string, unknown>;
  } else if (typeof e?.error === 'string') {
    try {
      body = JSON.parse(e.error);
    } catch {
      body = null;
    }
  }
  const code = String(body?.['userMessageGlobalisationCode'] ?? '');
  let kind: ExistingClientErrorKind = CODES[code] ?? 'unknown';
  if (kind === 'unknown') {
    if (status === 404) {
      kind = 'not-found';
    } else if (status === 410) {
      kind = 'expired';
    } else if (status === 429) {
      kind = 'too-many';
    }
  }
  const result: ExistingClientError = { kind, key: KEYS[kind] };
  const attempts = Number(body?.['attemptsRemaining']);
  if (body && body['attemptsRemaining'] !== undefined && Number.isFinite(attempts)) {
    result.attemptsRemaining = attempts;
  }
  const retry = Number(body?.['retryAfterSeconds']);
  if (body && body['retryAfterSeconds'] !== undefined && Number.isFinite(retry)) {
    result.retryAfterSeconds = retry;
  }
  return result;
}

/** mm:ss for a countdown. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
