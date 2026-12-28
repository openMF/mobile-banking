/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { ComponentFixture} from '@angular/core/testing';
import { TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular/lazy';

import { RenewPasswordPage, RENEW_PASSWORD_NOT_ALLOWED } from './renew-password.page';

describe('RenewPasswordPage', () => {
  let component: RenewPasswordPage;
  let fixture: ComponentFixture<RenewPasswordPage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ RenewPasswordPage ],
      imports: [IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(RenewPasswordPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('RenewPasswordPage (lógica pura)', () => {
  it('toRenewBody: cuerpo del contrato {externalAuthenticationToken, password, repeatPassword}, sin shaded ni token', () => {
    const body = RenewPasswordPage.toRenewBody({ token: ' 228976 ', password: 'fake-password', repeatPassword: 'fake-password' });
    expect(body).toEqual({ externalAuthenticationToken: '228976', password: 'fake-password', repeatPassword: 'fake-password' });
    expect(Object.keys(body)).not.toContain('shaded');
    expect(Object.keys(body)).not.toContain('token');
  });

  it('errorCode: lee el código de un cuerpo en texto (responseType text)', () => {
    const error = { error: JSON.stringify({ errors: [{ userMessageGlobalisationCode: 'error.msg.self.service.password.renew.token.expired' }] }) };
    expect(RenewPasswordPage.errorCode(error)).toBe('error.msg.self.service.password.renew.token.expired');
  });

  it('errorCode: lee el código de un cuerpo ya parseado y del nivel superior', () => {
    expect(RenewPasswordPage.errorCode({ error: { userMessageGlobalisationCode: 'error.msg.password.already.used' } }))
      .toBe('error.msg.password.already.used');
  });

  it('errorCode: sin cuerpo o con texto plano -> cadena vacía', () => {
    expect(RenewPasswordPage.errorCode({})).toBe('');
    expect(RenewPasswordPage.errorCode({ error: 'Bad Request' })).toBe('');
  });
});

describe('RenewPasswordPage: caracteres y longitud de la contraseña', () => {
  const clean = (value: string) => value.replace(RENEW_PASSWORD_NOT_ALLOWED, '');

  it('conserva letras, números y símbolos como . # ! $', () => {
    expect(clean('Fina.bien#2026!$')).toBe('Fina.bien#2026!$');
    expect(clean('a%&*-_@+=?/()[]{}<>,;:~^|')).toBe('a%&*-_@+=?/()[]{}<>,;:~^|');
  });

  it('quita espacios, acentos, ñ y emoji', () => {
    expect(clean('Año 2026 é😀')).toBe('Ao2026');
  });

});
