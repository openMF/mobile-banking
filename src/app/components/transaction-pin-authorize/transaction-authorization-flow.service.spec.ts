/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ModalController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { DynamicKeyService } from '@services/dynamic-key/dynamic-key.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { StepUpService } from '@services/stepup/step-up.service';
import { TransactionPinService } from '@services/transaction-pin/transaction-pin.service';
import { TransactionAuthorizationFlowService } from './transaction-authorization-flow.service';

describe('TransactionAuthorizationFlowService', () => {
  let flow: TransactionAuthorizationFlowService;
  let pin: any;
  let stepUp: any;
  let helpers: any;
  let router: any;
  let modals: any;
  let answers: any[];
  let dynamicKey: any;
  const PAYLOAD = { beneficiaryId: 7 };

  beforeEach(() => {
    answers = [];
    pin = jasmine.createSpyObj('TransactionPinService', ['getStatus', 'createAuthorization', 'completeAdditionalFactor']);
    pin.getStatus.and.returnValue(Promise.resolve({ enabled: true, status: 'ACTIVE', protectedActions: ['DELETE_BENEFICIARY'] }));
    pin.createAuthorization.and.returnValue(Promise.resolve({ challengeId: 'auth-1' }));
    stepUp = jasmine.createSpyObj('StepUpService', ['getConfig', 'startChallenge']);
    stepUp.getConfig.and.returnValue(Promise.resolve({ availableChannels: ['EMAIL'], otpLength: 6 }));
    stepUp.startChallenge.and.returnValue(Promise.resolve({ challengeId: 'otp-1' }));
    dynamicKey = jasmine.createSpyObj('DynamicKeyService', ['verifyChallenge', 'waitForCode']);
    dynamicKey.waitForCode.and.resolveTo(0);
    dynamicKey.verifyChallenge.and.resolveTo(null);
    helpers = jasmine.createSpyObj('HelpersService', ['showErrorMessage', 'showActionAlert']);
    router = jasmine.createSpyObj('Router', ['navigate']);
    modals = {
      create: jasmine.createSpy('create').and.callFake(() => Promise.resolve({
        present: () => Promise.resolve(), onDidDismiss: () => Promise.resolve({ data: answers.shift() })
      }))
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: modals },
        { provide: HelpersService, useValue: helpers },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        { provide: Router, useValue: router },
        { provide: StepUpService, useValue: stepUp },
        { provide: DynamicKeyService, useValue: dynamicKey },
        { provide: TransactionPinService, useValue: pin }
      ]
    });
    flow = TestBed.inject(TransactionAuthorizationFlowService);
  });

  it('operación no protegida, o servidor sin NIP → se envía sin autorización', async () => {
    expect(await flow.authorizeIfRequired('ADD_BENEFICIARY', {}, '')).toEqual({ kind: 'not-required' });
    pin.getStatus.and.returnValue(Promise.reject(new Error('404')));
    expect(await flow.authorizeIfRequired('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'not-required' });
    expect(pin.createAuthorization).not.toHaveBeenCalled();
  });

  it('NIP correcto → token ligado a la operación y a su payload', async () => {
    answers = [{ accept: true, authorizationToken: 'tok' }];
    expect(await flow.authorizeIfRequired('DELETE_BENEFICIARY', PAYLOAD, 'Ana')).toEqual({ kind: 'authorized', token: 'tok' });
    expect(pin.createAuthorization).toHaveBeenCalledWith('DELETE_BENEFICIARY', PAYLOAD);
  });

  it('factor adicional: código de la misma operación y payload, con el motivo', async () => {
    answers = [{ accept: true, pendingAdditionalFactor: true, additionalFactorReason: 'amount.daily.threshold' }, { accept: true, stepUpToken: 'otp' }];
    pin.completeAdditionalFactor.and.returnValue(Promise.resolve({ status: 'AUTHORIZED', authorizationToken: 'tok' }));
    expect(await flow.authorize('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'authorized', token: 'tok' });
    expect(stepUp.startChallenge).toHaveBeenCalledWith('DELETE_BENEFICIARY', PAYLOAD, 'EMAIL');
    expect(modals.create.calls.mostRecent().args[0].componentProps.intro).toContain('daily amount');
    expect(pin.completeAdditionalFactor).toHaveBeenCalledWith('auth-1', 'otp');
  });

  it('cancelar el NIP o el código detiene la operación', async () => {
    answers = [{ accept: false, reason: 'cancel' }];
    expect(await flow.authorize('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'stopped', leaving: false });
    answers = [{ accept: true, pendingAdditionalFactor: true }, { accept: false }];
    expect(await flow.authorize('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'stopped', leaving: false });
    expect(pin.completeAdditionalFactor).not.toHaveBeenCalled();
  });

  it('NIP olvidado → abre la recuperación y avisa que se sale de la pantalla', async () => {
    answers = [{ accept: false, reason: 'forgot' }];
    expect(await flow.authorize('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'stopped', leaving: true });
    expect(router.navigate).toHaveBeenCalledWith(['/settings/transaction-pin'], { queryParams: { mode: 'reset' } });
  });

  it('sin NIP ofrece crearlo; deshabilitado solo avisa', async () => {
    pin.getStatus.and.returnValue(Promise.resolve({ enabled: true, status: 'NOT_ENROLLED', protectedActions: ['DELETE_BENEFICIARY'] }));
    helpers.showActionAlert.and.returnValue(Promise.resolve('primary'));
    expect(await flow.authorizeIfRequired('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'stopped', leaving: true });
    expect(router.navigate).toHaveBeenCalledWith(['/settings/transaction-pin'], { queryParams: { mode: 'enroll' } });
    expect(await flow.explainBlocked({ kind: 'pin-disabled' })).toBeFalse();
    expect(helpers.showErrorMessage).toHaveBeenCalledWith('PIN disabled', 'Contact your institution to enable it.');
  });

  describe('demasiados códigos', () => {
    const limited = { status: 429, error: { userMessageGlobalisationCode: 'error.msg.selfservice.stepup.rate.limited', retryAfterSeconds: 900 } };

    it('al pedir el código: avisa cuánto esperar y se detiene como si cancelara', async () => {
      stepUp.startChallenge.and.rejectWith(limited);
      const translate = spyOn(TestBed.inject(TranslateService), 'instant').and.callThrough();
      expect(await flow.requestOtpToken('CHANGE_PASSWORD', {})).toBeNull();
      expect(helpers.showErrorMessage).toHaveBeenCalledOnceWith('You requested too many codes', 'Try again in {{minutes}} min.');
      expect(translate).toHaveBeenCalledWith('Try again in {{minutes}} min.', { minutes: 15 });
      expect(modals.create).not.toHaveBeenCalled();
    });

    it('al autorizar la operación: avisa y no pide el NIP', async () => {
      pin.createAuthorization.and.rejectWith(limited);
      expect(await flow.authorize('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'stopped', leaving: false });
      expect(helpers.showErrorMessage).toHaveBeenCalledTimes(1);
      expect(modals.create).not.toHaveBeenCalled();
    });

    it('otro error se propaga sin avisar aquí', async () => {
      stepUp.startChallenge.and.rejectWith({ status: 500 });
      await expectAsync(flow.requestOtpToken('CHANGE_PASSWORD', {})).toBeRejected();
      expect(helpers.showErrorMessage).not.toHaveBeenCalled();
    });
  });

  describe('clave dinámica', () => {
    beforeEach(() => {
      stepUp.getConfig.and.resolveTo({ availableChannels: ['TOTP'], otpLength: 4, resendCooldownSeconds: 60 });
      pin.completeAdditionalFactor.and.resolveTo({ status: 'AUTHORIZED', authorizationToken: 'tok' });
    });

    it('en este teléfono: la persona solo escribe el NIP', async () => {
      dynamicKey.verifyChallenge.and.resolveTo('otp');
      answers = [{ accept: true, pendingAdditionalFactor: true, additionalFactorReason: 'authenticator.required' }];
      expect(await flow.authorize('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'authorized', token: 'tok' });
      expect(stepUp.startChallenge).toHaveBeenCalledWith('DELETE_BENEFICIARY', PAYLOAD, 'TOTP');
      expect(modals.create).toHaveBeenCalledTimes(1);
    });

    it('en otro teléfono: pide los 6 dígitos o un código de recuperación, sin reenviar', async () => {
      answers = [{ accept: true, stepUpToken: 'otp' }];
      expect(await flow.requestOtpToken('MANAGE_AUTHENTICATOR', {})).toBe('otp');
      const props = modals.create.calls.mostRecent().args[0].componentProps;
      expect(props.otpLength).toBe(6);
      expect(props.allowRecoveryCode).toBeTrue();
      expect(props.resendCooldownSeconds).toBeNull();
    });

    it('sin activar: ofrece activarla y no pide el NIP', async () => {
      pin.createAuthorization.and.rejectWith({ status: 400, error: { userMessageGlobalisationCode: 'error.msg.selfservice.stepup.totp.not.enrolled' } });
      helpers.showActionAlert.and.resolveTo('primary');
      expect(await flow.authorize('DELETE_BENEFICIARY', PAYLOAD, '')).toEqual({ kind: 'stopped', leaving: true });
      expect(router.navigate).toHaveBeenCalledWith(['/soft-token']);
      expect(modals.create).not.toHaveBeenCalled();
    });

    it('cambio de NIP: solo se detiene si es obligatoria y no está activada', async () => {
      const always = { authenticatorAlways: true } as any;
      expect(await flow.dynamicKeyReady(null)).toBeTrue();
      expect(await flow.dynamicKeyReady({ authenticatorAlways: false } as any)).toBeTrue();
      expect(stepUp.getConfig).not.toHaveBeenCalled();
      expect(await flow.dynamicKeyReady(always)).toBeTrue();
      stepUp.getConfig.and.rejectWith({ status: 500 });
      expect(await flow.dynamicKeyReady(always)).toBeTrue();
      expect(helpers.showActionAlert).not.toHaveBeenCalled();

      stepUp.getConfig.and.resolveTo({ availableChannels: ['EMAIL'] });
      helpers.showActionAlert.and.resolveTo('secondary');
      expect(await flow.dynamicKeyReady(always)).toBeFalse();
      expect(router.navigate).not.toHaveBeenCalled();
      helpers.showActionAlert.and.resolveTo('primary');
      expect(await flow.dynamicKeyReady(always)).toBeFalse();
      expect(router.navigate).toHaveBeenCalledOnceWith(['/soft-token']);
    });
  });
});
