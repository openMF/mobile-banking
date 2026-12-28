/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, fakeAsync, tick, discardPeriodicTasks } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/lazy';
import { of, throwError } from 'rxjs';
import { ClientsService } from '@services/clients/clients.service';
import { RESEND_COOLDOWN_SECONDS, RESEND_MAX } from '@services/registration/self-enrollment';
import { UserService } from '@services/user/user.service';
import { EnrollmentActivationComponent } from './enrollment-activation.component';

describe('EnrollmentActivationComponent: resend activation code', () => {
  let users: jasmine.SpyObj<UserService>;

  const make = (inputs: Partial<EnrollmentActivationComponent> = {}) => {
    users = jasmine.createSpyObj<UserService>('UserService', ['recoverPassword']);
    users.recoverPassword.and.returnValue(of({ message: 'Self service forgot password request created.' }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: UserService, useValue: users },
        { provide: ClientsService, useValue: {} },
        { provide: ModalController, useValue: { dismiss: () => Promise.resolve(true) } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } },
      ],
    });
    const c = TestBed.runInInjectionContext(() => new EnrollmentActivationComponent());
    Object.assign(c, { username: '000000004', maskedEmail: 'v******@example.org', maskedMobile: '******0001' }, inputs);
    return c;
  };

  it('sends a new code by e-mail by default, clears the typed code and starts the cooldown', fakeAsync(() => {
    const c = make();
    c.ngOnInit();
    expect(c.channel).toBe('email');
    expect(c.canResend).toBeTrue();
    c.code = '123456';
    c.resend();
    tick();
    expect(users.recoverPassword).toHaveBeenCalledOnceWith({ username: '000000004', authenticationMode: 'email' }, 'request');
    expect(c.code).toBe('');
    expect(c.notice?.destination).toBe('v******@example.org');
    expect(c.cooldown).toBe(RESEND_COOLDOWN_SECONDS);
    expect(c.canResend).toBeFalse();
    tick(RESEND_COOLDOWN_SECONDS * 1000);
    expect(c.cooldown).toBe(0);
    expect(c.canResend).toBeTrue();
    c.ngOnDestroy();
  }));

  it('can send it to the mobile number (SMS / WhatsApp)', fakeAsync(() => {
    const c = make();
    c.selectChannel('mobile');
    c.resend();
    tick();
    expect(users.recoverPassword).toHaveBeenCalledOnceWith({ username: '000000004', authenticationMode: 'mobile' }, 'request');
    expect(c.notice?.destination).toBe('******0001');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('without a mobile number only e-mail can be chosen', () => {
    const c = make({ maskedMobile: '' });
    c.selectChannel('mobile');
    expect(c.channel).toBe('email');
  });

  it('right after the enrollment the resend waits for the cooldown', fakeAsync(() => {
    const c = make({ justSent: true });
    c.ngOnInit();
    expect(c.canResend).toBeFalse();
    c.resend();
    tick();
    expect(users.recoverPassword).not.toHaveBeenCalled();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('stops after the maximum of resends', fakeAsync(() => {
    const c = make();
    for (let i = 0; i < RESEND_MAX + 2; i++) {
      c.resend();
      tick();
      tick(RESEND_COOLDOWN_SECONDS * 1000);
    }
    expect(users.recoverPassword).toHaveBeenCalledTimes(RESEND_MAX);
    expect(c.canResend).toBeFalse();
    c.ngOnDestroy();
  }));

  it('shows a clear message when the server cannot send it, and allows retrying', fakeAsync(() => {
    const c = make();
    users.recoverPassword.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    c.resend();
    tick();
    expect(c.resendError).toContain('could not find your registration');
    expect(c.cooldown).toBe(0);
    expect(c.canResend).toBeTrue();
  }));
});
