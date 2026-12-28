/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpBackend } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ENDPOINTS } from '@globals/endpoints';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

export interface BodyCep {
  CuentaBeneficiaria: string;
  CuentaOrdenante: string;
  ClaveDeRastreo: string;
  FechaOperacion: number;
  Monto: number;
}

@Injectable({
  providedIn: 'root'
})
export class CodesService {
  private httpWithoutInterceptors: HttpClient;

  constructor(private httpClient: HttpClient,
    private handler: HttpBackend,)
     {
      this.httpWithoutInterceptors = new HttpClient(this.handler);
    }

  public getCep(data: BodyCep[]): Observable<any> {
    return this.httpClient.post(`${ENDPOINTS.cep}/cepurl`, data);
  }

  public getSTATES(): Observable<any> {
    const api_keys = environment.GRAVITEE_API_KEYAPIS;
      const httpOptions = {
        headers: new HttpHeaders({
          'X-Gravitee-Api-Key': `${api_keys}`
        })
      };
    return this.httpWithoutInterceptors.get(`${ENDPOINTS.codesOptionsapis}/STATE/options`,httpOptions).pipe(
      map( (data: any) => {
        return data.codeValues;
      } )
    );
  }
}
