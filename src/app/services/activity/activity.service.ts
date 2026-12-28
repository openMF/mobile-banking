/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ENDPOINTS } from '@globals/endpoints';
import { ActivityPage, ActivityType, NEWER_ACTIVITY_TYPES, toActivityPage } from './activity-feed';

/** Rows per page (the default of the plugin; the tenant may cap it with `maxPageSize`, never below 10). */
export const ACTIVITY_PAGE_SIZE = 20;

/** Validation errors carry a general code; the one that says what was wrong is inside `errors`. */
function isUnsupportedType(err: unknown): boolean {
  const errors = (err as { error?: { errors?: { userMessageGlobalisationCode?: string }[] } } | null)?.error?.errors;
  return Array.isArray(errors) && errors.some(e => e?.userMessageGlobalisationCode === 'validation.msg.activity.type.unsupported');
}

/** History of the signed-in user (`SelfActivityApiResource`). The user always comes from the session. */
@Injectable({
  providedIn: 'root'
})
export class ActivityService {

  private readonly http = inject(HttpClient);

  /** Types this server refused (older plugin): they are left out until the app starts again. */
  private readonly unsupported = new Set<ActivityType>();

  /** Newest first. `types` empty means every type. */
  public list(types: ActivityType[] = [], offset = 0, limit = ACTIVITY_PAGE_SIZE): Observable<ActivityPage> {
    const asked = types.filter(type => !this.unsupported.has(type));
    return this.request(asked, offset, limit).pipe(
      catchError(err => {
        // The answer does not say which type it refused: the newest group goes first.
        const newest = isUnsupportedType(err) && NEWER_ACTIVITY_TYPES.find(group => group.some(type => asked.includes(type)));
        if (!newest) {
          return throwError(() => err);
        }
        newest.forEach(type => this.unsupported.add(type));
        return this.list(types, offset, limit);
      })
    );
  }

  private request(types: ActivityType[], offset: number, limit: number): Observable<ActivityPage> {
    let params = new HttpParams().set('limit', limit).set('offset', offset);
    if (types.length) {
      params = params.set('type', types.join(','));
    }
    return this.http.get(ENDPOINTS.selfActivity, { params }).pipe(map(toActivityPage));
  }
}
