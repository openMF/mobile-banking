/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export type StepCode =
  | 'DOCUMENT_TYPE'
  | 'IDENTIFICATION_NUMBER'
  | 'PERSONAL_INFO'
  | 'PASSWORD_SETUP'
  | 'CONFIRMATION_CODE'
  | 'IDENTITY_VERIFICATION'
  | 'APOLO_VALIDATION'
  | 'VERIFICATION_DOCUMENT'
  | 'DOCUMENT_UPLOAD'
  | 'LIVENESS_CHECK'
  | 'ADDRESS_PROOF_TYPE'
  | 'ADDRESS_PROOF_UPLOAD'
  | 'EMAIL_VALIDATION'
  | 'KYC_FORM'
  | 'REGISTRATION_COMPLETE'
  | string; // Allow future unknown codes

export type GroupCode = 'REGISTRATION' | 'KYC' | 'COMPLETE' | string;

export type StepStatus = 'PENDING' | 'COMPLETED' | string;

export interface OnboardingStep {
  code: StepCode;
  order: number;
  label: string;
  groupCode: GroupCode;
  required: boolean;
  status: StepStatus;
  completedAt?: string;
  [key: string]: unknown; // Gracefully handle future fields
}

export interface Onboarding {
  onboardingComplete: boolean;
  totalSteps: number;
  completedSteps: number;
  progressPercent: number;
  currentStep: OnboardingStep;
  steps: OnboardingStep[];
  [key: string]: unknown;
}

export interface KycValidations {
  faceMatches: boolean;
  idVerifications: boolean;
  amlScreenings: boolean;
  decision: boolean;
  status: string;
  [key: string]: unknown;
}

export interface Role {
  id: number;
  name: string;
  description: string;
  disabled: boolean;
  [key: string]: unknown;
}

export interface AuthResponse {
  username: string;
  userId: number;
  base64EncodedAuthenticationKey: string;
  authenticated: boolean;
  officeId: number;
  officeName: string;
  roles: Role[];
  permissions: string[];
  clients: number[];
  shouldRenewPassword: boolean;
  isTwoFactorAuthenticationRequired: boolean;
  country: string;
  kycValidations: KycValidations;
  refreshToken: string;
  onboarding: Onboarding;
  [key: string]: unknown;
}

export interface LoginRequest {
  username: string;
  password: string;
}