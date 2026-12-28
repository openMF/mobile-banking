/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ENDPOINTS } from '@globals/endpoints';
import { LanguageService } from '@services/language/language.service';
import { SupportOptions, SupportTopicKey, toFolio, toSupportOptions } from './support-request';

export interface SupportDraft {
  /** Same id for every attempt of the same message: the server stores it once and repeats its folio. */
  requestId: string;
  topic: SupportTopicKey;
  subject: string;
  message: string;
}

/** Messages to the areas of the institution, answered by e-mail (selfservice-plugin `/self/support`). */
@Injectable({
  providedIn: 'root'
})
export class SupportService {

  private readonly http = inject(HttpClient);

  private readonly language = inject(LanguageService);

  public options(): Observable<SupportOptions> {
    const params = new HttpParams().set('locale', this.language.current);
    return this.http.get(ENDPOINTS.selfSupportTopics, { params }).pipe(map(toSupportOptions));
  }

  /** Sends the message and returns its folio. */
  public send(draft: SupportDraft): Observable<string> {
    return this.http.post(ENDPOINTS.selfSupportRequests, { ...draft, channel: 'MOBILE', locale: this.language.current })
      .pipe(map(toFolio));
  }
}
