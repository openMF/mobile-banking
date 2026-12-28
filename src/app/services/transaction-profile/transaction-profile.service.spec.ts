/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from '@services/language/language.service';
import { emptyProfile } from './transaction-profile';
import { TransactionProfileService } from './transaction-profile.service';

describe('TransactionProfileService', () => {
  let service: TransactionProfileService;
  let http: HttpTestingController;
  const update = { requestId: 'req-00001', values: { ...emptyProfile(), incomeAmount: 5 }, declarationVersion: '2026-12' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: LanguageService, useValue: { current: 'es' } }]
    });
    service = TestBed.inject(TransactionProfileService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends the update once authorized with the PIN', () => {
    let folio = '';
    service.update(update, { kind: 'PIN', token: 'fake-grant' }).subscribe(change => folio = change.folio);
    const request = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/self/transaction-profile'));
    expect(request.request.headers.get('X-Transaction-Authorization')).toBe('fake-grant');
    expect(request.request.headers.has('X-Step-Up-Token')).toBeFalse();
    expect(request.request.body.incomeAmount).toBe(5);
    expect(request.request.body.channel).toBe('MOBILE');
    expect(request.request.body.declarationAccepted).toBeTrue();
    request.flush({ folio: 'PRF-1', status: 'APPLIED', channel: 'MOBILE', createdAt: '2026-12-24T06:49:10' });
    expect(folio).toBe('PRF-1');
  });

  it('uses the other header with a code, and does not take a strange answer as done', () => {
    let failed = false;
    service.update(update, { kind: 'CODE', token: 'fake-grant' }).subscribe({ error: () => failed = true });
    const request = http.expectOne(r => r.method === 'PUT');
    expect(request.request.headers.get('X-Step-Up-Token')).toBe('fake-grant');
    request.flush({});
    expect(failed).toBeTrue();
  });

  it('asks for the profile in the language of the app and for the history by pages', () => {
    service.get().subscribe();
    http.expectOne(r => r.params.get('locale') === 'es').flush({ enabled: false });
    service.history(20).subscribe();
    service.activities('cría').subscribe();
    http.expectOne(r => r.url.endsWith('/self/transaction-profile/activities') && r.params.get('q') === 'cría').flush({ items: [] });
    http.expectOne(r => r.url.endsWith('/self/transaction-profile/history') && r.params.get('offset') === '20' && r.params.get('locale') === 'es').flush({ items: [], hasMore: false });
  });
});
