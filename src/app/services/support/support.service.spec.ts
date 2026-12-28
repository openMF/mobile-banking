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
import { SupportService } from './support.service';

describe('SupportService', () => {
  let service: SupportService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: LanguageService, useValue: { current: 'es' } }]
    });
    service = TestBed.inject(SupportService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks which areas receive messages', () => {
    let keys: string[] = [];
    service.options().subscribe(options => keys = options.topics.map(t => t.key));
    http.expectOne(r => r.method === 'GET' && r.url.endsWith('/self/support/topics') && r.params.get('locale') === 'es')
      .flush({ enabled: true, topics: [{ key: 'ARCO' }], replyTo: null });
    expect(keys).toEqual(['ARCO']);
  });

  it('sends only the area and the text: the server knows the mailbox and the person', () => {
    let folio = '';
    service.send({ requestId: 'id-000001', topic: 'UNE', subject: 'Cargo', message: 'No lo reconozco' }).subscribe(f => folio = f);
    const request = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/self/support/requests'));
    expect(request.request.body).toEqual({
      requestId: 'id-000001', topic: 'UNE', subject: 'Cargo', message: 'No lo reconozco', channel: 'MOBILE', locale: 'es'
    });
    request.flush({ folio: 'UNE-20261224-7K3M9Q' }, { status: 201, statusText: 'Created' });
    expect(folio).toBe('UNE-20261224-7K3M9Q');
  });
});
