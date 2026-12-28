/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { HelpersService } from '@services/helpers/helpers.service';
import { ExistingClientService, type ExistingClientSession } from '@services/registration/existing-client.service';
import type { ExistingClientProfile } from '@services/registration/existing-client';

import { Tab3Page } from './tab3.page';

const PROFILE: ExistingClientProfile = {
  lookupId: '0123456789abcdef0123456789abcdef',
  legalForm: 'PERSON',
  maskedName: 'JU** PE***',
  maskedEmail: 'ju***@e***.com',
  maskedMobile: '******5678',
  channels: ['email', 'mobile'],
};

const SESSION: ExistingClientSession = {
  profile: PROFILE, externalId: 'ABC010203XY9', referenceDate: null, sent: null, code: null, confirmation: null,
};

describe('Tab3Page («Ya soy cliente»)', () => {
  let component: Tab3Page;
  let fixture: ComponentFixture<Tab3Page>;
  let existing: { -readonly [K in keyof ExistingClientService]: ExistingClientService[K] } & jasmine.SpyObj<ExistingClientService>;
  let router: jasmine.SpyObj<Router>;
  let helpers: jasmine.SpyObj<HelpersService>;

  beforeEach(async () => {
    existing = jasmine.createSpyObj('ExistingClientService', ['lookup', 'verify', 'resend', 'confirm', 'reset']) as never;
    // Plain writable values for the getters of the real service.
    Object.defineProperty(existing, 'session', { value: null, writable: true });
    Object.defineProperty(existing, 'verified', { value: false, writable: true });
    router = jasmine.createSpyObj('Router', ['navigateByUrl', 'navigate']);
    router.navigateByUrl.and.resolveTo(true);
    helpers = jasmine.createSpyObj('HelpersService', ['showActionAlert']);

    await TestBed.configureTestingModule({
      declarations: [Tab3Page],
      imports: [ReactiveFormsModule, TranslateModule.forRoot()],
      providers: [
        { provide: ExistingClientService, useValue: existing },
        { provide: Router, useValue: router },
        { provide: HelpersService, useValue: helpers },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).overrideComponent(Tab3Page, { set: { template: '<div></div>', styleUrls: [] } }).compileComponents();

    fixture = TestBed.createComponent(Tab3Page);
    component = fixture.componentInstance;
  });

  it('looks up the client and shows the masked profile', async () => {
    existing.lookup.and.callFake(async () => {
      existing.session = SESSION;
      return PROFILE;
    });
    component.identifyForm.setValue({ externalId: 'abc 010203-xy9', accountNumber: '42' });
    expect(component.identifyForm.value.externalId).toBe('ABC010203XY9');

    await component.search();

    expect(existing.lookup).toHaveBeenCalledWith('ABC010203XY9', '42');
    expect(component.step).toBe('profile');
    expect(component.channel).toBe('email');
  });

  it('accepts a passport or an INE and names the ID only when its format says it', () => {
    const id = component.identifyForm.get('externalId')!;
    const generic = 'Type the number as it appears on your ID.';
    for (const [typed, clean, hint] of [
      ['g1234-5678', 'G12345678', generic],
      ['1234 5678 90123', '1234567890123', generic],
      ['abc-010203-xy9', 'ABC010203XY9', 'Company RFC (12 characters)'],
      ['1'.repeat(25), '1'.repeat(20), generic],
    ]) {
      id.setValue(typed);
      expect(id.value).toBe(clean);
      expect(id.valid).toBeTrue();
      expect(component.externalIdHint).toBe(hint);
    }
    id.setValue('A-1234');
    expect(id.hasError('externalId')).toBeTrue();
  });

  it('shows the generic message when nothing matches', async () => {
    existing.lookup.and.rejectWith(new HttpErrorResponse({
      status: 404, error: { userMessageGlobalisationCode: 'error.msg.self.service.existing.client.not.found' },
    }));
    component.identifyForm.setValue({ externalId: 'ABC010203XY9', accountNumber: '42' });

    await component.search();

    expect(component.step).toBe('identify');
    expect(component.error?.kind).toBe('not-found');
    expect(component.error?.key).toContain('visit a branch');
  });

  it('offers password recovery when the client already has mobile banking', async () => {
    existing.lookup.and.rejectWith(new HttpErrorResponse({
      status: 409, error: { userMessageGlobalisationCode: 'error.msg.self.service.client.already.linked' },
    }));
    helpers.showActionAlert.and.resolveTo('primary');
    component.identifyForm.setValue({ externalId: 'ABC010203XY9', accountNumber: '42' });

    await component.search();

    expect(router.navigate).toHaveBeenCalledWith(['/forgot-password']);
  });

  it('«No soy yo» forgets the lookup', () => {
    existing.session = SESSION;
    component.step = 'profile';
    component.notMe();
    expect(existing.reset).toHaveBeenCalled();
    expect(component.step).toBe('identify');
    expect(component.notice).toBeTruthy();
  });

  it('sends the code to the chosen channel and starts the cooldown', async () => {
    existing.session = SESSION;
    existing.verify.and.resolveTo({ channel: 'mobile', maskedDestination: '******5678', resendAfterSeconds: 60 });
    component.step = 'date';
    component.selectChannel('mobile');
    component.dateForm.setValue({ referenceDate: '1990-05-17' });

    await component.sendCode();

    expect(existing.verify).toHaveBeenCalledWith('1990-05-17', 'mobile');
    expect(component.step).toBe('code');
    expect(component.cooldown).toBe(60);
    component.ngOnDestroy();
  });

  it('counts down the wrong dates and starts again when none are left', async () => {
    existing.session = SESSION;
    component.step = 'date';
    component.dateForm.setValue({ referenceDate: '1990-05-18' });
    const mismatch = (left: number) => new HttpErrorResponse({ status: 403, error: {
      userMessageGlobalisationCode: 'error.msg.self.service.existing.client.verification.failed', attemptsRemaining: left } });

    existing.verify.and.rejectWith(mismatch(2));
    await component.sendCode();
    expect(component.error?.attemptsRemaining).toBe(2);
    expect(component.step).toBe('date');

    existing.verify.and.rejectWith(mismatch(0));
    await component.sendCode();
    expect(component.step).toBe('identify');
    expect(existing.reset).toHaveBeenCalled();
  });

  it('confirms the code and opens the biometric validation', async () => {
    existing.session = SESSION;
    existing.confirm.and.resolveTo({ verified: true, usernameRequired: false });
    component.step = 'code';
    component.onCodeInput(new CustomEvent('ionInput', { detail: { value: '12a3456' } }));
    expect(component.code).toBe('123456');

    await component.confirmCode();

    expect(existing.confirm).toHaveBeenCalledWith('123456');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/registration/client/tab4');
  });
});
