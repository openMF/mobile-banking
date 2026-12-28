/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ENDPOINTS } from '@globals/endpoints';
import { Beneficiarie } from '@globals/interfaces/beneficiarie';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** Body of `POST /self/password/renew`, without the username. */
export type RenewPasswordBody = Record<'externalAuthenticationToken' | 'password' | 'repeatPassword', string>;

/** One-time authorizations of PUT /self/user; empty when the server does not protect it. */
export interface PasswordAuthorization {
  pinToken?: string;
  stepUpToken?: string;
}

@Injectable({
  providedIn: 'root'
})
export class UserService {

  public username: string;

  public password: string;

  public displayName: string;

  public shortName = '';

  public curp: string;

  public email: string;

  //public accountMovementsSelected: CardAccount;
  public beneficiaries: Beneficiarie[];

  public myAccounts: Beneficiarie[];

  constructor(private httpClient: HttpClient) { }

  public changeData(data: any) {
    return this.httpClient.put(`${ENDPOINTS.changeData}`, data);
  }

  /** `authorization`: PIN + dynamic key, or the token of a code, when the server protects the change. */
  public changePassword(data: { pass: string; repeatPass: string }, authorization: PasswordAuthorization = {}) {
    const headers: Record<string, string> = {
      ...(authorization.pinToken ? { 'X-Transaction-Authorization': authorization.pinToken } : {}),
      ...(authorization.stepUpToken ? { 'X-Step-Up-Token': authorization.stepUpToken } : {})
    };
    return this.httpClient.put(
      `${ENDPOINTS.selfUser}`, { ['password']: data.pass, ['repeatPassword']: data.repeatPass }, { headers });
  }

  /**
   * POST /self/password/request | renew. The plugin answers 200 with PLAIN TEXT
   * ("Self service forgot password request created."), not JSON: with the default
   * responseType 'json' Angular failed to parse it and the page showed «Datos incorrectos»
   * even though the code had been emailed. The body is read as text and parsed only if it is JSON;
   * plain text comes back as { message }. HTTP errors (404, 400, …) still go to catch.
   */
  public recoverPassword(data: any, type: 'request'|'renew'): Observable<any> {
    return this.httpClient.post(`${ENDPOINTS.password}/${type}`, data, { responseType: 'text' })
      .pipe(map(body => UserService.parseTextOrJson(body)));
  }

  /**
   * New password with the code received. The username says whose code it is; it is left out when the app does not know
   * it. An older plugin refuses a body with the username before it reads the code, so it is sent again without it.
   */
  public renewPassword(body: RenewPasswordBody, username = ''): Observable<unknown> {
    if (!username) {
      return this.recoverPassword(body, 'renew');
    }
    return this.recoverPassword({ username, ...body }, 'renew').pipe(
      catchError(err => UserService.refusesUsername(err) ? this.recoverPassword(body, 'renew') : throwError(() => err))
    );
  }

  /** The body of the error is text: `recoverPassword` asks for text. */
  private static refusesUsername(err: { error?: unknown }): boolean {
    const raw = err?.error;
    const body = (typeof raw === 'string' ? UserService.parseTextOrJson(raw) : raw) as
      { errors?: { userMessageGlobalisationCode?: string; parameterName?: string }[] } | null;
    return Array.isArray(body?.errors) && body.errors.some(
      e => e?.userMessageGlobalisationCode === 'error.msg.parameter.unsupported' && e.parameterName === 'username'
    );
  }

  /** '{"a":1}' → { a: 1 }; 'Some text' → { message: 'Some text' }; '' → {}. */
  static parseTextOrJson(body: string | null): unknown {
    const text = (body ?? '').trim();
    if (!text) {
      return {};
    }
    if (text.startsWith('{') || text.startsWith('[')) {
      try {
        return JSON.parse(text);
      } catch {
        // Not valid JSON after all: keep the text.
      }
    }
    return { message: text };
  }
}
