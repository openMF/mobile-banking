/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AutomaticTokenPage } from './automatic-token.page';
import type { StepUpService } from '@services/stepup/step-up.service';
import type { TranslateService } from '@ngx-translate/core';

describe('AutomaticTokenPage', () => {
  let component: AutomaticTokenPage;
  let modalController: any;
  let stepUpService: jasmine.SpyObj<StepUpService>;
  let translate: jasmine.SpyObj<TranslateService>;
  let cdr: any;

  beforeEach(() => {
    modalController = { dismiss: jasmine.createSpy() };
    stepUpService = jasmine.createSpyObj('StepUpService', ['resend', 'verify']);
    translate = jasmine.createSpyObj('TranslateService', ['instant']);
    translate.instant.and.callFake((key: string) => key);
    cdr = { markForCheck: jasmine.createSpy() };
    component = new AutomaticTokenPage(modalController, cdr, stepUpService, translate);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('otp.invalid: deja el modal abierto con intentos y no llama a dismiss', () => {
    component.otpLength = 6;
    component.otp = '123';
    component.onAccept();
    expect(modalController.dismiss).not.toHaveBeenCalled();
    expect(component.error).toBe('Code incomplete');
  });

  it('éxito: dismiss con stepUpToken del servidor', async () => {
    component.otpLength = 6;
    component.otp = '123456';
    component.challengeId = 'ch-123';
    stepUpService.verify.and.returnValue(Promise.resolve({ stepUpToken: 'stp-xyz', action: 'TPT_TRANSFER', expiresAt: '2026-12-06T12:02:00Z' }));
    component.onAccept();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(stepUpService.verify).toHaveBeenCalledWith('ch-123', '123456');
    expect(modalController.dismiss).toHaveBeenCalledWith({
      accept: true,
      stepUpToken: 'stp-xyz'
    });
  });

  it('onResend llama al servicio con challengeId', async () => {
    component.challengeId = 'ch-123';
    stepUpService.resend.and.returnValue(Promise.resolve({
      challengeId: 'ch-456',
      action: 'TPT_TRANSFER',
      channel: 'SMS',
      maskedDestination: '•••• 1234',
      expiresAt: '2026-12-06T12:06:00Z',
      attemptsRemaining: 4,
      resendAvailableAt: '2026-12-06T12:07:00Z',
      resendsRemaining: 3
    }));
    await component.onResend();
    expect(stepUpService.resend).toHaveBeenCalledWith('ch-123');
    expect(component.challengeId).toBe('ch-456');
    expect(component.attemptsRemaining).toBe(4);
  });

  it('la espera para reenviar dura lo que dice el servidor, sin usar su hora', async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-12-06T18:00:00Z'));
    try {
      component.resendCooldownSeconds = 60;
      component.ngOnInit();
      expect(component.resendSecondsLeft).toBe(60);
      expect(component.canResend).toBeFalse();
      jasmine.clock().tick(20000);
      expect(component.resendSecondsLeft).toBe(40);
      jasmine.clock().tick(40000);
      expect(component.canResend).toBeTrue();
    } finally {
      component.ngOnDestroy();
      jasmine.clock().uninstall();
    }
  });

  it('si el servidor pide esperar para reenviar, reinicia la cuenta', async () => {
    component.challengeId = 'ch-123';
    stepUpService.resend.and.returnValue(Promise.reject({ status: 429, error: { userMessageGlobalisationCode: 'error.msg.selfservice.stepup.resend.cooldown', retryAfterSeconds: 25 } }));
    component.onResend();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(component.resendSecondsLeft).toBe(25);
    expect(component.error).toBeNull();
    component.ngOnDestroy();
  });

  it('onResend sin challengeId no llama al servicio', () => {
    component.challengeId = null;
    component.onResend();
    expect(stepUpService.resend).not.toHaveBeenCalled();
  });

  const failWith = async (code: string, extra: object = {}) => {
    component.otp = '123456';
    component.challengeId = 'ch-123';
    stepUpService.verify.and.returnValue(Promise.reject({ status: 400, error: { userMessageGlobalisationCode: `error.msg.selfservice.stepup.${code}`, ...extra } }));
    component.onAccept();
    await new Promise(resolve => setTimeout(resolve, 0));
  };

  it('código incorrecto: avisa, actualiza los intentos y limpia el campo', async () => {
    await failWith('otp.invalid', { attemptsRemaining: 2 });
    expect(component.error).toBe('Incorrect verification code');
    expect(component.attemptsRemaining).toBe(2);
    expect(component.otp).toBe('');
    expect(cdr.markForCheck).toHaveBeenCalled();
    expect(modalController.dismiss).not.toHaveBeenCalled();
  });

  it('código vencido y verificación bloqueada tienen su propio mensaje', async () => {
    await failWith('otp.expired');
    expect(component.error).toBe('The code expired. Request a new one.');
    await failWith('locked', { retryAfterSeconds: 900 });
    expect(component.error).toBe('Too many incorrect codes. Try again in {{minutes}} min.');
  });

  it('código de recuperación: lo escribe con su formato y lo envía como tal', async () => {
    stepUpService.verifyRecoveryCode = jasmine.createSpy().and.resolveTo({ stepUpToken: 'stp', action: '', expiresAt: '' });
    component.challengeId = 'ch-1';
    component.toggleRecovery();
    component.onOtpInput({ target: { value: 'abcde fghj' } });
    expect(component.complete).toBeFalse();
    component.onOtpInput({ target: { value: 'abcdefghjk9' } });
    expect(component.otp).toBe('ABCDE-FGHJK');
    component.onAccept();
    await new Promise(resolve => setTimeout(resolve));
    expect(stepUpService.verifyRecoveryCode).toHaveBeenCalledWith('ch-1', 'ABCDE-FGHJK');
    expect(modalController.dismiss).toHaveBeenCalledWith({ accept: true, stepUpToken: 'stp' });
  });
});
