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
import { silentRequest } from '@globals/http-context';
import { LanguageService } from '@services/language/language.service';
import {
  EconomicActivity, ProfileChange, ProfileValues, TransactionProfileState, toEconomicActivities, toProfileChange, toProfileHistory,
  toTransactionProfileState
} from './transaction-profile';

/** Single-use authorization of the person, in the header each method uses. */
export type ProfileAuthorization = { kind: 'PIN' | 'CODE'; token: string };

export interface ProfileUpdate {
  /** Same id for every attempt of the same update: the server applies it once. */
  requestId: string;
  values: ProfileValues;
  declarationVersion: string;
}

/** Declared transaction profile of the client (selfservice-plugin `/self/transaction-profile`). */
@Injectable({
  providedIn: 'root'
})
export class TransactionProfileService {

  private readonly http = inject(HttpClient);

  private readonly language = inject(LanguageService);

  public get(): Observable<TransactionProfileState> {
    const params = new HttpParams().set('locale', this.language.current);
    return this.http.get(ENDPOINTS.selfTransactionProfile, { ...silentRequest(), params }).pipe(map(toTransactionProfileState));
  }

  public update(update: ProfileUpdate, authorization: ProfileAuthorization): Observable<ProfileChange> {
    const header = authorization.kind === 'PIN' ? 'X-Transaction-Authorization' : 'X-Step-Up-Token';
    return this.http.put(ENDPOINTS.selfTransactionProfile, {
      ...update.values,
      requestId: update.requestId,
      channel: 'MOBILE',
      declarationAccepted: true,
      declarationVersion: update.declarationVersion
    }, { ...silentRequest(), headers: { [header]: authorization.token } }).pipe(map(response => {
      const change = toProfileChange(response);
      if (!change) {
        throw new Error('unexpected transaction profile response');
      }
      return change;
    }));
  }

  /** The first activities, or the ones with every word of `query` in their name, code or sector. */
  public activities(query: string): Observable<EconomicActivity[]> {
    const params = new HttpParams().set('q', query).set('locale', this.language.current);
    return this.http.get(ENDPOINTS.selfTransactionProfileActivities, { ...silentRequest(), params }).pipe(map(toEconomicActivities));
  }

  public history(offset: number): Observable<{ items: ProfileChange[]; received: number; hasMore: boolean }> {
    const params = new HttpParams().set('offset', offset).set('locale', this.language.current);
    return this.http.get(ENDPOINTS.selfTransactionProfileHistory, { ...silentRequest(), params }).pipe(map(toProfileHistory));
  }
}
