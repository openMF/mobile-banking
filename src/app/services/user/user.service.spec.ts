/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { UserService } from './user.service';
import { ENDPOINTS } from '@globals/endpoints';

describe('UserService', () => {
  let service: UserService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [UserService]
    });
    service = TestBed.inject(UserService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('changePassword: PUT /self/user con {password, repeatPassword} en texto plano', () => {
    service.changePassword({ pass: 'fake-password', repeatPass: 'fake-password' }).subscribe();

    const req = http.expectOne(ENDPOINTS.selfUser);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      password: 'fake-password',
      repeatPassword: 'fake-password'
    });
    req.flush({ officeId: 1, resourceId: 1, changes: { password: true } });
  });

  it('recoverPassword request: POST /self/password/request con {externalId, authenticationMode}', () => {
    service.recoverPassword({ externalId: 'dummy-client-id', authenticationMode: 'mobile' }, 'request').subscribe();

    const req = http.expectOne(`${ENDPOINTS.password}/request`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      externalId: 'dummy-client-id',
      authenticationMode: 'mobile'
    });
    req.flush(JSON.stringify({ requestId: 'req-123' }));
  });

  it('recoverPassword request: 200 en TEXTO PLANO del plugin -> éxito con { message } (no «Datos incorrectos»)', () => {
    let result: any;
    let failed = false;
    service.recoverPassword({ username: '5500000000' }, 'request').subscribe({
      next: r => (result = r),
      error: () => (failed = true)
    });

    const req = http.expectOne(`${ENDPOINTS.password}/request`);
    expect(req.request.responseType).toBe('text');
    req.flush('Self service forgot password request created.', { headers: { 'Content-Type': 'text/plain' } });

    expect(failed).toBeFalse();
    expect(result).toEqual({ message: 'Self service forgot password request created.' });
  });

  it('recoverPassword: un cuerpo JSON se sigue entregando como objeto', () => {
    let result: any;
    service.recoverPassword({ username: '5500000000' }, 'request').subscribe(r => (result = r));
    http.expectOne(`${ENDPOINTS.password}/request`).flush('{"requestId":"req-123"}');
    expect(result).toEqual({ requestId: 'req-123' });
  });

  it('recoverPassword: un error HTTP (usuario no encontrado) sigue llegando como error', () => {
    let status = 0;
    service.recoverPassword({ username: '5500000000' }, 'request').subscribe({ error: ({ status: code }) => (status = code) });
    http.expectOne(`${ENDPOINTS.password}/request`).flush('{"developerMessage":"not found"}', { status: 404, statusText: 'Not Found' });
    expect(status).toBe(404);
  });

  it('parseTextOrJson: vacío, texto, JSON y JSON roto', () => {
    expect(UserService.parseTextOrJson('')).toEqual({});
    expect(UserService.parseTextOrJson(null)).toEqual({});
    expect(UserService.parseTextOrJson('ok')).toEqual({ message: 'ok' });
    expect(UserService.parseTextOrJson(' {"a":1} ')).toEqual({ a: 1 });
    expect(UserService.parseTextOrJson('{roto')).toEqual({ message: '{roto' });
  });

  it('recoverPassword renew: POST /self/password/renew con {externalAuthenticationToken, password, repeatPassword}', () => {
    service.recoverPassword({
      externalAuthenticationToken: 'fake-token',
      password: 'fake-password',
      repeatPassword: 'fake-password'
    }, 'renew').subscribe();

    const req = http.expectOne(`${ENDPOINTS.password}/renew`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      externalAuthenticationToken: 'fake-token',
      password: 'fake-password',
      repeatPassword: 'fake-password'
    });
    req.flush(JSON.stringify({ officeId: 1, resourceId: 1, changes: { password: true } }));
  });

  describe('renewPassword', () => {
    const body = { externalAuthenticationToken: '228976', password: 'fake-password', repeatPassword: 'fake-password' };
    const renew = () => http.expectOne(`${ENDPOINTS.password}/renew`);
    const refused = { status: 400, statusText: 'Bad Request' };
    const refusal = (parameterName: string) => JSON.stringify({
      userMessageGlobalisationCode: 'validation.msg.validation.errors.exist',
      errors: [{ userMessageGlobalisationCode: 'error.msg.parameter.unsupported', parameterName }]
    });

    it('envía el usuario con el código; sin usuario, el cuerpo de siempre', () => {
      service.renewPassword(body, '5500000000').subscribe();
      const known = renew();
      expect(known.request.body).toEqual({ username: '5500000000', ...body });
      known.flush('{}');

      service.renewPassword(body).subscribe();
      const unknown = renew();
      expect(unknown.request.body).toEqual(body);
      unknown.flush('{}');
    });

    it('un servidor anterior que no acepta el usuario: repite una vez sin él', () => {
      let done = false;
      service.renewPassword(body, '5500000000').subscribe(() => (done = true));
      renew().flush(refusal('username'), refused);
      const again = renew();
      expect(again.request.body).toEqual(body);
      again.flush('{}');
      expect(done).toBeTrue();
    });

    it('cualquier otro error llega a la pantalla y no se repite (cada código incorrecto cuenta)', () => {
      let errors = 0;
      const failed = { error: () => errors++ };
      service.renewPassword(body, '5500000000').subscribe(failed);
      renew().flush(JSON.stringify({
        errors: [{ userMessageGlobalisationCode: 'error.msg.self.service.password.renew.token.invalid' }]
      }), { status: 403, statusText: 'Forbidden' });
      service.renewPassword(body, '5500000000').subscribe(failed);
      renew().flush(refusal('password'), refused);
      expect(errors).toBe(2);
    });
  });
});
