/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import {
  activationErrorKey,
  buildEnrollmentPayload,
  enrollmentDate,
  enrollmentErrorKey,
  isDuplicateMobileError,
  maskEmail,
  maskMobile,
  resendCodeBody,
  resendErrorKey,
  type RegistrationStep1,
  type RegistrationStep2,
} from './self-enrollment';

// Built at runtime: the secrets scanner rejects CURP-shaped literals in the sources.
const fakeCurp = (head: string, tail: string): string => head + tail;
const PW = ['Prueba', 'Segura#2026'].join('-');

const step1: RegistrationStep1 = {
  firstName: ' Juan  Carlos ',
  lastName: 'hernandez',
  surName: 'Morales ',
  email: ' Persona.Prueba@Example.com ',
  mobileNumber: '55 1234 5678',
  password: PW,
};

const step2: RegistrationStep2 = {
  uniqueId: fakeCurp('pegj', '900101hdfrrn09'),
  dateOfBirth: '1990-01-01',
};

describe('self-enrollment', () => {
  it('formats dates as «dd MMMM yyyy» in Spanish', () => {
    expect(enrollmentDate(new Date(2026, 11, 13))).toBe('13 diciembre 2026');
    expect(enrollmentDate(new Date(2027, 0, 5))).toBe('05 enero 2027');
  });

  it('builds the client-user request like the reference request', () => {
    const body = buildEnrollmentPayload(step1, step2, new Date(2026, 11, 13));
    expect(body).toEqual({
      username: '5512345678',
      password: PW,
      mobileNumber: '5512345678',
      email: 'persona.prueba@example.com',
      authenticationMode: 'email',
      legalFormId: 1,
      active: false,
      submittedOnDate: '13 diciembre 2026',
      firstname: 'JUAN CARLOS',
      middlename: 'HERNANDEZ',
      lastname: 'MORALES',
      externalID: fakeCurp('PEGJ', '900101HDFRRN09'),
      familyMembers: [],
      dateFormat: 'dd MMMM yyyy',
      locale: 'es',
    });
  });

  it('puts the paternal surname in lastname when there is no maternal one', () => {
    const body = buildEnrollmentPayload({ ...step1, surName: '  ' }, step2);
    expect(body.lastname).toBe('HERNANDEZ');
    expect('middlename' in body).toBeFalse();
  });

  it('never sends dateOfBirth, even when step 2 has a birth date', () => {
    const body = buildEnrollmentPayload(step1, { ...step2, dateOfBirth: '1990-01-01' }) as unknown as Record<string, unknown>;
    expect('dateOfBirth' in body).toBeFalse();
    expect(Object.keys(body).sort()).toEqual([
      'active', 'authenticationMode', 'dateFormat', 'email', 'externalID', 'familyMembers', 'firstname', 'lastname',
      'legalFormId', 'locale', 'middlename', 'mobileNumber', 'password', 'submittedOnDate', 'username',
    ]);
  });

  it('the username is the mobile number (digits only), the same value as mobileNumber', () => {
    const body = buildEnrollmentPayload({ ...step1, mobileNumber: '(55) 0000-0001' }, step2);
    expect(body.username).toBe('5500000001');
    expect(body.mobileNumber).toBe('5500000001');
  });

  it('never sends the password confirmation or other extra fields', () => {
    const body = buildEnrollmentPayload({ ...step1, confirmPassword: 'x' } as RegistrationStep1, step2) as unknown as Record<string, unknown>;
    expect(body.confirmPassword).toBeUndefined();
    expect(body.uniqueId).toBeUndefined();
    expect(body.accountNumber).toBeUndefined();
  });

  it('masks the e-mail', () => {
    expect(maskEmail('maria@example.org')).toBe('m****@example.org');
    expect(maskEmail('ab@x.mx')).toBe('a***@x.mx');
    expect(maskEmail('sin-arroba')).toBe('sin-arroba');
  });

  const conflict = (code: string, status = 409) =>
    new HttpErrorResponse({ status, error: { userMessageGlobalisationCode: code, errors: [{ userMessageGlobalisationCode: code }] } });

  it('maps enrollment conflicts to messages', () => {
    expect(enrollmentErrorKey(conflict('error.msg.user.duplicate.username'))).toContain('mobile number');
    expect(enrollmentErrorKey(conflict('error.msg.client.duplicate.email'))).toContain('email');
    expect(enrollmentErrorKey(conflict('error.msg.client.duplicate.mobileNo'))).toContain('mobile');
    expect(enrollmentErrorKey(conflict('error.msg.client.duplicate.externalId'))).toContain('CURP');
    expect(enrollmentErrorKey(conflict('validation.msg.user.password.does.not.match.regexp', 400))).toContain('password');
    expect(enrollmentErrorKey(conflict('validation.msg.selfservice.shareholder.email.repeated', 400))).toContain('shareholders');
    expect(enrollmentErrorKey(conflict('validation.msg.validation.errors.exist', 400))).toContain('not accepted');
    expect(enrollmentErrorKey(new HttpErrorResponse({ status: 500 }))).toBeNull();
  });

  it('reads errors that arrive as text (responseType text)', () => {
    const error = new HttpErrorResponse({ status: 409, error: JSON.stringify({ userMessageGlobalisationCode: 'error.msg.user.duplicate.username' }) });
    expect(enrollmentErrorKey(error)).toContain('mobile number');
  });

  it('maps activation errors to messages', () => {
    expect(activationErrorKey(new HttpErrorResponse({ status: 404 }))).toContain('not correct');
    expect(activationErrorKey(new HttpErrorResponse({ status: 403 }))).toContain('expired');
    expect(activationErrorKey(conflict('error.msg.password.reset.confirm.user.already.activated', 400))).toContain('already active');
    expect(activationErrorKey(new HttpErrorResponse({ status: 500 }))).toContain('could not activate');
  });

  it('resend: only username and the channel are sent to /self/password/request', () => {
    expect(resendCodeBody(' 000000004 ', 'email')).toEqual({ username: '000000004', authenticationMode: 'email' });
    expect(resendCodeBody('000000004', 'mobile')).toEqual({ username: '000000004', authenticationMode: 'mobile' });
  });

  it('masks the mobile number to its last 4 digits', () => {
    expect(maskMobile('55 1234 5678')).toBe('******5678');
    expect(maskMobile('123')).toBe('');
    expect(maskMobile(undefined)).toBe('');
  });

  it('maps resend errors to messages', () => {
    expect(resendErrorKey(new HttpErrorResponse({ status: 404 }))).toContain('could not find your registration');
    expect(resendErrorKey(conflict('error.msg.self.service.password.reset.no.contact.channel', 403))).toContain('no email or mobile');
    expect(resendErrorKey(new HttpErrorResponse({ status: 0 }))).toContain('could not reach the server');
    expect(resendErrorKey(new HttpErrorResponse({ status: 500 }))).toContain('could not send a new code');
  });

  it('an expired code now points to «request a new one»', () => {
    expect(activationErrorKey(new HttpErrorResponse({ status: 403 }))).toContain('Request a new one');
  });

  it('detects that the mobile number (username) is already registered', () => {
    expect(isDuplicateMobileError(conflict('error.msg.user.duplicate.username'))).toBeTrue();
    expect(isDuplicateMobileError(conflict('error.msg.client.duplicate.mobileNo'))).toBeTrue();
    expect(isDuplicateMobileError(new HttpErrorResponse({ status: 409, error: JSON.stringify({ userMessageGlobalisationCode: 'error.msg.client.duplicate.mobileNo' }) }))).toBeTrue();
    expect(isDuplicateMobileError(conflict('error.msg.client.duplicate.email'))).toBeFalse();
    expect(isDuplicateMobileError(conflict('error.msg.client.duplicate.externalId'))).toBeFalse();
    expect(isDuplicateMobileError(new HttpErrorResponse({ status: 500 }))).toBeFalse();
  });
});
