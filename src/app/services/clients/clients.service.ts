/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { silentRequest, SILENT_NETWORK_ERRORS } from '@globals/http-context';
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpBackend, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ENDPOINTS } from '@globals/endpoints';
import { Storage } from '@ionic/storage-angular';
import { map } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';
import { AlertController, NavController } from '@ionic/angular/lazy';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { type CompanyType } from '@services/registration/company-enrollment';
import { type SelfEnrollmentRequest } from '@services/registration/self-enrollment';

/** Lists of `GET /self/clients/{id}/accounts`; at least one of them comes in every real answer. */
const ACCOUNT_LISTS = [
  'savingsAccounts', 'loanAccounts', 'shareAccounts', 'guarantorAccounts',
  'groupLoanIndividualMonitoringAccounts', 'workingCapitalLoanAccounts'
];

@Injectable({
  providedIn: 'root'
})
export class ClientsService {

  private httpWithoutInterceptors: HttpClient;

  constructor(
    private httpClient: HttpClient,
    private storage: Storage,
    private handler: HttpBackend,
    private translate: TranslateService,
    private alertController: AlertController,
    private navCtrl: NavController,
    private secureStore: SecureStoreService
  ) {
    this.httpWithoutInterceptors = new HttpClient(this.handler);
  }

  public getClient(clientId: string): Observable<any> {
    return this.httpClient.get(`${ENDPOINTS.clients}/${clientId}`);
  }

  //#region beneficiaries TPT
  // aca tenemos los metodos para manejar un beneficiaro TPT (interno de mifos)
  public getBeneficiariesTPT(): Observable<any> {
    return this.httpClient.get(`${ENDPOINTS.beneficiariesTpt}`);
  }

  /** `authorization`: token del NIP para X-Transaction-Authorization, cuando el tenant protege los beneficiarios. */
  public postBeneficiariesTPT(data: any, authorization?: string): Observable<any> {
    return this.httpClient.post(`${ENDPOINTS.beneficiariesTpt}`, data, this.pinAuthorization(authorization));
  }

  public putBeneficiariesTPT(data: any, id: string, authorization?: string): Observable<any> {
    return this.httpClient.put(`${ENDPOINTS.beneficiariesTpt}/${id}`, data, this.pinAuthorization(authorization));
  }

  public deleteBeneficiarieTPT(id: string, authorization?: string): Observable<any> {
    return this.httpClient.delete(`${ENDPOINTS.beneficiariesTpt}/${id}`, this.pinAuthorization(authorization));
  }

  private pinAuthorization(token?: string): { headers?: { [name: string]: string } } {
    return token ? { headers: { 'X-Transaction-Authorization': token } } : {};
  }

  //#endregion

  // este metodo trae los movimientos del usuario
  public getMovements(savingAccount: string): Observable<any> {
    return this.httpClient.get(`${ENDPOINTS.savingsAccountsTransactions.replace('{savingAccount}', savingAccount)}`);
  }

  // traemos los accounts del cliente
  public getAccounts(clientId: number): Observable<any> {
    return this.httpClient.get(`${ENDPOINTS.accounts.replace('{clientId}', clientId.toString())}`);
  }

  
  public getAccountSummary(accountId: number): Observable<any> {
    return this.httpClient.get(`${ENDPOINTS.savingsAccounts}/${accountId}`);
  }

  /** In-flight accounts request, shared so savings and loans don't fetch the same list twice. */
  private accountsInFlight: { clientId: number; promise: Promise<any> } | null = null;

