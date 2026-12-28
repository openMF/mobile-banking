/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, EMPTY } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ENDPOINTS } from '@globals/endpoints';
import { LanguageService } from '@services/language/language.service';
import { FaqItem, toFaqItems } from './faq-text';

/** Channel of this app in the plugin's catalog (templates SELF_SERVICE_MOBILE_FAQ_*). */
export const FAQ_CHANNEL = 'MOBILE';

/** What the person did in Ayuda (selfservice-plugin `FaqEventType`). */
export type FaqEventType = 'VIEW' | 'SEARCH' | 'HELPFUL' | 'NOT_HELPFUL';

export interface FaqEvent {
  type: FaqEventType;
  /** Question key (`MOBILE_3`); required except for SEARCH. */
  key?: string;
  /** What was typed (SEARCH only). The server normalizes it and masks digits and e-mails. */
  query?: string;
  /** Questions that matched the search (SEARCH only): 0 marks a topic the catalog lacks. */
  resultCount?: number;
}

/**
 * Help section content and usage, from the selfservice-plugin (`/self/faq`).
 * The questions live in each tenant's `m_template`, so the institution updates them without a release.
 */
@Injectable({
  providedIn: 'root'
})
export class FaqService {

  private readonly http = inject(HttpClient);

  private readonly language = inject(LanguageService);

  /** Questions of the mobile channel in the app's language (Spanish when the tenant has no translation). */
  public list(): Observable<FaqItem[]> {
    const params = new HttpParams().set('channel', FAQ_CHANNEL).set('locale', this.language.current);
    return this.http.get(ENDPOINTS.selfFaq, { params }).pipe(map(toFaqItems));
  }

  /**
   * Counts a usage event (fire and forget). Statistics never get in the way of the help: errors are
   * swallowed and nothing is retried.
   */
  public track(event: FaqEvent): void {
    const body: Record<string, unknown> = { channel: FAQ_CHANNEL, locale: this.language.current, type: event.type };
    if (event.key) {
      body.key = event.key;
    }
    if (event.type === 'SEARCH') {
      body.query = (event.query ?? '').slice(0, 200);
      body.resultCount = event.resultCount ?? 0;
    }
    this.http.post(ENDPOINTS.selfFaqEvents, body).pipe(catchError(() => EMPTY)).subscribe();
  }
}
