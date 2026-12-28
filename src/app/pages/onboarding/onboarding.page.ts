/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthenticationService } from '@services/user/authentication.service';
import { Onboarding, OnboardingStep, StepCode } from '@globals/interfaces/auth';
import { TranslateService } from '@ngx-translate/core';
import { SKIPPED_POST_LOGIN_STEPS } from '@globals/constants/validation.constants';

@Component({
  selector: 'app-onboarding',
  templateUrl: './onboarding.page.html',
  styleUrls: ['./onboarding.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class OnboardingPage implements OnInit {
  onboarding: Onboarding | null = null;

  currentStep: OnboardingStep | null = null;

  progressPercent = 0;

  private stepRouteMap: Record<StepCode, string> = {
    DOCUMENT_TYPE: '/onboarding/document-type',
    IDENTIFICATION_NUMBER: '/onboarding/identification-number',
    PERSONAL_INFO: '/onboarding/personal-info',
    PASSWORD_SETUP: '/onboarding/password-setup',
    CONFIRMATION_CODE: '/onboarding/confirmation-code',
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

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthenticationService,
    private translate: TranslateService
  ) {}

  ngOnInit() {
    this.loadOnboarding();
  }

  private loadOnboarding() {
    const user = this.authService.getCurrentUser();
    if (user?.onboarding) {
      this.onboarding = user.onboarding;
      this.currentStep = this.getNextOnboardingStep(user.onboarding);
      this.progressPercent = user.onboarding.progressPercent;
    }

    // Check query params for progress info
    this.route.queryParams.subscribe(params => {
      if (params.progress) {
        this.progressPercent = parseInt(params.progress, 10);
      }
    });
  }

  continueOnboarding() {
    if (!this.currentStep) {return;}

    const route = this.stepRouteMap[this.currentStep.code as StepCode] || '/onboarding/continue';
    const queryParams = {
      progress: this.progressPercent,
      completedSteps: this.onboarding?.completedSteps,
      totalSteps: this.onboarding?.totalSteps,
    };

    this.router.navigate([route], { queryParams });
  }

  private getNextOnboardingStep(onboarding: Onboarding): OnboardingStep | null {
    if (!onboarding || !onboarding.steps) {return null;}
    
    const skippedSteps = new Set(SKIPPED_POST_LOGIN_STEPS);
    
    // Sort steps by order
    const sortedSteps = [...onboarding.steps].sort((a, b) => a.order - b.order);
    
    // Find first step that is not skipped and not completed
    return sortedSteps.find(step => 
      !skippedSteps.has(step.code) && step.status !== 'COMPLETED'
    ) || null;
  }

  getStepLabel(code: string): string {
    const step = this.onboarding?.steps.find(s => s.code === code);
    return step?.label || code;
  }

  getStepStatus(code: string): string {
    const step = this.onboarding?.steps.find(s => s.code === code);
    return step?.status || 'PENDING';
  }

  isStepCompleted(code: string): boolean {
    return this.getStepStatus(code) === 'COMPLETED';
  }

  isStepCurrent(code: string): boolean {
    return this.currentStep?.code === code;
  }
}
