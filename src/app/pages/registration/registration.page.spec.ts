/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { ComponentFixture} from '@angular/core/testing';
import { TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule, MenuController } from '@ionic/angular/lazy';
import { ChangeDetectorRef } from '@angular/core';
import { UntypedFormBuilder } from '@angular/forms';
import type { Router } from '@angular/router';
import { KycSessionService } from '@services/kyc/kyc-session.service';
import { EnrollmentFlowService } from '@services/registration/enrollment-flow.service';
import { TermsConsentService } from '@services/terms/terms-consent.service';

import { RegistrationPage } from './registration.page';

describe('RegistrationPage', () => {
  let component: RegistrationPage;
  let fixture: ComponentFixture<RegistrationPage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ RegistrationPage ],
      imports: [IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(RegistrationPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('RegistrationPage: every registration starts clean', () => {
  it('resets the identity check and the Terms and Conditions reading when shown', () => {
    const terms = new TermsConsentService();
    terms.markRead();
    terms.accept();
    const kyc = jasmine.createSpyObj('KycSessionService', ['reset']);
    const flow = jasmine.createSpyObj('EnrollmentFlowService', { pending: Promise.resolve(null) });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: TermsConsentService, useValue: terms },
        { provide: KycSessionService, useValue: kyc },
        { provide: EnrollmentFlowService, useValue: flow },
        { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } },
      ],
    });
    const page = TestBed.runInInjectionContext(() =>
      new RegistrationPage({} as Router, new UntypedFormBuilder(), {} as MenuController));
    page.ionViewWillEnter();
    expect(kyc.reset).toHaveBeenCalled();
    expect(terms.isRead).toBeFalse();
    expect(terms.takeDecision()).toBeNull();
  });
});
