/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ENDPOINTS } from '@globals/endpoints';
import { ActivityService } from './activity.service';

describe('ActivityService', () => {
  let service: ActivityService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ActivityService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks for the first 20 entries of every type, without any user id', () => {
    service.list().subscribe();
    const req = http.expectOne(r => r.url === ENDPOINTS.selfActivity);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.toString()).toBe('limit=20&offset=0');
    req.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('filters by type and moves by offset', () => {
    service.list(['LOGIN', 'LOGOUT'], 40).subscribe();
    const req = http.expectOne(r => r.url === ENDPOINTS.selfActivity);
    expect(req.request.params.get('type')).toBe('LOGIN,LOGOUT');
    expect(req.request.params.get('offset')).toBe('40');
    req.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  const refused = { status: 400, statusText: 'Bad Request' };
  const unsupported = {
    userMessageGlobalisationCode: 'validation.msg.validation.errors.exist',
    errors: [{ userMessageGlobalisationCode: 'validation.msg.activity.type.unsupported', parameterName: 'type' }]
  };
  const next = () => http.expectOne(r => r.url === ENDPOINTS.selfActivity);

  it('a server without the PIN types: asks again without them and remembers it', () => {
    const totals: number[] = [];
    service.list(['PASSWORD_CHANGED', 'TRANSACTION_PIN_CHANGED'], 20).subscribe(page => totals.push(page.total));
    const first = next();
    expect(first.request.params.get('type')).toBe('PASSWORD_CHANGED,TRANSACTION_PIN_CHANGED');
    first.flush(unsupported, refused);
    const second = next();
    expect(second.request.params.get('type')).toBe('PASSWORD_CHANGED');
    expect(second.request.params.get('offset')).toBe('20');
    second.flush({ totalFilteredRecords: 3, pageItems: [] });
    expect(totals).toEqual([3]);

    service.list(['PASSWORD_CHANGED', 'TRANSACTION_PIN_CHANGED']).subscribe();
    const third = next();
    expect(third.request.params.get('type')).toBe('PASSWORD_CHANGED');
    third.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('a server with the PIN types but not the ones of the transaction profile: only leaves the last ones out', () => {
    service.list(['LOGIN_FAILED', 'TRANSACTION_PIN_FAILED', 'TRANSACTION_PROFILE_REJECTED']).subscribe();
    next().flush(unsupported, refused);
    const second = next();
    expect(second.request.params.get('type')).toBe('LOGIN_FAILED,TRANSACTION_PIN_FAILED');
    second.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('a server without any of them: leaves out one group and then the other', () => {
    service.list(['LOGIN_FAILED', 'TRANSACTION_PIN_FAILED', 'TRANSACTION_PROFILE_REJECTED']).subscribe();
    next().flush(unsupported, refused);
    next().flush(unsupported, refused);
    const third = next();
    expect(third.request.params.get('type')).toBe('LOGIN_FAILED');
    third.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('any other error reaches the page and is not repeated', () => {
    let errors = 0;
    const failed = { error: () => errors++ };
    service.list(['TRANSACTION_PIN_CHANGED']).subscribe(failed);
    next().flush({}, { status: 500, statusText: 'Server Error' });
    service.list(['LOGIN']).subscribe(failed);
    next().flush(unsupported, refused);
    expect(errors).toBe(2);
  });
});