  /**
   * Accounts linked to the client (self/clients/{id}/accounts), cached for 24h in storage
   * ('lastAccountRequest'), shared by savings and loans so the list is fetched only once.
   * Rejects with NO_CLIENT_ID instead of returning "no accounts" when the session data isn't there yet.
   */
  private async getAccountsResponse(clientId?: number): Promise<any> {
    if (!clientId) {
      const loginInfo = await this.secureStore.get<{ clients?: any[] }>('login-info');
      clientId = loginInfo?.clients?.[0];
    }
    if (!clientId) {
      throw new Error('NO_CLIENT_ID');
    }
    if (this.accountsInFlight && this.accountsInFlight.clientId === clientId) {
      return this.accountsInFlight.promise;
    }
    const now = (new Date).getTime();

    const promise = this.storage.get('lastAccountRequest').then( (lastAccountRequest: any) => {

      const cacheIsValid = lastAccountRequest
        && lastAccountRequest.clientId === clientId
        && (lastAccountRequest.date + 8.64e+7) > now
        && this.isAccountsResponse(lastAccountRequest.response);
      if (cacheIsValid) {
        return { response: lastAccountRequest.response, updateAccountRequest: false};
      }

      return this.getAccounts(clientId).toPromise()
        .then( response => ({response, updateAccountRequest: true}) );

    } ).then( ({response, updateAccountRequest}) => {
      if (!this.isAccountsResponse(response)) {
        throw new Error('INVALID_ACCOUNTS_RESPONSE');
      }
      // A client without accounts is not cached: the first account must show up as soon as it is opened.
      if (updateAccountRequest && (response.savingsAccounts?.length || response.loanAccounts?.length)) {
        this.storage.set('lastAccountRequest', {
          date: (new Date).getTime(),
          clientId,
          response
        });
      }
      return response;
    }).finally(() => {
      if (this.accountsInFlight?.promise === promise) {
        this.accountsInFlight = null;
      }
    });

    this.accountsInFlight = { clientId, promise };
    return promise;
  }

  /**
   * Only real accounts responses are used or cached (never an error body or an empty value). Fineract leaves
   * out the savings and loan lists when the client has none; the other lists come even when they are empty.
   */
  private isAccountsResponse(response: any): boolean {
    return ACCOUNT_LISTS.some(list => Array.isArray(response?.[list]));
  }

  /** Forget the cached accounts list (on sign-in, sign-out and pull-to-refresh). */
  public clearAccountsCache(): Promise<any> {
    this.accountsInFlight = null;
    return this.storage.remove('lastAccountRequest');
  }

  // traemos los savings accounts del cliente
  public async getSavingsAccounts(clientId?: number, summaryRequired = true, showSavingAccounts?: boolean): Promise<any> {
    const response = await this.getAccountsResponse(clientId);

    if (showSavingAccounts === false) {return [];}

    // Without savings the list does not come at all (a new client, or one who only has loans).
    const savings = (response.savingsAccounts || []).filter( item => item.status.active );

    if (!summaryRequired) {return savings;}

    const arrayPoms = [];

    for (const key in savings) {
      arrayPoms.push(
        this.getAccountSummary(savings[key].id).toPromise()
      );
    }

    return Promise.all(arrayPoms)
      .then( (proms: any) => {
        return savings.map( item => {
          const itemAccount = proms.find( summary => item.id === summary.id );
          const {summary} = itemAccount;
          const {availableBalance} = summary;
          const {interbankNo} = itemAccount;
          return ({ ...item, summary, availableBalance, interbankNo })
        } );
      } );
  }

  /** Active loan accounts of the client (from the same accounts response as savings). */
  public async getLoanAccounts(clientId?: number): Promise<any[]> {
    const response = await this.getAccountsResponse(clientId);
    const loans: any[] = Array.isArray(response?.loanAccounts) ? response.loanAccounts : [];
    return loans.filter( item => item.status?.active );
  }

  /** Loan detail with its repayment schedule and transactions (self/loans/{id}). */
  public getLoanDetail(loanId: number | string): Observable<any> {
    return this.httpClient.get(ENDPOINTS.loanDetail.replace('{loanId}', String(loanId)));
  }

  public getPersonalInfo() {
    return this.secureStore.get('personal-info');
  }

  public getLoginInfo() {
    return this.secureStore.get('login-info');
  }

