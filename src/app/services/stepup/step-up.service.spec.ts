/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { StepUpService } from './step-up.service';
import { ENDPOINTS } from '@globals/endpoints';

describe('StepUpService', () => {
  let service: StepUpService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [StepUpService]
    });
    service = TestBed.inject(StepUpService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('getConfig: GET /self/stepup/config', async () => {
    const promise = service.getConfig();
    const req = http.expectOne(ENDPOINTS.stepupConfig);
    expect(req.request.method).toBe('GET');
    req.flush({ enabled: false, protectedActions: ['TPT_TRANSFER', 'CONFIRM_TRANSFER', 'CHANGE_PASSWORD'] });
    const result = await promise;
    expect(result.enabled).toBe(false);
  });

  it('startChallenge: POST /self/stepup/challenges', async () => {
    const promise = service.startChallenge('TPT_TRANSFER', { fromAccountId: 10, fromAccountType: 2, toAccountId: 31, toAccountType: 2, transferAmount: 100 }, 'SMS');
    const req = http.expectOne(ENDPOINTS.stepupChallenges);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      action: 'TPT_TRANSFER',
      channel: 'SMS',
      payload: { fromAccountId: 10, fromAccountType: 2, toAccountId: 31, toAccountType: 2, transferAmount: 100 }
    });
    req.flush({ challengeId: 'ch-123', action: 'TPT_TRANSFER', channel: 'SMS', maskedDestination: '•••• 1234', expiresAt: '2026-12-06T12:00:00Z', attemptsRemaining: 5, resendAvailableAt: '2026-12-06T12:01:00Z', resendsRemaining: 2 });
    const result = await promise;
    expect(result.challengeId).toBe('ch-123');
  });

  it('verify: POST /self/stepup/challenges/{id}/verify', async () => {
    const promise = service.verify('ch-123', '123456');
    const req = http.expectOne(`${ENDPOINTS.stepupVerify('ch-123')}`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ otp: '123456' });
    req.flush({ stepUpToken: 'step-up-token-xyz', action: 'TPT_TRANSFER', expiresAt: '2026-12-06T12:02:00Z' });
    const result = await promise;
    expect(result.stepUpToken).toBe('step-up-token-xyz');
  });

  it('resend: POST /self/stepup/challenges/{id}/resend', async () => {
    const promise = service.resend('ch-123');
    const req = http.expectOne(ENDPOINTS.stepupResend('ch-123'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({ challengeId: 'ch-123', action: 'TPT_TRANSFER', channel: 'SMS', maskedDestination: '•••• 1234', expiresAt: '2026-12-06T12:05:00Z', attemptsRemaining: 5, resendAvailableAt: '2026-12-06T12:06:00Z', resendsRemaining: 1 });
    const result = await promise;
    expect(result.challengeId).toBe('ch-123');
  });

  it('secondFactorUdisThreshold: 1,500 UDIS', () => {
    expect(service.secondFactorUdisThreshold).toBe(1500);
  });

  it('udiValueJan1: from environment', () => {
    expect(service.udiValueJan1).toBe(8.964665);
  });

  it('maxAmountWithoutSecondFactor: 1,500 × UDI', () => {
    expect(service.maxAmountWithoutSecondFactor).toBeCloseTo(13446.9975);
  });

  it('maxAmountWithoutSecondFactor: 0 when UDI missing', () => {
    spyOnProperty(service, 'udiValueJan1', 'get').and.returnValue(0);
    expect(service.maxAmountWithoutSecondFactor).toBe(0);
  });
});
