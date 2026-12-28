/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { MenuController } from '@ionic/angular/lazy';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import * as CustomValidators from '@globals/custom.validator';
import { BRAND } from '@core/brand/brand';
import { KycSessionService } from '@services/kyc/kyc-session.service';
import { TermsConsentService } from '@services/terms/terms-consent.service';
import { CompanyDocumentsService } from '@services/registration/company-documents.service';
import { CompanyOwnershipService } from '@services/registration/company-ownership.service';
import { ExistingClientService } from '@services/registration/existing-client.service';
import { RegistrationDraftService } from '@services/registration/registration-draft.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { REGISTRATION_KEY } from '@services/registration/enrollment-flow.service';
import { EnrollmentFlowService, type PendingEnrollment } from '@services/registration/enrollment-flow.service';


@Component({
    selector: 'app-registration',
    templateUrl: './registration.page.html',
    styleUrls: ['./registration.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class RegistrationPage implements OnInit {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  private readonly kyc = inject(KycSessionService);

  private readonly terms = inject(TermsConsentService);

  private readonly companyDocs = inject(CompanyDocumentsService);

  private readonly ownership = inject(CompanyOwnershipService);

  private readonly drafts = inject(RegistrationDraftService);

  /** «Ya soy cliente» activation in progress (lookup, code): forgotten when the person comes back here. */
  private readonly existingClient = inject(ExistingClientService);

  private readonly store = inject(SecureStoreService);

  private readonly flow = inject(EnrollmentFlowService);

  private readonly cdr = inject(ChangeDetectorRef);

  /** An account created earlier whose activation code was not entered yet («Activar después»). */
  pending: PendingEnrollment | null = null;

  activating = false;

  icon = true;

  reIcon = true;

  type = 'password';

  reType = 'password';

  registerForm: UntypedFormGroup;

  imageSrc = '/assets/sample.jpg';

  selectFile(event: any) {
    const file = event.target.files.item(0);
    const reader = new FileReader();
    reader.onload = (e: any) => (this.imageSrc = e.target.result);
    reader.readAsDataURL(file);
  }

  constructor(
      private router:Router, 
      public formBuilder: UntypedFormBuilder, 
      public menuCtrl: MenuController
    ) { 
    this.registerForm = formBuilder.group({
      username: ["", Validators.compose([
        Validators.required,
        Validators.minLength(5)
      ])],
      password: ["", Validators.compose([
        Validators.required,
        // Validators.pattern('^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])[a-zA-Z0-9]+$')
        CustomValidators.ValidatePassword
      ])],
      accountNumber: ["", Validators.compose([
        Validators.required, 
        Validators.pattern('[0-9]{9,9}$')
      ])],
      phoneNumber: ["", Validators.compose([
        Validators.required,
        CustomValidators.ValidatePhoneNumber
      ])],
      confirmPassword: ["", Validators.compose([
        Validators.required,
        // Validators.pattern('^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])[a-zA-Z0-9]+$')
      ])],
      email: ["", Validators.compose([
        Validators.required,
        CustomValidators.ValidateEmail
      ])]
    }, {
      validator: CustomValidators.ValidateMatch('password', 'confirmPassword')
    });
  }

  /**
   * Choosing a registration option starts clean: identity check and Terms and Conditions (the document has to be
   * read to the end again; nothing of a previous attempt is kept).
   */
  ionViewWillEnter() {
    this.kyc.reset();
    this.terms.reset();
    this.companyDocs.reset();
    this.ownership.reset();
    this.drafts.reset();
    this.existingClient.reset();
    this.store.remove(REGISTRATION_KEY).catch(() => undefined);
    this.flow.pending().then(pending => {
      this.pending = pending;
      this.cdr.markForCheck();
    });
  }

  /** Finishes a pending activation with the 6-digit code from the e-mail. */
  async activatePending(): Promise<void> {
    if (!this.pending || this.activating) {
      return;
    }
    this.activating = true;
    try {
      if (await this.flow.openActivation(this.pending)) {
        this.pending = null;
        this.cdr.markForCheck();
        await this.flow.completeActivation();
      }
    } finally {
      this.activating = false;
      this.cdr.markForCheck();
    }
  }

  ngOnInit() {
    this.menuCtrl.enable(false);
    this.menuCtrl.swipeGesture(false);
  }

  viewRePassword() {
    if (this.reIcon) {
      console.log("view repassword");
      this.reIcon = false;
      this.reType = "text";
    } else {
      console.log("not view repassword");
      this.reIcon = true;
      this.reType = "password";
    }
  }

  viewPassword() {
    if (this.icon) {
      console.log("view password");
      this.icon = false;
      this.type = "text";
    } else {
      console.log("not view password");
      this.icon = true;
      this.type = "password";
    }
  }

}
