/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse, HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { AuthInterceptorService } from '@services/interceptors/auth-interceptor/auth-interceptor.service';
import {
  ValidateAccountNumber,
  ValidateExternalId,
  completeBody,
  existingClientError,
  externalIdKind,
  formatCountdown,
  lookupBody,
} from './existing-client';
import { ExistingClientService } from './existing-client.service';

/** Built at runtime: no CURP-shaped literal in the sources. */
const fakeCurp = (head: string, tail: string): string => head + tail;

const LOOKUP_ID = '0123456789abcdef0123456789abcdef';

function httpError(status: number, body: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body });
}

describe('existing-client helpers', () => {
  it('recognises CURP, person RFC and company RFC', () => {
    expect(externalIdKind(fakeCurp('pegj', '900101hdfrrn09'))).toBe('curp');
    expect(externalIdKind('PEGJ900101AB1')).toBe('rfc-person');
    expect(externalIdKind('ABC 010203-XY9')).toBe('rfc-company');
    expect(externalIdKind('12345')).toBeNull();
  });

  it('validates the fields of the lookup', () => {
    expect(ValidateExternalId(new FormControl('ABC010203XY9'))).toBeNull();
    expect(ValidateExternalId(new FormControl('g1234-5678'))).toBeNull(); // passport
    expect(ValidateExternalId(new FormControl('1234567890123'))).toBeNull(); // INE
    expect(ValidateExternalId(new FormControl('A-12-34'))).toEqual({ externalId: true });
    expect(ValidateExternalId(new FormControl('1'.repeat(21)))).toEqual({ externalId: true });
    expect(ValidateAccountNumber(new FormControl('000000042'))).toBeNull();
    expect(ValidateAccountNumber(new FormControl('12a'))).toBeNull(); // cleaned to digits while typing
    expect(ValidateAccountNumber(new FormControl('abc'))).toEqual({ clientNumber: true });
  });

  it('builds clean request bodies', () => {
    expect(lookupBody(' pegj-900101 ', '00 0042')).toEqual({ externalId: 'PEGJ900101', accountNumber: '000042' });
    const pw = 'x'.repeat(3);
    expect(completeBody(LOOKUP_ID, '123456', pw)).toEqual({ lookupId: LOOKUP_ID, code: '123456', password: pw });
    expect(completeBody(LOOKUP_ID, '123456', pw, '55 1234 5678').username).toBe('5512345678');
  });

  it('maps API errors with their extras', () => {
    const mismatch = existingClientError(httpError(403, {
      userMessageGlobalisationCode: 'error.msg.self.service.existing.client.verification.failed', attemptsRemaining: 1,
    }));
    expect(mismatch.kind).toBe('mismatch');
    expect(mismatch.attemptsRemaining).toBe(1);

    const wait = existingClientError(httpError(429, {
      userMessageGlobalisationCode: 'error.msg.self.service.existing.client.resend.too.soon', retryAfterSeconds: 40,
    }));
    expect(wait.kind).toBe('too-many');
    expect(wait.retryAfterSeconds).toBe(40);

    expect(existingClientError(httpError(404, null)).kind).toBe('not-found');
    expect(existingClientError(httpError(410, 'gone')).kind).toBe('expired');
    expect(existingClientError(httpError(0, null)).kind).toBe('offline');
    expect(existingClientError(httpError(409, {
      userMessageGlobalisationCode: 'error.msg.self.service.client.already.linked',
    })).kind).toBe('already-linked');
    expect(existingClientError(new Error('x')).kind).toBe('unknown');
  });

  it('formats the countdown', () => {
    expect(formatCountdown(65)).toBe('1:05');
    expect(formatCountdown(-3)).toBe('0:00');
  });

  it('sends the existing-client calls without Authorization (public routes)', () => {
    for (const action of ['lookup', 'verify', 'resend', 'confirm', 'complete']) {
      const req = new HttpRequest('POST', `https://example.test/1.0/movil/self/registration/existing-client/${action}`, {});
      expect(AuthInterceptorService.isPublicRoute(req)).toBeTrue();
    }
  });
});

describe('ExistingClientService', () => {
  let service: ExistingClientService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ExistingClientService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('runs lookup → verify → confirm → complete and keeps the state in memory', async () => {
    const curp = fakeCurp('PEGJ', '900101HDFRRN09');
    const lookup = service.lookup(curp.toLowerCase(), '42');
    const req1 = http.expectOne(r => r.url.endsWith('/self/registration/existing-client/lookup'));
    expect(req1.request.body).toEqual({ externalId: curp, accountNumber: '42' });
    req1.flush({ lookupId: LOOKUP_ID, legalForm: 'PERSON', maskedName: 'JU** PE***', maskedEmail: 'ju***@e***.com',
      maskedMobile: '******5678', channels: ['email', 'mobile'] });
    const profile = await lookup;
    expect(profile.maskedName).toBe('JU** PE***');
    expect(service.declaredCurp).toBe(curp);
    expect(service.verified).toBeFalse();

    const verify = service.verify('1990-01-01', 'mobile');
    const req2 = http.expectOne(r => r.url.endsWith('/existing-client/verify'));
    expect(req2.request.body).toEqual({ lookupId: LOOKUP_ID, birthDate: '1990-01-01', channel: 'mobile' });
    req2.flush({ channel: 'mobile', maskedDestination: '******5678', resendAfterSeconds: 60 });
    await verify;

    const confirm = service.confirm('123456');
    http.expectOne(r => r.url.endsWith('/existing-client/confirm')).flush({ verified: true, usernameRequired: false });
    await confirm;
    expect(service.verified).toBeTrue();
    expect(service.session?.referenceDate).toBe('1990-01-01');

    const pw = 'y'.repeat(3);
    const complete = service.complete(pw);
    const req4 = http.expectOne(r => r.url.endsWith('/existing-client/complete'));
    expect(req4.request.body).toEqual({ lookupId: LOOKUP_ID, code: '123456', password: pw });
    req4.flush({ userId: 9, username: '5512345678' });
    expect((await complete).username).toBe('5512345678');

    service.reset();
    expect(service.session).toBeNull();
  });

  it('finds a person by passport, with no declared CURP to compare', async () => {
    const lookup = service.lookup(' g1234-5678', '42');
    const req = http.expectOne(() => true);
    expect(req.request.body).toEqual({ externalId: 'G12345678', accountNumber: '42' });
    req.flush({ lookupId: LOOKUP_ID, legalForm: 'PERSON', maskedName: 'JU** PE***', channels: ['email'] });
    await lookup;
    expect(service.declaredCurp).toBeNull();
  });

  it('has no declared CURP for a company', async () => {
    const lookup = service.lookup('ABC010203XY9', '7');
    http.expectOne(() => true).flush({ lookupId: LOOKUP_ID, legalForm: 'ENTITY', maskedName: 'AC**', channels: ['email'] });
    await lookup;
    expect(service.isCompany).toBeTrue();
    expect(service.declaredCurp).toBeNull();
  });
});
