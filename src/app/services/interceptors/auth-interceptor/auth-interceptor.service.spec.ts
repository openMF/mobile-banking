/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';

import { AuthInterceptorService } from './auth-interceptor.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { AuthenticationService } from '@services/user/authentication.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { ENDPOINTS } from '@globals/endpoints';

/**
 * El interceptor se registra como en app.module (HTTP_INTERCEPTORS + withInterceptorsFromDi).
 * Todas sus dependencias deben proveerse: si falta una (p. ej. Storage), Angular no puede crear el
 * interceptor y las peticiones salen sin él, y las pruebas fallan con headers en null.
 */
describe('AuthInterceptorService', () => {
  let http: HttpTestingController;
  let httpClient: HttpClient;
  let secureStore: jasmine.SpyObj<SecureStoreService>;
  let authService: jasmine.SpyObj<AuthenticationService>;

  const clientsUrl = ENDPOINTS.clients;
  const transfersUrl = ENDPOINTS.accountTransfers;
  const passwordRequestUrl = ENDPOINTS.authentication.replace('/self/authentication', '/self/password/request');

  const withToken = (token: string | null) => secureStore.get.and.returnValue(Promise.resolve(token) as Promise<never>);

  beforeEach(() => {
    authService = jasmine.createSpyObj('AuthenticationService', ['refresh', 'logout', 'cleanAllModals']);
    authService.refresh.and.returnValue(Promise.resolve());
    authService.logout.and.returnValue(Promise.resolve());

    secureStore = jasmine.createSpyObj('SecureStoreService', ['get', 'set', 'remove', 'clear']);
    withToken(null);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: SecureStoreService, useValue: secureStore },
        { provide: AuthenticationService, useValue: authService },
        { provide: HelpersService, useValue: jasmine.createSpyObj('HelpersService', ['hideLoading', 'showServiceUnavailable', 'showNoInternet']) },
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptorService, multi: true }
      ]
    });

    http = TestBed.inject(HttpTestingController);
    httpClient = TestBed.inject(HttpClient);
  });

  afterEach(() => http.verify());

  it('ruta /self/ lleva Authorization: Basic <token> (no Bearer)', fakeAsync(() => {
    withToken('access-token-abc');
    httpClient.get(clientsUrl).subscribe();
    flushMicrotasks();

    const req = http.expectOne(clientsUrl);
    expect(req.request.headers.get('Authorization')).toBe('Basic access-token-abc');
    req.flush([]);
  }));

  it('ruta del gateway (sin /self/) lleva Bearer', fakeAsync(() => {
    withToken('access-token-abc');
    httpClient.get('https://gateway.example/banbi/otp/status').subscribe();
    flushMicrotasks();

    const req = http.expectOne('https://gateway.example/banbi/otp/status');
    expect(req.request.headers.get('Authorization')).toBe('Bearer access-token-abc');
    req.flush({});
  }));

  it('rutas públicas nunca llevan Authorization aunque haya token guardado', fakeAsync(() => {
    withToken('token-vencido');
    httpClient.post(ENDPOINTS.authentication, { username: 'u', password: 'p' }).subscribe();
    httpClient.post(passwordRequestUrl, { username: 'u', authenticationMode: 'email' }).subscribe();
    flushMicrotasks();

    for (const url of [ENDPOINTS.authentication, passwordRequestUrl]) {
      const req = http.expectOne(url);
      expect(req.request.headers.has('Authorization')).withContext(url).toBeFalse();
      req.flush({});
    }
  }));

  it('una ruta /self/ protegida con nombre parecido a una pública sí lleva Basic', fakeAsync(() => {
    withToken('access-token-abc');
    httpClient.post(ENDPOINTS.logout, null).subscribe();
    flushMicrotasks();

    const req = http.expectOne(ENDPOINTS.logout);
    expect(req.request.headers.get('Authorization')).toBe('Basic access-token-abc');
    req.flush({});
  }));

  it('si la petición ya trae Authorization, no se reemplaza', fakeAsync(() => {
    withToken('token-guardado');
    httpClient.post(ENDPOINTS.logout, null, { headers: { Authorization: 'Basic token-explicito' } }).subscribe();
    flushMicrotasks();

    const req = http.expectOne(ENDPOINTS.logout);
    expect(req.request.headers.get('Authorization')).toBe('Basic token-explicito');
    req.flush({});
  }));

  it('FormData no recibe Content-Type forzado; JSON sí', fakeAsync(() => {
    withToken('access-token-abc');
    const formData = new FormData();
    formData.append('file', new Blob(['x'], { type: 'image/png' }), 'selfie.png');
    httpClient.post(`${clientsUrl}/2/images`, formData).subscribe();
    httpClient.post(`${clientsUrl}/2/other`, { a: 1 }).subscribe();
    flushMicrotasks();

    const multipart = http.expectOne(`${clientsUrl}/2/images`);
    expect(multipart.request.headers.has('Content-Type')).toBeFalse();
    expect(multipart.request.headers.get('Authorization')).toBe('Basic access-token-abc');
    multipart.flush({});
    const json = http.expectOne(`${clientsUrl}/2/other`);
    expect(json.request.headers.get('Content-Type')).toBe('application/json');
    json.flush({});
  }));

  it('X-Step-Up-Token se conserva', fakeAsync(() => {
    withToken('access-token-abc');
    httpClient.post(transfersUrl, {}, { headers: { 'X-Step-Up-Token': 'stepup-123' } }).subscribe({ error: () => undefined });
    flushMicrotasks();

    const req = http.expectOne(transfersUrl);
    expect(req.request.headers.get('X-Step-Up-Token')).toBe('stepup-123');
    req.flush({});
  }));

  it('401: UN refresh y UN reintento con el token nuevo; sin logout si funciona', fakeAsync(() => {
    let current = 'token-vencido';
    secureStore.get.and.callFake(() => Promise.resolve(current) as Promise<never>);
    authService.refresh.and.callFake(() => { current = 'token-nuevo'; return Promise.resolve(); });
    let body: unknown;
    httpClient.get(clientsUrl).subscribe(b => (body = b));
    flushMicrotasks();

    http.expectOne(clientsUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();
    const retry = http.expectOne(clientsUrl);
    expect(retry.request.headers.get('Authorization')).toBe('Basic token-nuevo');
    retry.flush([{ id: 2 }]);
    flushMicrotasks();

    expect(body).toEqual([{ id: 2 }]);
    expect(authService.refresh).toHaveBeenCalledTimes(1);
    expect(authService.logout).not.toHaveBeenCalled();
  }));

  it('401 y el refresh falla: logout y el error se propaga, sin reintento', fakeAsync(() => {
    withToken('token-vencido');
    authService.refresh.and.callFake(() => Promise.reject(new Error('refresh rechazado')));
    let error: unknown;
    httpClient.get(clientsUrl).subscribe({ error: e => (error = e) });
    flushMicrotasks();

    http.expectOne(clientsUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();

    expect(error).toBeTruthy();
    expect(authService.logout).toHaveBeenCalledTimes(1);
    http.expectNone(clientsUrl);
  }));

  it('401 también en el reintento: logout una vez y no hay un segundo refresh', fakeAsync(() => {
    withToken('token');
    let code = 0;
    httpClient.get(clientsUrl).subscribe({ error: e => (code = e.status) });
    flushMicrotasks();

    http.expectOne(clientsUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();
    http.expectOne(clientsUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();

    expect(code).toBe(401);
    expect(authService.refresh).toHaveBeenCalledTimes(1);
    expect(authService.logout).toHaveBeenCalledTimes(1);
  }));

  it('401 en el gateway Banbi: ni refresh ni logout; el error se propaga', fakeAsync(() => {
    withToken('token');
    const url = 'https://gateway.example/banbi/email';
    let status = 0;
    httpClient.get(url).subscribe({ error: ({ status: code }) => status = code });
    flushMicrotasks();
    http.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();
    expect(status).toBe(401);
    expect(authService.refresh).not.toHaveBeenCalled();
    expect(authService.logout).not.toHaveBeenCalled();
  }));

  it('401 en APIs de staff (/beneficiaries/ext, /codes): no cierra la sesión (pantalla de transferencias)', fakeAsync(() => {
    withToken('token');
    const errors: number[] = [];
    httpClient.get(ENDPOINTS.beneficiaryext).subscribe({ error: e => errors.push(e.status) });
    httpClient.get(`${ENDPOINTS.codesOptions}/BANKS/options`).subscribe({ error: e => errors.push(e.status) });
    flushMicrotasks();
    http.expectOne(ENDPOINTS.beneficiaryext).flush({}, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(`${ENDPOINTS.codesOptions}/BANKS/options`).flush({}, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();
    expect(errors).toEqual([401, 401]);
    expect(authService.refresh).not.toHaveBeenCalled();
    expect(authService.logout).not.toHaveBeenCalled();
  }));

  it('un error distinto de 401 en el reintento se propaga sin cerrar sesión', fakeAsync(() => {
    withToken('token');
    let code = 0;
    httpClient.get(clientsUrl).subscribe({ error: e => (code = e.status) });
    flushMicrotasks();
    http.expectOne(clientsUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();
    http.expectOne(clientsUrl).flush({}, { status: 500, statusText: 'Server Error' });
    flushMicrotasks();

    expect(code).toBe(500);
    expect(authService.logout).not.toHaveBeenCalled();
  }));

  it('el refresh (ruta pública) nunca lleva Authorization, aunque haya token vencido', fakeAsync(() => {
    withToken('token-vencido');
    httpClient.post(ENDPOINTS.refresh, { refreshToken: 'r' }).subscribe();
    flushMicrotasks();

    const req = http.expectOne(ENDPOINTS.refresh);
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({});
  }));

  it('401 en un POST de dinero: logout y nunca se reintenta', fakeAsync(() => {
    withToken('token-vencido');
    httpClient.post(transfersUrl, { transferAmount: 1 }).subscribe({ error: () => undefined });
    flushMicrotasks();

    http.expectOne(transfersUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();

    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(authService.refresh).not.toHaveBeenCalled();
    http.expectNone(transfersUrl);
  }));

  it('401 en el login, el refresh o el logout no cierra sesión (evita bucles)', fakeAsync(() => {
    withToken('token');
    for (const url of [ENDPOINTS.authentication, ENDPOINTS.refresh, ENDPOINTS.logout]) {
      httpClient.post(url, {}).subscribe({ error: () => undefined });
    }
    flushMicrotasks();
    for (const url of [ENDPOINTS.authentication, ENDPOINTS.refresh, ENDPOINTS.logout]) {
      http.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
    }
    flushMicrotasks();

    expect(authService.logout).not.toHaveBeenCalled();
  }));
});
