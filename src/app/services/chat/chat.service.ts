/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map, timeout } from 'rxjs/operators';
import { ENDPOINTS } from '@globals/endpoints';
import { silentRequest } from '@globals/http-context';
import { LanguageService } from '@services/language/language.service';
import {
  ChatConversation, ChatMessage, ChatState, toChatMessage, toChatMessages, toChatState, toConversation, toStatus
} from './chat-feed';

const TIMEOUT_MS = 15000;

/**
 * Chat with the institution. The plugin starts it (folio, activity, CRM and who the person is); the messages go
 * straight to Chatwoot through the gateway.
 */
@Injectable({
  providedIn: 'root'
})
export class ChatService {

  private readonly http = inject(HttpClient);

  /** Without the interceptors: the token of the bank session must never reach the chat server. */
  private readonly chatwoot = new HttpClient(inject(HttpBackend));

  private readonly language = inject(LanguageService);

  /** Whether there is a chat, and the last one if it is recent. */
  public state(): Observable<ChatState> {
    return this.http.get(ENDPOINTS.selfChat, silentRequest()).pipe(map(toChatState));
  }

  public find(folio: string): Observable<ChatConversation> {
    return this.http.get(`${ENDPOINTS.selfChat}/conversations/${encodeURIComponent(folio)}`, silentRequest()).pipe(map(toConversation));
  }

  /** Repeating `requestId` returns the same conversation. */
  public start(requestId: string): Observable<ChatConversation> {
    return this.http.post(`${ENDPOINTS.selfChat}/conversations`, { requestId, channel: 'MOBILE', locale: this.language.current }, silentRequest())
      .pipe(map(toConversation));
  }

  /** The latest messages, or the ones before `before`. */
  public messages(chat: ChatConversation, before?: number): Observable<ChatMessage[]> {
    const url = `${chat.url}/messages${before ? `?before=${before}` : ''}`;
    return this.chatwoot.get(url, { headers: chat.headers }).pipe(timeout(TIMEOUT_MS), map(toChatMessages));
  }

  public send(chat: ChatConversation, content: string, echoId: string): Observable<ChatMessage> {
    return this.chatwoot.post(`${chat.url}/messages`, { content, echo_id: echoId }, { headers: chat.headers }).pipe(
      timeout(TIMEOUT_MS),
      map(response => {
        const message = toChatMessage(response);
        if (!message) {
          throw new Error('unexpected chat response');
        }
        return message;
      })
    );
  }

  /** `pending`, `open`, `snoozed` or `resolved`; null when the server does not say. */
  public status(chat: ChatConversation): Observable<string | null> {
    const list = chat.url.slice(0, chat.url.lastIndexOf('/'));
    return this.chatwoot.get(list, { headers: chat.headers }).pipe(timeout(TIMEOUT_MS), map(response => toStatus(response, chat.url)));
  }

  /** Resolves the conversation. Chatwoot only has a switch: call it when the conversation is not resolved. */
  public end(chat: ChatConversation): Observable<unknown> {
    return this.chatwoot.post(`${chat.url}/toggle_status`, {}, { headers: chat.headers }).pipe(timeout(TIMEOUT_MS));
  }
}
