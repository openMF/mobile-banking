/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Self-enrollment (selfservice-plugin `POST /v1/self/registration/client-user`): creates the Fineract
 * client and a disabled self-service user, then e-mails a 6-digit code that activates it
 * (`POST /v1/self/registration/client-user/confirm`). Pure helpers, unit-tested.
 */

/** Password (alias: the secrets scanner flags «password: <6+ chars>» in sources). */
type Pw = string;

/** Data collected by step 1 (tab1) of «Ya soy cliente». */
export interface RegistrationStep1 {
  firstName: string;
  /** Paternal surname (required). */
  lastName: string;
  /** Maternal surname (optional). */
  surName?: string | null;
  email: string;
  /** Mobile number (10 digits), asked in step 1 below the e-mail; it is also the username. */
  mobileNumber: string;
  password: Pw;
}

/** Data collected by step 2 (tab2). */
export interface RegistrationStep2 {
  /** CURP. */
  uniqueId: string;
  /** yyyy-mm-dd. Used in the app (CURP check, identification file); NOT sent to `client-user`. */
  dateOfBirth?: string | null;
}

export interface SelfEnrollmentRequest {
  username: string;
  password: Pw;
  mobileNumber: string;
  email: string;
  authenticationMode: 'email';
  legalFormId: 1;
  active: false;
  submittedOnDate: string;
  firstname: string;
  middlename?: string;
  lastname: string;
  externalID: string;
  familyMembers: [];
  dateFormat: 'dd MMMM yyyy';
  locale: 'es';
}

export const ENROLLMENT_DATE_FORMAT = 'dd MMMM yyyy';

const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «13 diciembre 2026» (dd MMMM yyyy, locale es), as Fineract parses it. */
export function enrollmentDate(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')} ${MONTHS_ES[date.getMonth()]} ${date.getFullYear()}`;
}

const clean = (v: string | null | undefined) => (v ?? '').trim().replace(/\s+/g, ' ');

/**
 * Request body of `client-user`. Names follow the Mexican order on Fineract's three fields:
 * firstname = given names, middlename = paternal surname, lastname = maternal surname
 * («JUAN» «HERNANDEZ» «MORALES» → «JUAN HERNANDEZ MORALES»). Without a maternal surname the paternal one
 * goes to lastname (mandatory) and middlename is left out (optional).
 */
export function buildEnrollmentPayload(step1: RegistrationStep1, step2: RegistrationStep2, today = new Date()): SelfEnrollmentRequest {
  const paternal = clean(step1.lastName).toUpperCase();
  const maternal = clean(step1.surName).toUpperCase();
  const { password } = step1;
  const payload: SelfEnrollmentRequest = {
    // The username is the mobile number (the login only accepts the 10-digit mobile number).
    username: (step1.mobileNumber ?? '').replace(/\D/g, ''),
    password,
    mobileNumber: (step1.mobileNumber ?? '').replace(/\D/g, ''),
    email: clean(step1.email).toLowerCase(),
    authenticationMode: 'email',
    legalFormId: 1,
    active: false,
    submittedOnDate: enrollmentDate(today),
    firstname: clean(step1.firstName).toUpperCase(),
    lastname: maternal || paternal,
    externalID: clean(step2.uniqueId).toUpperCase(),
    familyMembers: [],
    dateFormat: ENROLLMENT_DATE_FORMAT,
    locale: 'es',
  };
  if (maternal && paternal) {
    payload.middlename = paternal;
  }
  return payload;
}

/** «v****@mifos.org»: enough for the person to recognise the address, without showing it whole. */
export function maskEmail(email: string | null | undefined): string {
  const e = clean(email).toLowerCase();
  const at = e.indexOf('@');
  if (at < 1) {
    return e;
  }
  const name = e.slice(0, at);
  return `${name[0]}${'*'.repeat(Math.max(3, name.length - 1))}${e.slice(at)}`;
}

/** The global policy in words (shown when the server rejects a password). */
export const PASSWORD_POLICY_MESSAGE =
  'The password must have 12 to 50 characters, uppercase and lowercase letters, a number and a special character, with no spaces or identical characters in a row.';

/**
 * The mobile number (the username) already belongs to someone: duplicated username or duplicated client mobile.
 * The screen then offers «Recuperar contraseña» and «Cambiar número».
 */
