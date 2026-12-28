/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ENDPOINTS } from '@globals/endpoints';
import { DYNAMIC_KEYS, SecureStoreService } from '@services/secure-store/secure-store.service';
import { StepUpService } from '@services/stepup/step-up.service';
import { DynamicKeyService, DynamicKeyStatus } from './dynamic-key.service';
import { base32Decode, totpCode, totpSecondsLeft, totpStep } from './totp';

/** RFC 6238, appendix B (SHA-1), last 6 digits. */
const RFC_KEY = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('TOTP (RFC 6238)', () => {
  it('coincide con los vectores del estándar, con ceros a la izquierda', async () => {
    for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']] as const) {
      expect(await totpCode(RFC_KEY, totpStep(seconds * 1000))).toBe(code);
    }
  });

  it('Base32 y cuenta regresiva', () => {
    expect(new TextDecoder().decode(base32Decode('gezd gnbv gy3t qojq'))).toBe('1234567890');
    expect(() => base32Decode('ABC1')).toThrowError();
    expect(totpSecondsLeft(60_000)).toBe(30);
    expect(totpSecondsLeft(89_999)).toBe(1);
  });
});

describe('DynamicKeyService', () => {
  const USER = '5500000000';
  const status = (value: DynamicKeyStatus['status'], available = true): DynamicKeyStatus =>
    ({ available, status: value, recoveryCodesRemaining: 0, exclusive: true, confirmedAt: null });
  let service: DynamicKeyService;
  let store: Record<string, any>;
  let stepUp: jasmine.SpyObj<StepUpService>;
  let http: HttpTestingController;

  beforeEach(() => {
    store = { username: USER };
    stepUp = jasmine.createSpyObj('StepUpService', ['verify']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: StepUpService, useValue: stepUp },
        { provide: SecureStoreService, useValue: {
          get: (k: string) => Promise.resolve(store[k] ? structuredClone(store[k]) : null),
          set: (k: string, v: unknown) => { store[k] = v; return Promise.resolve(); }
        } }
      ]
    });
    service = TestBed.inject(DynamicKeyService);
    http = TestBed.inject(HttpTestingController);
  });

  const withKey = (usedStep = 0) => { store[DYNAMIC_KEYS] = { [USER]: { secret: RFC_KEY, active: true, usedStep } }; };

  it('activar: guarda el secreto como pendiente y lo activa cuando el servidor acepta el código', async () => {
    const started = service.begin(USER);
    http.expectOne(ENDPOINTS.dynamicKeyEnrollment).flush({ secret: RFC_KEY });
    await started;
    expect(await service.hasKey(USER)).toBeFalse();

    const confirmed = service.confirm(USER, 'token-1');
    await new Promise(resolve => setTimeout(resolve, 20));
    const request = http.expectOne(ENDPOINTS.dynamicKeyConfirm);
    expect(request.request.headers.get('X-Step-Up-Token')).toBe('token-1');
    expect(request.request.body.code).toMatch(/^\d{6}$/);
    request.flush({ recoveryCodes: ['ABCDE-FGHJK'] });
    expect(await confirmed).toEqual(['ABCDE-FGHJK']);
    expect(await service.hasKey(USER)).toBeTrue();
  });

  it('reconcile: activa la pendiente que el servidor ya activó y olvida la que quitó', async () => {
    store[DYNAMIC_KEYS] = { [USER]: { secret: RFC_KEY, active: false, usedStep: 0 }, otra: { secret: RFC_KEY, active: true, usedStep: 0 } };
    await service.reconcile(USER, status('ACTIVE'));
    expect(await service.hasKey(USER)).toBeTrue();
    await service.reconcile(USER, status('NONE', false));
    expect(await service.hasKey(USER)).withContext('la función apagada no borra la clave').toBeTrue();
    await service.reconcile(USER, status('NONE'));
    expect(await service.hasKey(USER)).toBeFalse();
    expect(await service.hasKey('otra')).toBeTrue();
  });

  it('no muestra una clave ya usada: espera la siguiente', async () => {
    withKey(100);
    expect(await service.currentCode(USER, 100 * 30_000)).toBeNull();
    expect(await service.currentCode(USER, 101 * 30_000)).toMatch(/^\d{6}$/);
  });

  it('contesta el challenge sola; si la banca en línea ya usó esa clave, prueba una vez la siguiente', async () => {
    withKey();
    stepUp.verify.and.returnValues(
      Promise.reject({ status: 400, error: { userMessageGlobalisationCode: 'error.msg.selfservice.stepup.otp.invalid' } }),
      Promise.resolve({ stepUpToken: 'ok', action: '', expiresAt: '' }));
    expect(await service.verifyChallenge('7')).toBe('ok');
    const [first, second] = stepUp.verify.calls.allArgs();
    expect(first[1]).not.toBe(second[1]);
    expect(store[DYNAMIC_KEYS][USER].usedStep).toBeGreaterThanOrEqual(totpStep(Date.now()));
  });

  it('varias operaciones seguidas: dice cuánto falta para la siguiente clave', async () => {
    withKey(101);
    expect(await service.waitForCode(100 * 30_000 + 10_000)).toBe(20_000);
    expect(await service.waitForCode(101 * 30_000)).toBe(0);
  });

  it('sin clave en este teléfono no contesta nada', async () => {
    expect(await service.verifyChallenge('7')).toBeNull();
    expect(stepUp.verify).not.toHaveBeenCalled();
  });
});
