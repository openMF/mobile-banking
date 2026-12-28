/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, fakeAsync, tick, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { AuthenticationService } from './authentication.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { Storage } from '@ionic/storage-angular';
import { ClientsService } from '@services/clients/clients.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { TranslateService } from '@ngx-translate/core';
import { NavController } from '@ionic/angular/lazy';
import { IdleService } from './idle.service';
import { ENDPOINTS, TENANT_HEADERS } from '@globals/endpoints';
import type { User } from '@globals/interfaces/user';

describe('AuthenticationService', () => {
  let service: AuthenticationService;
  let http: HttpTestingController;
  let secureStore: SecureStoreService;
  let clientsService: jasmine.SpyObj<ClientsService>;
  let helpersService: jasmine.SpyObj<HelpersService>;
  let translate: jasmine.SpyObj<TranslateService>;
  let navCtrl: jasmine.SpyObj<NavController>;

  const storageMock = jasmine.createSpyObj('Storage', ['get', 'set', 'remove', 'clear']);
  storageMock.get.and.returnValue(Promise.resolve(null));
  storageMock.set.and.returnValue(Promise.resolve());
  storageMock.remove.and.returnValue(Promise.resolve());
  storageMock.clear.and.returnValue(Promise.resolve());

  const loginInfo = {
    username: '5512345678',
    userId: 2,
    base64EncodedAuthenticationKey: 'access-token-123',
    refreshToken: 'refresh-token-123',
    authenticated: true,
    officeId: 1,
    officeName: 'Oficina 1',
    roles: [],
    permissions: [],
    clients: [2],
    shouldRenewPassword: false,
    isTwoFactorAuthenticationRequired: false,
    onboarding: { onboardingComplete: true, totalSteps: 1, completedSteps: 1, progressPercent: 100, currentStep: 1, steps: [] }
  };

  const personalInfo = { id: 2, displayName: 'Maria Elena Ejemplo Prueba', uniqueId: 'CURP123456' };

  beforeEach(() => {
    clientsService = jasmine.createSpyObj('ClientsService', ['getClient', 'clearAccountsCache', 'getSelfie']);
    clientsService.getClient.and.returnValue(of(personalInfo));
    clientsService.getSelfie.and.returnValue(of('data:image/png;base64,AAAA'));
    clientsService.clearAccountsCache.and.returnValue(Promise.resolve());

    helpersService = jasmine.createSpyObj('HelpersService', ['presentLoading', 'hideLoading', 'showErrorMessage', 'openSessionWarning']);

    translate = jasmine.createSpyObj('TranslateService', ['get']);
    translate.get.and.returnValue(of('mensaje traducido'));

    navCtrl = jasmine.createSpyObj('NavController', ['navigateRoot']);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        AuthenticationService,
        SecureStoreService,
        { provide: Storage, useValue: storageMock },
        { provide: ClientsService, useValue: clientsService },
        { provide: HelpersService, useValue: helpersService },
        { provide: TranslateService, useValue: translate },
        { provide: NavController, useValue: navCtrl },
        { provide: IdleService, useValue: jasmine.createSpyObj('IdleService', ['stop', 'watch', 'isRunning', 'setIdle', 'setTimeout', 'setInterrupts']) }
      ]
    });

    service = TestBed.inject(AuthenticationService);
    http = TestBed.inject(HttpTestingController);
    secureStore = TestBed.inject(SecureStoreService);
  });

  afterEach(() => {
    http.verify();
  });

  /**
   * Llama login() UNA sola vez y guarda su resultado. Antes cada prueba llamaba login() dos veces:
   * el rechazo de la primera quedaba sin capturar («Uncaught (in promise)») y la segunda petición
   * quedaba abierta (http.verify fallaba).
   */
  function startLogin(clave = 'whatever') {
    const outcome: { resolved?: unknown; error?: { authErrorKind?: string } } = {};
    service.login({ username: '5512345678', password: clave } as User, false)
      .then(r => (outcome.resolved = r), e => (outcome.error = e));
    return outcome;
  }

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('login ok: guarda token y refreshToken, usa clients[0], navega al dashboard', fakeAsync(() => {
    const outcome = startLogin();
    tick();
    const req = http.expectOne(ENDPOINTS.authentication);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Fineract-Platform-TenantId')).toBe(TENANT_HEADERS['Fineract-Platform-TenantId']);
    expect(req.request.body).toEqual({ username: '5512345678', password: 'whatever' });
    req.flush(loginInfo);
    flushMicrotasks();
    expect(clientsService.getClient).toHaveBeenCalledWith('2');
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith(['dashboard']);
    expect(outcome.resolved).toBeTrue();
    let token: unknown; let refresh: unknown;
    secureStore.get('token').then(t => (token = t));
    secureStore.get('refreshToken').then(r => (refresh = r));
    flushMicrotasks();
    expect(token).toBe('access-token-123');
    expect(refresh).toBe('refresh-token-123');
  }));

  it('login 401: kind credentials', fakeAsync(() => {
    const outcome = startLogin('wrong');
    tick();
    const req = http.expectOne(ENDPOINTS.authentication);
    req.flush({ error: { userMessageGlobalisationCode: 'error.msg.not.authenticated' } }, { status: 401, statusText: 'Unauthorized' });
    flushMicrotasks();
    expect(helpersService.showErrorMessage).toHaveBeenCalledWith('Incorrect Access', 'The credentials entered are incorrect');
    expect(outcome.error?.authErrorKind).toBe('credentials');
  }));

  it('login 200 authenticated:false + onboarding: activation kind, no navigation', fakeAsync(() => {
    const pending = { ...loginInfo, authenticated: false, base64EncodedAuthenticationKey: undefined, onboarding: { onboardingComplete: false, totalSteps: 1, completedSteps: 0, progressPercent: 0, currentStep: 1, steps: [] } };
    const outcome = startLogin('whatever');
    tick();
    const req = http.expectOne(ENDPOINTS.authentication);
    req.flush(pending);
    flushMicrotasks();
    expect(navCtrl.navigateRoot).not.toHaveBeenCalled();
    expect(outcome.error?.authErrorKind).toBe('activation');
  }));

  it('login shouldRenewPassword: navega a change-password', fakeAsync(() => {
    const toRenew = { ...loginInfo, shouldRenewPassword: true };
    const outcome = startLogin('whatever');
    tick();
    const req = http.expectOne(ENDPOINTS.authentication);
    req.flush(toRenew);
    flushMicrotasks();
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith(['change-password']);
    expect(outcome.error?.authErrorKind).toBe('passwordRenew');
  }));

  it('login isTwoFactorAuthenticationRequired: navega a two-factor', fakeAsync(() => {
    const twoFa = { ...loginInfo, isTwoFactorAuthenticationRequired: true };
    const outcome = startLogin('whatever');
    tick();
    const req = http.expectOne(ENDPOINTS.authentication);
    req.flush(twoFa);
    flushMicrotasks();
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith(['two-factor']);
    expect(outcome.error?.authErrorKind).toBe('twoFactor');
  }));

  it('login network error (504): kind network', fakeAsync(() => {
    const outcome = startLogin('whatever');
    tick();
    const req = http.expectOne(ENDPOINTS.authentication);
    req.error(new ProgressEvent('timeout'), { status: 504, statusText: 'Gateway Timeout' });
    flushMicrotasks();
    expect(outcome.error?.authErrorKind).toBe('network');
  }));

  it('refresh rota ambos tokens y los guarda', fakeAsync(async () => {
    // login-info conserva el refresh token VIEJO del login; el vigente está en 'refreshToken'.
    await secureStore.set('login-info', { ...loginInfo, refreshToken: 'refresh-token-VIEJO' });
    await secureStore.set('token', 'access-token-123');
    await secureStore.set('refreshToken', 'refresh-token-123');

    const renewed = { base64EncodedAuthenticationKey: 'access-token-456', refreshToken: 'refresh-token-456' };
    service.refresh();
    tick();
    const req = http.expectOne(ENDPOINTS.refresh);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ refreshToken: 'refresh-token-123' });
    req.flush(renewed);
    flushMicrotasks();

    expect(await secureStore.get('token')).toBe('access-token-456');
    expect(await secureStore.get('refreshToken')).toBe('refresh-token-456');
  }));

  it('refresh concurrente: una sola petición para varias llamadas', fakeAsync(async () => {
    await secureStore.set('refreshToken', 'refresh-token-123');
    const a = service.refresh();
    const b = service.refresh();
    expect(a).toBe(b);
    tick();
    http.expectOne(ENDPOINTS.refresh).flush({ base64EncodedAuthenticationKey: 'n', refreshToken: 'm' });
    flushMicrotasks();
    http.expectNone(ENDPOINTS.refresh);
  }));

  it('refresh sin refreshToken falla', fakeAsync(async () => {
    await secureStore.set('login-info', loginInfo); // aunque login-info tenga uno, la fuente es 'refreshToken'
    await secureStore.remove('refreshToken');
    let error: unknown;
    try {
      await service.refresh();
    } catch (e) {
      error = e;
    }
    expect(error).toBeTruthy();
    http.verify();
  }));

  it('logout envia POST sin cuerpo con el token en el header y borra la sesion local', fakeAsync(async () => {
    // login-info conserva el token VIEJO del login; el vigente (tras un refresh) está en 'token'.
    await secureStore.set('login-info', { ...loginInfo, base64EncodedAuthenticationKey: 'access-token-VIEJO' });
    await secureStore.set('token', 'access-token-123');

    service.logout();
    tick();
    const req = http.expectOne(ENDPOINTS.logout);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    expect(req.request.headers.get('Authorization')).toBe('Basic access-token-123');
    expect(req.request.headers.get('Fineract-Platform-TenantId')).toBe(TENANT_HEADERS['Fineract-Platform-TenantId']);
    req.flush({ message: 'Logged out successfully', status: 'success' });
    flushMicrotasks();

    expect(navCtrl.navigateRoot).toHaveBeenCalledWith(['/login']);
    expect(service.authState.value).toBeFalse();
  }));

  describe('simpleLogin (identification file after activation)', () => {
    it('gives the client id of the user, which the server sends as clients[0]', () => {
      let result: any;
      service.simpleLogin('5512345678', 'secret').subscribe(r => (result = r));

      http.expectOne(ENDPOINTS.authentication).flush({ ...loginInfo, clients: [71] });

      expect(result.clientId).toBe(71);
      expect(result.base64EncodedAuthenticationKey).toBe('access-token-123');
    });

    it('has no client id for a user without clients', () => {
      let result: any;
      service.simpleLogin('5512345678', 'secret').subscribe(r => (result = r));

      http.expectOne(ENDPOINTS.authentication).flush({ ...loginInfo, clients: [] });

      expect(result.clientId).toBeUndefined();
    });
  });
});
