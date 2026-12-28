/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { ModalController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { HelpersService } from '@services/helpers/helpers.service';
import { StepUpService } from '@services/stepup/step-up.service';
import { TransactionPinService } from '@services/transaction-pin/transaction-pin.service';
import { TransactionPinPage } from './transaction-pin.page';

describe('TransactionPinPage', () => {
  let page: TransactionPinPage;
  let pinService: any;
  let stepUp: any;
  let modalController: any;
  let helpers: any;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const fillAccountField = (value: string) => {
    page.onPasswordInput(new CustomEvent('ionInput', { detail: { value } }));
    page.submitPassword();
  };
  const activeStatus = { enabled: true, status: 'ACTIVE', retryAfterSeconds: null } as any;

  beforeEach(() => {
    pinService = jasmine.createSpyObj('TransactionPinService', ['getStatus', 'enroll', 'change', 'resetConfirm']);
    pinService.getStatus.and.returnValue(Promise.resolve({ ...activeStatus, status: 'NOT_ENROLLED' }));
    stepUp = jasmine.createSpyObj('StepUpService', ['getConfig', 'startChallenge']);
    stepUp.getConfig.and.returnValue(Promise.resolve({ availableChannels: ['SMS'], otpLength: 6 }));
    stepUp.startChallenge.and.returnValue(Promise.resolve({ challengeId: 'c1', maskedDestination: '••12', attemptsRemaining: 5 }));
    const modal = { present: () => Promise.resolve(), onDidDismiss: () => Promise.resolve({ data: { accept: true, stepUpToken: 'grant' } }) };
    modalController = { create: jasmine.createSpy('create').and.returnValue(Promise.resolve(modal)) };
    helpers = jasmine.createSpyObj('HelpersService', ['showActionAlert', 'showErrorMessage']);
    helpers.showActionAlert.and.returnValue(Promise.resolve());
    const route: any = { snapshot: { queryParamMap: { get: () => null } } };
    const translate: any = { instant: (k: string) => k };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: route },
        { provide: ModalController, useValue: modalController },
        { provide: TranslateService, useValue: translate },
        { provide: HelpersService, useValue: helpers },
        { provide: StepUpService, useValue: stepUp },
        { provide: TransactionPinService, useValue: pinService },
        { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } }
      ]
    });
    page = TestBed.runInInjectionContext(() => new TransactionPinPage());
  });

  it('cambio con la clave dinámica obligatoria y sin activar: ofrece activarla y no pide nada', async () => {
    pinService.getStatus.and.resolveTo({ ...activeStatus, authenticatorAlways: true });
    helpers.showActionAlert.and.resolveTo('secondary');
    await page.loadStatus();
    await page.startChange();
    expect(helpers.showActionAlert.calls.mostRecent().args[0]).toBe('Activate your dynamic key');
    expect(page.mode).toBeNull();
    expect(page.submitting).toBeFalse();
    expect(stepUp.startChallenge).not.toHaveBeenCalled();

    stepUp.getConfig.and.resolveTo({ availableChannels: ['TOTP'], otpLength: 6 });
    await page.startChange();
    expect(page.mode).toBe('change');
    expect(page.step).toBe('current');
  });

  it('demasiados códigos: avisa, cierra el flujo y olvida los NIP', async () => {
    stepUp.startChallenge.and.rejectWith({ status: 429, error: { userMessageGlobalisationCode: 'error.msg.selfservice.stepup.rate.limited', retryAfterSeconds: 900 } });
    await page.loadStatus();
    page.start('enroll');
    page.onPinCompleted('284719');
    page.onPinCompleted('284719');
    fillAccountField('secret');
    await tick();
    await tick();
    expect(helpers.showErrorMessage.calls.mostRecent().args[0]).toBe('You requested too many codes');
    expect(page.mode).toBeNull();
    expect(page.password).toBe('');
    expect(pinService.enroll).not.toHaveBeenCalled();
  });

  it('alta: NIP débil se rechaza antes de pedir el código', async () => {
    await page.loadStatus();
    page.start('enroll');
    page.onPinCompleted('123456');
    expect(page.error).toBe('Transaction PIN cannot be a sequence');
    expect(page.step).toBe('new');
    expect(stepUp.startChallenge).not.toHaveBeenCalled();
  });

  it('alta: confirmación distinta vuelve a pedir el NIP', async () => {
    await page.loadStatus();
    page.start('enroll');
    page.onPinCompleted('284719');
    page.onPinCompleted('284710');
    expect(page.step).toBe('new');
    expect(page.error).toBe('PINs do not match');
  });

  it('alta completa: código de MANAGE_TRANSACTION_PIN y luego enroll con el token', async () => {
    pinService.enroll.and.returnValue(Promise.resolve({ status: 'ACTIVE', changedAt: '' }));
    await page.loadStatus();
    page.start('enroll');
    page.onPinCompleted('284719');
    page.onPinCompleted('284719');
    expect(page.step).toBe('password');
    expect(page.stepNumber).toBe(3);
    expect(stepUp.startChallenge).not.toHaveBeenCalled();
    fillAccountField('secreta');
    await tick(); await tick(); await tick();
    expect(stepUp.startChallenge).toHaveBeenCalledWith('MANAGE_TRANSACTION_PIN', {}, 'SMS');
    expect(pinService.enroll).toHaveBeenCalledWith('284719', '284719', 'secreta', 'grant');
    expect(page.password).toBe('');
    expect(page.mode).toBeNull();
  });

  it('cambio con NIP actual incorrecto vuelve al paso del NIP actual', async () => {
    pinService.getStatus.and.returnValue(Promise.resolve(activeStatus));
    pinService.change.and.returnValue(Promise.reject({ status: 403, error: { userMessageGlobalisationCode: 'error.msg.selfservice.transaction.pin.invalid', attemptsRemaining: 4 } }));
    await page.loadStatus();
    page.start('change');
    page.onPinCompleted('907314');
    page.onPinCompleted('284719');
    page.onPinCompleted('284719');
    fillAccountField('secreta');
    await tick(); await tick(); await tick();
    expect(pinService.change).toHaveBeenCalledWith('907314', '284719', '284719', 'secreta', 'grant');
    expect(page.step).toBe('current');
    expect(page.error).toContain('Incorrect transaction PIN');
  });

  const apiError = (code: string, extra: object = {}) => ({ status: 403, error: { userMessageGlobalisationCode: `error.msg.selfservice.${code}`, ...extra } });

  const enrollUntilPassword = async () => {
    await page.loadStatus();
    page.start('enroll');
    page.onPinCompleted('284719');
    page.onPinCompleted('284719');
  };

  it('contraseña incorrecta: conserva el NIP y el código, y solo pide la contraseña otra vez', async () => {
    pinService.enroll.and.returnValues(
      Promise.reject(apiError('transaction.pin.password.invalid')), Promise.resolve({ status: 'ACTIVE', changedAt: '' })
    );
    await enrollUntilPassword();
    fillAccountField('mala');
    await tick(); await tick(); await tick();
    expect(page.step).toBe('password');
    expect(page.error).toBe('Incorrect password');
    expect(page.password).toBe('');

    fillAccountField('buena');
    await tick(); await tick(); await tick();
    expect(pinService.enroll.calls.mostRecent().args).toEqual(['284719', '284719', 'buena', 'grant']);
    expect(stepUp.startChallenge).toHaveBeenCalledTimes(1);
    expect(page.mode).toBeNull();
  });

  it('código vencido mientras corregía la contraseña: el siguiente intento pide otro', async () => {
    pinService.enroll.and.returnValues(
      Promise.reject(apiError('stepup.invalid')), Promise.resolve({ status: 'ACTIVE', changedAt: '' })
    );
    await enrollUntilPassword();
    fillAccountField('buena');
    await tick(); await tick(); await tick();
    expect(page.step).toBe('password');
    page.submitPassword();
    await tick(); await tick(); await tick();
    expect(stepUp.startChallenge).toHaveBeenCalledTimes(2);
    expect(page.mode).toBeNull();
  });

  it('demasiadas contraseñas incorrectas: termina el flujo y borra lo capturado', async () => {
    pinService.enroll.and.returnValue(Promise.reject(apiError('transaction.pin.password.locked', { retryAfterSeconds: 900 })));
    await enrollUntilPassword();
    fillAccountField('mala');
    await tick(); await tick(); await tick();
    expect(page.mode).toBeNull();
    expect(page.password).toBe('');
    expect(helpers.showErrorMessage).toHaveBeenCalledWith('Too many incorrect passwords', 'Try again in {{minutes}} min.');
  });

  it('sin contraseña no envía nada', async () => {
    await enrollUntilPassword();
    page.submitPassword();
    expect(stepUp.getConfig).not.toHaveBeenCalled();
  });

  it('recuperación usa RESET_TRANSACTION_PIN', async () => {
    pinService.getStatus.and.returnValue(Promise.resolve({ ...activeStatus, status: 'TEMPORARILY_LOCKED' }));
    pinService.resetConfirm.and.returnValue(Promise.resolve({ status: 'ACTIVE', changedAt: '' }));
    await page.loadStatus();
    expect(page.canReset).toBeTrue();
    expect(page.canChange).toBeFalse();
    page.start('reset');
    page.onPinCompleted('530926');
    page.onPinCompleted('530926');
    await tick(); await tick(); await tick();
    expect(stepUp.startChallenge).toHaveBeenCalledWith('RESET_TRANSACTION_PIN', {}, 'SMS');
    expect(pinService.resetConfirm).toHaveBeenCalledWith('530926', '530926', 'grant');
  });
});
