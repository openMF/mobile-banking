/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { AlertController, LoadingController, ModalController, NavController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { UserService } from '@services/user/user.service';
import { CryptoService } from '@globals/utils/crypto.service';
import { AlertQuestion, HelpersService } from './helpers.service';

describe('HelpersService: ventanas con el diseño actual', () => {
  let service: HelpersService;
  let options: any;
  let alert: any;
  let finish: (role: string) => void;
  let modals: jasmine.SpyObj<ModalController>;
  let saved: string | null;
  let nav: jasmine.SpyObj<NavController>;

  beforeEach(() => {
    const closed = new Promise<{ role: string }>(resolve => finish = role => resolve({ role }));
    alert = {
      message: '', classList: { add: jasmine.createSpy('add') }, present: () => Promise.resolve(), onDidDismiss: () => closed,
      dismiss: jasmine.createSpy('dismiss').and.callFake((_data: unknown, role: string) => { finish(role); return Promise.resolve(true); })
    };
    modals = jasmine.createSpyObj('ModalController', ['create']);
    nav = jasmine.createSpyObj('NavController', ['navigateRoot']);
    TestBed.configureTestingModule({
      providers: [
        { provide: AlertController, useValue: { create: (o: unknown) => { options = o; return Promise.resolve(alert); } } },
        { provide: LoadingController, useValue: {} },
        { provide: ModalController, useValue: modals },
        { provide: NavController, useValue: nav },
        { provide: SecureStoreService, useValue: { get: () => Promise.resolve(saved) } },
        { provide: UserService, useValue: {} },
        { provide: TranslateService, useValue: { get: (k: string | string[]) =>
          of(Array.isArray(k) ? Object.fromEntries(k.map(x => [x, x])) : k) } }
      ]
    });
    service = TestBed.inject(HelpersService);
  });

  const settle = () => new Promise(resolve => setTimeout(resolve));

  it('showAlert resuelve con la acción principal y rechaza con cualquier otra salida', async () => {
    const yes = service.showAlert('Eliminar', '¿Eliminar?', { danger: true });
    await settle();
    expect(options.cssClass).toContain('fb-alert--danger');
    finish('accept');
    expect(await yes).toBe('Accept');
  });

  it('showAlert rechaza al volver', async () => {
    const no = service.showAlert('Título', '¿Seguir?');
    await settle();
    finish('backdrop');
    await expectAsync(no).toBeRejectedWith('Cancel');
  });

  it('askInAlert no se cierra con un dato vacío o rechazado, y sí con uno correcto', async () => {
    const submit = jasmine.createSpy('submit').and.callFake((v: string) => Promise.resolve(v === 'bien' ? null : 'Error'));
    const question: AlertQuestion = {
      title: 'T', text: 'M', placeholder: 'P', required: 'Falta', action: 'Ok', type: 'text', maxlength: 10, autocomplete: 'off', submit
    };
    const done = service.askInAlert(question);
    await settle();
    const press = async (value: string) => { expect(options.buttons[0].handler({ value })).toBeFalse(); await settle(); };
    await press(' ');
    expect(submit).not.toHaveBeenCalled();
    expect(alert.message).toBe('Falta');
    await press('mal');
    expect(alert.message).toBe('Error');
    expect(alert.dismiss).not.toHaveBeenCalled();
    await press('bien');
    expect(await done).toBeTrue();
  });

  it('el aviso de inactividad no aparece si se cerró mientras se creaba', async () => {
    const modal = jasmine.createSpyObj('HTMLIonModalElement', ['present', 'dismiss', 'remove']);
    modals.create.and.resolveTo(modal);
    service.openSessionWarning(30, () => undefined).close();
    await settle();
    expect(modal.present).not.toHaveBeenCalled();
    expect(modal.remove).toHaveBeenCalled();
  });

  it('readStoredUser abre el usuario guardado con cualquiera de las dos llaves', async () => {
    const secret = 'secreto-1';
    const user = JSON.stringify({ username: 'ana' });
    for (const key of [secret, await CryptoService.sha256(secret)]) {
      saved = await CryptoService.aesEncrypt(user, key);
      expect((await service.readStoredUser(secret))?.username).toBe('ana');
    }
    expect(await service.readStoredUser('otro')).toBeNull();
  });

  it('acceso bloqueado: «Recuperar acceso» abre «Recupera tu acceso» con el número escrito', async () => {
    const done = service.blockYourAccountMessage('5500000000');
    await settle();
    finish('primary');
    await done;
    expect(nav.navigateRoot).toHaveBeenCalledOnceWith(['/forgot-password'], { state: { username: '5500000000' } });
  });

  it('acceso bloqueado: «Ahora no» se queda en el inicio de sesión', async () => {
    const done = service.blockYourAccountMessage('5500000000');
    await settle();
    finish('secondary');
    await done;
    expect(nav.navigateRoot).not.toHaveBeenCalled();
  });
});
