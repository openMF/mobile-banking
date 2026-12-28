/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { map, take } from 'rxjs/operators';
import { AuthenticationService } from '@services/user/authentication.service';
import { SKIPPED_POST_LOGIN_STEPS } from '@globals/constants/validation.constants';
import { OnboardingStep } from '@globals/interfaces/auth';

@Injectable({
  providedIn: 'root'
})
export class OnboardingGuard {
  constructor(
    private authenticationService: AuthenticationService,
    private router: Router
  ) { }

  canActivate(
    next: ActivatedRouteSnapshot,
    state: RouterStateSnapshot
  ): Observable<boolean | UrlTree> | Promise<boolean | UrlTree> | boolean | UrlTree {
    const user = this.authenticationService.getCurrentUser();
    
    // If no user, let AuthGuard handle it
    if (!user) {
      return true;
    }

    // If onboarding is effectively complete (all non-skipped steps done), allow access
    if (this.isOnboardingEffectivelyComplete(user.onboarding)) {
      return true;
    }

    // If onboarding not complete, redirect to next non-skipped, non-completed step
    const nextStep = this.getNextOnboardingStep(user.onboarding);
    if (nextStep) {
      return this.redirectToOnboardingStep(nextStep.code);
    }

    // Default fallback
    return this.router.createUrlTree(['/onboarding/continue']);
  }

  private isOnboardingEffectivelyComplete(onboarding: any): boolean {
    if (!onboarding || !onboarding.steps) {return true;}
    
    const skippedSteps = new Set(SKIPPED_POST_LOGIN_STEPS);
    
    return onboarding.steps.every((step: OnboardingStep) => 
      skippedSteps.has(step.code) || step.status === 'COMPLETED'
    );
  }

  private getNextOnboardingStep(onboarding: any): OnboardingStep | null {
    if (!onboarding || !onboarding.steps) {return null;}
    
    const skippedSteps = new Set(SKIPPED_POST_LOGIN_STEPS);
    
    // Sort steps by order
    const sortedSteps = [...onboarding.steps].sort((a: OnboardingStep, b: OnboardingStep) => a.order - b.order);
    
    // Find first step that is not skipped and not completed
    return sortedSteps.find((step: OnboardingStep) => 
      !skippedSteps.has(step.code) && step.status !== 'COMPLETED'
    ) || null;
  }

  private redirectToOnboardingStep(stepCode: string): UrlTree {
    const stepRouteMap: Record<string, string> = {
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

    const route = stepRouteMap[stepCode] || '/onboarding/continue';
    return this.router.createUrlTree([route]);
  }
}
