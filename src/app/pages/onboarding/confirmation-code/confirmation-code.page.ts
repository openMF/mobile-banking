/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthenticationService } from '@services/user/authentication.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-confirmation-code',
  templateUrl: './confirmation-code.page.html',
  styleUrls: ['./confirmation-code.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class ConfirmationCodePage implements OnInit {
  confirmationForm: UntypedFormGroup;

  loading = false;

  progress = 0;

  completedSteps = 0;

  totalSteps = 0;

  constructor(
    private formBuilder: UntypedFormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthenticationService,
    private helpersService: HelpersService,
    private translate: TranslateService
  ) {
    this.confirmationForm = this.formBuilder.group({
      code: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(6), Validators.pattern('^[0-9]*$')]]
    });
  }

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      this.progress = parseInt(params.progress, 10) || 0;
      this.completedSteps = parseInt(params.completedSteps, 10) || 0;
      this.totalSteps = parseInt(params.totalSteps, 10) || 0;
    });
  }

  async submitCode() {
    if (this.confirmationForm.invalid) {
      this.confirmationForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    await this.helpersService.presentLoading();

    try {
      // TODO: Call the confirmation code verification endpoint
      // For now, just navigate to the next step or dashboard
      const user = this.authService.getCurrentUser();
      if (user?.onboarding) {
        const nextStepIndex = user.onboarding.steps.findIndex(s => s.code === 'CONFIRMATION_CODE') + 1;
        if (nextStepIndex < user.onboarding.steps.length) {
          const nextStep = user.onboarding.steps[nextStepIndex];
          // Navigate to next step
          const stepRouteMap: Record<string, string> = {
            IDENTITY_VERIFICATION: '/onboarding/identity-verification',
            APOLO_VALIDATION: '/onboarding/apolo-validation',
            VERIFICATION_DOCUMENT: '/onboarding/verification-document',
            DOCUMENT_UPLOAD: '/onboarding/document-upload',
            LIVENESS_CHECK: '/onboarding/liveness-check',
            ADDRESS_PROOF_TYPE: '/onboarding/address-proof-type',
            ADDRESS_PROOF_UPLOAD: '/onboarding/address-proof-upload',
            EMAIL_VALIDATION: '/onboarding/email-validation',
            KYC_FORM: '/onboarding/kyc-form',
            REGISTRATION_COMPLETE: '/onboarding/registration-complete',
          };
          
          const route = stepRouteMap[nextStep.code] || '/onboarding/continue';
          this.router.navigate([route], { 
            queryParams: { progress: this.progress, completedSteps: this.completedSteps, totalSteps: this.totalSteps }
          });
        } else {
          this.router.navigate(['/dashboard']);
        }
      } else {
        this.router.navigate(['/dashboard']);
      }
    } catch (error) {
      await this.helpersService.showErrorMessage(
        'Error',
        'Failed to verify confirmation code. Please try again.'
      );
    } finally {
      this.loading = false;
      await this.helpersService.hideLoading();
    }
  }

  resendCode() {
    // TODO: Implement resend code
    this.helpersService.showErrorMessage('Info', 'Resend code functionality not yet implemented');
  }
}
