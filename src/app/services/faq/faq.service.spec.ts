/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { ENDPOINTS } from '@globals/endpoints';
import { LanguageService } from '@services/language/language.service';
import { FaqService } from './faq.service';

describe('FaqService', () => {
  let service: FaqService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LanguageService, useValue: { current: 'en' } }
      ]
    });
    service = TestBed.inject(FaqService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks for the MOBILE questions in the app language and keeps the valid ones', () => {
    let result: unknown;
    service.list().subscribe(items => (result = items));
    const req = http.expectOne(r => r.url === ENDPOINTS.selfFaq);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('channel')).toBe('MOBILE');
    expect(req.request.params.get('locale')).toBe('en');
    req.flush({ channel: 'MOBILE', items: [
      { key: 'MOBILE_1', number: 1, question: 'Q1', answer: 'A1' },
      { key: 'MOBILE_2', number: 2, question: 'Q2' }
    ] });
    expect(result).toEqual([{ key: 'MOBILE_1', number: 1, question: 'Q1', answer: 'A1' }]);
  });

  it('reports a view with its question key only', () => {
    service.track({ type: 'VIEW', key: 'MOBILE_3', query: 'ignored' });
    const req = http.expectOne(ENDPOINTS.selfFaqEvents);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ channel: 'MOBILE', locale: 'en', type: 'VIEW', key: 'MOBILE_3' });
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('reports a search with its text and number of results', () => {
    service.track({ type: 'SEARCH', query: 'crédito', resultCount: 0 });
    const req = http.expectOne(ENDPOINTS.selfFaqEvents);
    expect(req.request.body).toEqual({ channel: 'MOBILE', locale: 'en', type: 'SEARCH', query: 'crédito', resultCount: 0 });
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('never surfaces a failed report (no error, no retry)', () => {
    expect(() => {
      service.track({ type: 'HELPFUL', key: 'MOBILE_1' });
      http.expectOne(ENDPOINTS.selfFaqEvents).flush('x', { status: 500, statusText: 'Server Error' });
    }).not.toThrow();
    http.expectNone(ENDPOINTS.selfFaqEvents);
  });
});
