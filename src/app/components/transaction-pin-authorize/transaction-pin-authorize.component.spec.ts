/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { TransactionPinService } from '@services/transaction-pin/transaction-pin.service';
import { TransactionPinAuthorizeComponent } from './transaction-pin-authorize.component';

describe('TransactionPinAuthorizeComponent', () => {
  let component: TransactionPinAuthorizeComponent;
  let modal: any;
  let stepUp: any;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));

  beforeEach(() => {
    modal = { dismiss: jasmine.createSpy('dismiss') };
    stepUp = jasmine.createSpyObj('TransactionPinService', ['verifyAuthorization']);
    const translate: any = { instant: (key: string, p?: any) => (p ? `${key}:${JSON.stringify(p)}` : key) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: modal },
        { provide: TransactionPinService, useValue: stepUp },
        { provide: TranslateService, useValue: translate },
        { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new TransactionPinAuthorizeComponent());
    component.challengeId = 'ch-1';
  });

  it('NIP correcto → dismiss con el authorizationToken', async () => {
    stepUp.verifyAuthorization.and.returnValue(Promise.resolve({ status: 'AUTHORIZED', authorizationToken: 'grant', expiresIn: 60, additionalFactorReason: null }));
    component.onCompleted('284719');
    await tick();
    expect(stepUp.verifyAuthorization).toHaveBeenCalledWith('ch-1', '284719');
    expect(modal.dismiss).toHaveBeenCalledWith({ accept: true, authorizationToken: 'grant' });
  });

  it('NIP correcto con factor adicional pendiente → dismiss sin token', async () => {
    stepUp.verifyAuthorization.and.returnValue(Promise.resolve({ status: 'PENDING_ADDITIONAL_FACTOR', authorizationToken: null, expiresIn: 120, additionalFactorReason: 'amount.threshold' }));
    component.onCompleted('284719');
    await tick();
    expect(modal.dismiss).toHaveBeenCalledWith({ accept: true, pendingAdditionalFactor: true, additionalFactorReason: 'amount.threshold' });
  });

  it('autorización vencida → cierra con reason expired', async () => {
    stepUp.verifyAuthorization.and.returnValue(Promise.reject({ status: 403, error: { userMessageGlobalisationCode: 'error.msg.selfservice.transaction.authorization.expired' } }));
    component.onCompleted('284719');
    await tick();
    expect(modal.dismiss).toHaveBeenCalledWith({ accept: false, reason: 'expired' });
  });

  it('NIP incorrecto → sigue abierto con los intentos restantes', async () => {
    stepUp.verifyAuthorization.and.returnValue(Promise.reject({ status: 403, error: { userMessageGlobalisationCode: 'error.msg.selfservice.transaction.pin.invalid', attemptsRemaining: 2 } }));
    component.onCompleted('000001');
    await tick();
    expect(modal.dismiss).not.toHaveBeenCalled();
    expect(component.attemptsRemaining).toBe(2);
    expect(component.error).toContain('Incorrect transaction PIN');
    expect(component.error).not.toContain('000001');
  });

  it('bloqueado → cierra con reason locked', async () => {
    stepUp.verifyAuthorization.and.returnValue(Promise.reject({ status: 429, error: { userMessageGlobalisationCode: 'error.msg.selfservice.transaction.pin.locked', retryAfterSeconds: 1800 } }));
    component.onCompleted('000001');
    await tick();
    expect(modal.dismiss).toHaveBeenCalledWith({ accept: false, reason: 'locked', retryAfterSeconds: 1800 });
  });

  it('olvidé mi NIP y cancelar cierran sin token', () => {
    component.onForgot();
    expect(modal.dismiss).toHaveBeenCalledWith({ accept: false, reason: 'forgot' });
    component.onCancel();
    expect(modal.dismiss).toHaveBeenCalledWith({ accept: false, reason: 'cancel' });
  });
});
