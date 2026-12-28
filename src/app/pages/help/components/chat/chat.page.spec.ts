/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { ChatMessage, ChatSender } from '@services/chat/chat-feed';
import { ChatService } from '@services/chat/chat.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { ChatPage, POLL_MS } from './chat.page';

describe('ChatPage', () => {
  const chat = { folio: 'CHAT-1', url: 'https://gateway.example.org/conversations/42', headers: {} };
  const message = (id: number, sender: ChatSender, text: string): ChatMessage =>
    ({ id, sender, name: sender === 'agent' ? 'Laura' : null, text, pieces: [{ text }], options: [], files: [], date: new Date() });

  let service: jasmine.SpyObj<ChatService>;
  let helpers: jasmine.SpyObj<HelpersService>;
  let page: ChatPage;

  function open(folio?: string) {
    page.open(folio);
    flushMicrotasks();
  }

  function write(text: string) {
    page.draft = text;
    page.sendDraft();
    flushMicrotasks();
  }

  /** Leaves nothing pending. */
  function leave() {
    page.ionViewDidLeave();
    tick(100);
  }

  beforeEach(() => {
    service = jasmine.createSpyObj('ChatService', ['state', 'find', 'start', 'messages', 'send', 'status', 'end']);
    service.state.and.returnValue(of({ enabled: true, conversation: null }));
    service.find.and.returnValue(of(chat));
    service.start.and.returnValue(of(chat));
    service.messages.and.returnValue(of([]));
    service.status.and.returnValue(of('pending'));
    service.end.and.returnValue(of({}));
    service.send.and.callFake((_chat, text) => of(message(1, 'me', text)));
    helpers = jasmine.createSpyObj('HelpersService', ['showAlert', 'showErrorMessage']);
    helpers.showAlert.and.returnValue(Promise.resolve('Accept'));
    TestBed.configureTestingModule({
      declarations: [ChatPage],
      providers: [
        { provide: ChatService, useValue: service },
        { provide: HelpersService, useValue: helpers },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    }).overrideComponent(ChatPage, { set: { template: '', styleUrls: [] } });
    page = TestBed.createComponent(ChatPage).componentInstance;
  });

  it('opening the page starts nothing; the first message does, once', fakeAsync(() => {
    open();
    expect(page.view).toBe('chat');
    expect(service.start).not.toHaveBeenCalled();
    write('Hola');
    write('¿Me ayudan?');
    expect(service.start).toHaveBeenCalledTimes(1);
    expect(service.send).toHaveBeenCalledTimes(2);
    expect(page.typing).toBeTrue();
    leave();
  }));

  it('a second attempt to start repeats the id, so there is one conversation', fakeAsync(() => {
    open();
    service.start.and.returnValue(throwError(() => ({ status: 503 })));
    write('Hola');
    expect(page.rows[0].message.delivery).toBe('failed');
    service.start.and.returnValue(of(chat));
    page.retry(page.rows[0].message);
    flushMicrotasks();
    const [[first], [second]] = service.start.calls.allArgs();
    expect(first).toBe(second);
    expect(page.rows.length).toBe(1);
    expect(page.rows[0].message.delivery).toBeUndefined();
    leave();
  }));

  it('shows the answer and then the handover to a person', fakeAsync(() => {
    open();
    write('Hola');
    service.messages.and.returnValue(of([message(1, 'me', 'Hola'), message(2, 'bot', 'Te comunico')]));
    service.status.and.returnValue(of('open'));
    tick(POLL_MS);
    expect(page.typing).toBeFalse();
    expect(page.phase).toBe('waiting');
    service.messages.and.returnValue(of([message(3, 'agent', 'Soy Laura')]));
    tick(POLL_MS);
    expect(page.phase).toBe('agent');
    expect(page.agent).toBe('Laura');
    leave();
  }));

  it('says when the server stops answering, keeps trying and recovers', fakeAsync(() => {
    open();
    write('Hola');
    service.messages.and.returnValue(throwError(() => ({ status: 0 })));
    tick(POLL_MS * 5);
    expect(page.offline).toBeTrue();
    service.messages.and.returnValue(of([]));
    tick(20000);
    expect(page.offline).toBeFalse();
    leave();
  }));

  it('goes on with a recent chat, but not with one that has ended', fakeAsync(() => {
    service.state.and.returnValue(of({ enabled: true, conversation: chat }));
    service.messages.and.returnValue(of([message(1, 'me', 'Hola')]));
    open();
    expect(page.conversation).toBe(chat);
    leave();
    service.status.and.returnValue(of('resolved'));
    open();
    expect(page.conversation).toBeNull();
    expect(page.rows).toEqual([]);
    leave();
  }));

  it('from Actividad it opens the chat of the folio even if it has ended', fakeAsync(() => {
    service.status.and.returnValue(of('resolved'));
    service.messages.and.returnValue(of([message(1, 'me', 'Hola')]));
    open('CHAT-1');
    expect(service.find).toHaveBeenCalledWith('CHAT-1');
    expect(page.phase).toBe('ended');
    expect(page.rows.length).toBe(1);
    page.draft = 'otra cosa';
    expect(page.canSend).toBeFalse();
    leave();
  }));

  it('ends the chat, and does not touch the switch when it had already ended', fakeAsync(() => {
    open();
    write('Hola');
    page.end();
    flushMicrotasks();
    expect(service.end).toHaveBeenCalledTimes(1);
    expect(page.phase).toBe('ended');
    page.startNew();
    write('Hola');
    service.status.and.returnValue(of('resolved'));
    page.end();
    flushMicrotasks();
    expect(service.end).toHaveBeenCalledTimes(1);
    leave();
  }));

  it('tells «off» from an error', fakeAsync(() => {
    service.state.and.returnValue(of({ enabled: false, conversation: null }));
    open();
    expect(page.view).toBe('unavailable');
    service.state.and.returnValue(throwError(() => ({ status: 404 })));
    open();
    expect(page.view).toBe('error');
    leave();
  }));

  it('forgets everything on leaving and stops asking', fakeAsync(() => {
    open();
    write('Hola');
    leave();
    const looks = service.messages.calls.count();
    tick(POLL_MS * 4);
    expect(service.messages.calls.count()).toBe(looks);
    expect(page.rows).toEqual([]);
    expect(page.conversation).toBeNull();
  }));
});