  public accountTransfers(data: any, options?: { tpt?: boolean; stepUpToken?: string; transactionAuthorization?: string }) {
    // Network failures are explained by the Transfers page itself ("revisa tus movimientos…"),
    // because the transfer may have reached the bank; no generic connectivity dialog on top.
    // `type=tpt` goes in the query string, never in the body.
    let url = ENDPOINTS.accountTransfers;
    const requestOptions: any = {
      context: new HttpContext().set(SILENT_NETWORK_ERRORS, true)
    };
    if (options?.tpt) {
      url += '?type=tpt';
    }
    if (options?.transactionAuthorization) {
      // Autorización con NIP: token de un solo uso de /self/transaction-authorizations.
      requestOptions.headers = { 'X-Transaction-Authorization': options.transactionAuthorization };
    } else if (options?.stepUpToken) {
      requestOptions.headers = { 'X-Step-Up-Token': options.stepUpToken };
    }
    // type, channel, note never go in the body per the plugin contract
    const { type: _type, channel: _channel, note: _note, ...cleanData } = data || {};
    return this.httpClient.post(url, cleanData, requestOptions);
  }

  public accountTransfersTemplate(tpt?: boolean) {
    let url = ENDPOINTS.accountTransfersTemplate;
    if (tpt) {
      url += '?type=tpt';
    }
    return this.httpClient.get(url);
  }

  public getBanks(): Observable<any> {
    //return this.httpClient.get(`${ENDPOINTS.banks}`);
    return this.httpClient.get(`${ENDPOINTS.codesOptions}/BANKS/options`).pipe(
      map((data: any) => {
        return data.codeValues;
      })
    );
  }

  //#region beneficiaries EXT
  // aca tenemos los metodos para manejar un beneficiaro EXT (externo de mifos)
  public getBeneficiariesEXT(): Observable<any> {
    return this.httpClient.get(`${ENDPOINTS.beneficiaryext}`);
  }

  public postBeneficiariesEXT(data: any): Observable<any> {
    return this.httpClient.post(`${ENDPOINTS.beneficiaryext}`, data);
  }

  public putBeneficiariesEXT(data: any, id: string): Observable<any> {
    return this.httpClient.put(`${ENDPOINTS.beneficiaryext}/${id}`, data);
  }

  public deleteBeneficiarieEXT(id: string): Observable<any> {
    return this.httpClient.delete(`${ENDPOINTS.beneficiaryext}/${id}`);
  }
  //#endregion

  public postRegistration(data: any) {
    return this.httpClient.post(`${ENDPOINTS.registration}`, data);
  }

  public postConfirmRegistration(data: any) {
    return this.httpClient.post(`${ENDPOINTS.registration}/user`, data);
  }

  /** Creates the client and its (disabled) user; the server answers a plain-text message and e-mails a 6-digit code. */
  public postSelfEnrollment(data: SelfEnrollmentRequest): Observable<string> {
    return this.httpClient.post(ENDPOINTS.selfEnrollment, data, { responseType: 'text' });
  }

  /** Company types to choose from in the company enrollment (the screen shows its own error). */
  public getCompanyTypes(): Observable<CompanyType[]> {
    return this.httpClient.get<CompanyType[]>(ENDPOINTS.companyTypes, silentRequest());
  }

  /** Activates the user with the 6-digit code received by e-mail. */
  public postConfirmEnrollment(code: string): Observable<{ resourceId?: number }> {
    return this.httpClient.post<{ resourceId?: number }>(ENDPOINTS.selfEnrollmentConfirm, { externalAuthenticationToken: code });
  }

  public getSelfie(clientId: string): Observable<any> {
    // Profile photo: optional, a failure just shows the default avatar.
    return this.httpClient.get(`${ENDPOINTS.clientImages.replace('{clientId}', clientId)}`, silentRequest());
  }

  public postRegistrationSelfie(clientId: string, formData: FormData, token: string) {
    //El API Gateway se encarga de la autenticacion
    /*
    const httpOptions = {
      headers: new HttpHeaders({
        'Fineract-Platform-TenantId': 'default',
        Authorization: `Basic ${token}`
      })
    };
    return this.httpWithoutInterceptors.post(`${ENDPOINTS.clients}/${clientId}/images`, formData, httpOptions);
    */

    return this.httpWithoutInterceptors.post(`${ENDPOINTS.clients}/${clientId}/images`, formData);
  }
}
