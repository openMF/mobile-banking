/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HTTP_INTERCEPTORS, HttpHandler, HttpRequest, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from '@services/language/language.service';
import { ChatService } from './chat.service';

describe('ChatService', () => {
  const chat = { folio: 'CHAT-1', url: 'https://gateway.example.org/conversations/42', headers: { 'X-Gravitee-Api-Key': 'fake' } };
  let service: ChatService;
  let http: HttpTestingController;

  beforeEach(() => {
    const session = {
      intercept: (req: HttpRequest<unknown>, next: HttpHandler) => next.handle(req.clone({ setHeaders: { Authorization: 'Basic fake' } }))
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useValue: session, multi: true },
        { provide: LanguageService, useValue: { current: 'es' } }
      ]
    });
    service = TestBed.inject(ChatService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('starts the chat in the bank, with the session', () => {
    service.start('id-000001').subscribe();
    const request = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/self/chat/conversations'));
    expect(request.request.headers.get('Authorization')).toBe('Basic fake');
    expect(request.request.body).toEqual({ requestId: 'id-000001', channel: 'MOBILE', locale: 'es' });
    request.flush({ folio: 'CHAT-1', conversationUrl: chat.url, headers: {} });
  });

  it('never sends the bank session to the chat server', () => {
    service.messages(chat, 7).subscribe();
    service.send(chat, 'Hola', 'e1').subscribe();
    service.status(chat).subscribe();
    service.end(chat).subscribe();
    const requests = http.match(() => true);
    expect(requests.map(r => `${r.request.method} ${r.request.url}`)).toEqual([
      `GET ${chat.url}/messages?before=7`, `POST ${chat.url}/messages`, 'GET https://gateway.example.org/conversations', `POST ${chat.url}/toggle_status`
    ]);
    for (const { request } of requests) {
      expect(request.headers.has('Authorization')).toBeFalse();
      expect(request.headers.get('X-Gravitee-Api-Key')).toBe('fake');
    }
    requests[0].flush([]);
    requests[1].flush({ id: 1, message_type: 0, content: 'Hola' });
    requests[2].flush([]);
    requests[3].flush({});
  });
});
