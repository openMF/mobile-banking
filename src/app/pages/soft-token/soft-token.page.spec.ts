/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NavController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { TransactionAuthorizationFlowService } from '@components/transaction-pin-authorize/transaction-authorization-flow.service';
import { DynamicKeyService } from '@services/dynamic-key/dynamic-key.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { AuthenticationService } from '@services/user/authentication.service';
import { SoftTokenPage } from './soft-token.page';

describe('SoftTokenPage («Clave dinámica»)', () => {
  const USER = '5500000000';
  let page: SoftTokenPage;
  let keys: jasmine.SpyObj<DynamicKeyService>;
  let flow: jasmine.SpyObj<TransactionAuthorizationFlowService>;
  let helpers: jasmine.SpyObj<HelpersService>;
  let signedIn: boolean;
  let here: boolean;

  beforeEach(() => {
    signedIn = true;
    here = false;
    keys = jasmine.createSpyObj('DynamicKeyService',
      ['getStatus', 'reconcile', 'hasKey', 'currentCode', 'begin', 'confirm', 'remove', 'newRecoveryCodes']);
    keys.getStatus.and.resolveTo({ available: true, status: 'NONE', recoveryCodesRemaining: 0, exclusive: true, confirmedAt: null });
    keys.hasKey.and.callFake(() => Promise.resolve(here));
    keys.currentCode.and.resolveTo('012345');
    flow = jasmine.createSpyObj('TransactionAuthorizationFlowService', ['requestOtpToken']);
    helpers = jasmine.createSpyObj('HelpersService', ['readStoredUser', 'showErrorMessage', 'showActionAlert', 'showAlert']);
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicKeyService, useValue: keys },
        { provide: TransactionAuthorizationFlowService, useValue: flow },
        { provide: HelpersService, useValue: helpers },
        { provide: AuthenticationService, useValue: { isAuthenticated: () => signedIn } },
        { provide: SecureStoreService, useValue: { get: () => Promise.resolve(USER) } },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        { provide: NavController, useValue: jasmine.createSpyObj('NavController', ['navigateBack']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } }
      ]
    });
    page = TestBed.runInInjectionContext(() => new SoftTokenPage());
  });

  afterEach(() => page.ngOnDestroy());

  it('muestra lo que corresponde según el servidor, la sesión y este teléfono', async () => {
    await page.load();
    expect(page.view).toBe('activate');
    keys.getStatus.and.resolveTo({ available: true, status: 'ACTIVE', recoveryCodesRemaining: 9, exclusive: true, confirmedAt: null });
    await page.load();
    expect(page.view).toBe('moved');
    keys.getStatus.and.resolveTo({ available: false, status: 'NONE', recoveryCodesRemaining: 0, exclusive: true, confirmedAt: null });
    await page.load();
    expect(page.view).toBe('unavailable');
    keys.getStatus.and.rejectWith({ status: 0 });
    await page.load();
    expect(page.view).toBe('error');
    here = true;
    await page.load();
    expect(page.view).withContext('sin conexión, la clave de este teléfono sigue sirviendo').toBe('password');
    signedIn = false;
    here = false;
    await page.load();
    expect(page.view).toBe('signin');
  });

  it('la contraseña muestra la clave; al ocultarla se pide otra vez', async () => {
    here = true;
    await page.load();
    helpers.readStoredUser.and.resolveTo(null);
    page.secret = 'mala';
    await page.unlock();
    expect(page.view).toBe('password');
    expect(page.error).toContain('Incorrect password');
    helpers.readStoredUser.and.resolveTo({ username: USER } as never);
    page.secret = 'buena';
    await page.unlock();
    await Promise.resolve();
    expect(page.view).toBe('code');
    expect(page.groups).toEqual(['012', '345']);
    expect(page.secret).toBe('');
    page.lock();
    expect(page.view).toBe('password');
    expect(page.code).toBeNull();
  });

  it('activar: secreto → código por correo o SMS → códigos de recuperación', async () => {
    await page.load();
    flow.requestOtpToken.and.resolveTo('token');
    keys.confirm.and.resolveTo(['ABCDE-FGHJK']);
    await page.activate();
    expect(keys.begin).toHaveBeenCalledBefore(flow.requestOtpToken);
    expect(keys.confirm).toHaveBeenCalledOnceWith(USER, 'token');
    expect(page.view).toBe('recovery');
    expect(page.recoveryCodes).toEqual(['ABCDE-FGHJK']);
    page.finishRecovery();
    expect(page.recoveryCodes).toEqual([]);
    expect(page.view).toBe('code');
  });

  it('cancelar el código no activa ni quita nada', async () => {
    await page.load();
    flow.requestOtpToken.and.resolveTo(null);
    await page.activate();
    await page.move();
    expect(keys.confirm).not.toHaveBeenCalled();
    expect(keys.remove).not.toHaveBeenCalled();
    expect(page.view).toBe('activate');
  });
});