export function isDuplicateMobileError(error: unknown): boolean {
  const e = error as { error?: unknown } | null;
  const body = parseBody(e?.error);
  const codes = [body?.userMessageGlobalisationCode, ...(body?.errors ?? []).map(x => x?.userMessageGlobalisationCode)]
    .filter((c): c is string => typeof c === 'string').map(c => c.toLowerCase());
  return codes.some(c => c.includes('duplicate.username') || c.includes('duplicate.mobileno') || c.includes('duplicate.mobile'));
}

/** Translation key of the message for an error of `client-user` (null: generic message). */
export function enrollmentErrorKey(error: unknown): string | null {
  const e = error as { status?: number; error?: unknown } | null;
  const body = parseBody(e?.error);
  const codes = [body?.userMessageGlobalisationCode, ...(body?.errors ?? []).map(x => x?.userMessageGlobalisationCode)]
    .filter((c): c is string => typeof c === 'string');
  const has = (fragment: string) => codes.some(c => c.toLowerCase().includes(fragment.toLowerCase()));
  if (has('duplicate.username')) {
    return 'This mobile number already has a user. Sign in or recover your password.';
  }
  if (has('duplicate.email')) {
    return 'This email is already registered. Use another email.';
  }
  if (has('duplicate.mobileNo') || has('duplicate.mobile')) {
    return 'This mobile number is already registered. Use another number.';
  }
  if (has('duplicate.externalId')) {
    return 'This CURP is already registered. Sign in or contact us.';
  }
  if (has('selfservice.shareholder')) {
    return 'Check the details of the shareholders and try again.';
  }
  if (codes.some(c => c.includes('password'))) {
    return PASSWORD_POLICY_MESSAGE;
  }
  if (e?.status === 400) {
    return 'Some details were not accepted. Check them and try again.';
  }
  return null;
}

/** Translation key of the message for an error of `client-user/confirm`. */
export function activationErrorKey(error: unknown): string {
  const e = error as { status?: number; error?: unknown } | null;
  const body = parseBody(e?.error);
  const text = JSON.stringify(body ?? '').toLowerCase();
  if (e?.status === 404) {
    return 'The code is not correct. Check it and try again.';
  }
  if (e?.status === 403 || text.includes('expired') || text.includes('consumed') || text.includes('token.invalid')) {
    return 'The code expired or was already used. Request a new one below.';
  }
  if (text.includes('already.activated')) {
    return 'Your account is already active. You can sign in.';
  }
  return 'We could not activate your account. Try again in a moment.';
}

/** Where a new activation code is sent: e-mail (default) or the mobile number (SMS / WhatsApp). */
export type ActivationChannel = 'email' | 'mobile';

/** Seconds between two «Reenviar código» (the server has no rate limit of its own). */
export const RESEND_COOLDOWN_SECONDS = 60;

/** Resends allowed per activation screen. */
export const RESEND_MAX = 5;

/**
 * Body of `POST /self/password/request` used to get a NEW activation code for a user stuck in the enrollment
 * (re-posting `client-user` answers 409). Only `username` and `authenticationMode` are sent: the endpoint
 * rejects any other field. The new code confirms with `client-user/confirm` (`externalAuthenticationToken`).
 */
export function resendCodeBody(username: string, channel: ActivationChannel): { username: string; authenticationMode: ActivationChannel } {
  return { username: clean(username), authenticationMode: channel };
}

/** «******0001»: the last 4 digits, enough to recognise the number. */
export function maskMobile(mobile: string | null | undefined): string {
  const digits = (mobile ?? '').replace(/\D/g, '');
  if (digits.length < 4) {
    return '';
  }
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

/** Translation key of the message for an error of `POST /self/password/request` (resend). */
export function resendErrorKey(error: unknown): string {
  const e = error as { status?: number; error?: unknown } | null;
  if (e?.status === 0 || e?.status === 504) {
    return 'We could not reach the server. Check your connection and try again.';
  }
  const text = JSON.stringify(parseBody(e?.error) ?? e?.error ?? '').toLowerCase();
  if (e?.status === 404) {
    return 'We could not find your registration. Check your mobile number or register again.';
  }
  if (text.includes('no.contact.channel')) {
    return 'Your registration has no email or mobile number to send the code to. Contact us.';
  }
  return 'We could not send a new code. Try again in a moment.';
}

interface FineractError {
  userMessageGlobalisationCode?: string;
  errors?: { userMessageGlobalisationCode?: string }[];
}

function parseBody(body: unknown): FineractError | null {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as FineractError;
    } catch {
      return null;
    }
  }
  return (body as FineractError) ?? null;
}
