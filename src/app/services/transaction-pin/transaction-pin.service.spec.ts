/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { TransactionPinService } from './transaction-pin.service';
import { ENDPOINTS } from '@globals/endpoints';
import { of } from 'rxjs';

describe('TransactionPinService', () => {
  let http: any;
  let service: TransactionPinService;

  beforeEach(() => {
    http = { get: jasmine.createSpy('get').and.returnValue(of({})), post: jasmine.createSpy('post').and.returnValue(of({ status: 'ACTIVE' })) };
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: http }] });
    service = TestBed.inject(TransactionPinService);
  });

  it('consulta el estado', async () => {
    await service.getStatus();
    expect(http.get.calls.mostRecent().args[0]).toBe(ENDPOINTS.transactionPinStatus);
  });

  it('el NIP viaja solo en el cuerpo y el stepUpToken en X-Step-Up-Token', async () => {
    await service.enroll('284719', '284719', 'fake-pass', 'grant-1');
    const [url, body, options] = http.post.calls.mostRecent().args;
    expect(url).toBe(ENDPOINTS.transactionPinEnroll);
    expect(url).not.toContain('284719');
    expect(url).not.toContain('fake-pass');
    expect(body).toEqual({ pin: '284719', confirmPin: '284719', password: 'fake-pass' });
    expect(options.headers['X-Step-Up-Token']).toBe('grant-1');
  });

  it('cambio y recuperación usan sus endpoints', async () => {
    await service.change('284719', '530926', '530926', 'fake-pass', 'g');
    expect(http.post.calls.mostRecent().args[0]).toBe(ENDPOINTS.transactionPinChange);
    expect(http.post.calls.mostRecent().args[1]).toEqual({ currentPin: '284719', newPin: '530926', confirmPin: '530926', password: 'fake-pass' });
    await service.resetConfirm('530926', '530926', 'g');
    expect(http.post.calls.mostRecent().args[0]).toBe(ENDPOINTS.transactionPinResetConfirm);
    expect(http.post.calls.mostRecent().args[1]).toEqual({ newPin: '530926', confirmPin: '530926' });
  });

  it('autorización: challenge de la operación, NIP en el cuerpo y factor adicional con X-Step-Up-Token', async () => {
    const payload = { fromAccountId: 1, fromAccountType: 2, toAccountId: 3, toAccountType: 2, transferAmount: 100 };
    await service.createAuthorization('TPT_TRANSFER', payload);
    expect(http.post.calls.mostRecent().args[0]).toBe(ENDPOINTS.transactionAuthorizationChallenges);
    expect(http.post.calls.mostRecent().args[1]).toEqual({ operationType: 'TPT_TRANSFER', payload });

    await service.verifyAuthorization('ch/1', '284719');
    expect(http.post.calls.mostRecent().args[0]).toBe(ENDPOINTS.transactionAuthorizationVerify('ch/1'));
    expect(http.post.calls.mostRecent().args[0]).toContain('ch%2F1');
    expect(http.post.calls.mostRecent().args[1]).toEqual({ pin: '284719' });

    await service.completeAdditionalFactor('ch-1', 'otp-grant');
    const [url, body, options] = http.post.calls.mostRecent().args;
    expect(url).toBe(ENDPOINTS.transactionAuthorizationAdditionalFactor('ch-1'));
    expect(body).toBeNull();
    expect(options.headers['X-Step-Up-Token']).toBe('otp-grant');
  });
});
