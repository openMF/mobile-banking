/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Shared validation constants for the app

/**
 * ONE password policy for the whole app (Fineract m_password_validation_policy id 3, the same expression the
 * selfservice plugin checks on registration, renewal and change):
 * 12 to 50 characters, at least one uppercase, one lowercase, one digit and one special character,
 * no whitespace and no character repeated consecutively.
 * `\W` on the server is Java's non-word class ([^A-Za-z0-9_]), so `_` is NOT special.
 *
 * - NEW passwords (registration, change, renewal, reset): `CustomValidators.ValidatePasswordPolicy` and the
 *   `<app-password-policy>` checklist.
 * - SIGN-IN fields (login, second login, current password, unlock prompts): only `required` and the policy's
 *   maximum length, so a compliant password is never cut off; the server decides whether it is correct
 *   (accounts created before the policy may have shorter passwords).
 */
export const PASSWORD_POLICY_MIN_LENGTH = 12;
export const PASSWORD_POLICY_MAX_LENGTH = 50;
export const PASSWORD_POLICY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9_])(?!.*(.)\1)(?!.*\s).{12,50}$/;

/** Characters removed while typing a NEW password (anything that is not printable ASCII, e.g. spaces, accents, ñ, emoji). */
export const NEW_PASSWORD_NOT_ALLOWED = /[^\x21-\x7E]/g;

/** Sign-in fields: shortest password accepted before calling the server (accounts older than the policy). */
export const PASSWORD_MIN_LENGTH = 8;

/** Longest password any field accepts (= the policy maximum: sign-in fields must not cut a compliant password). */
export const PASSWORD_MAX_LENGTH = PASSWORD_POLICY_MAX_LENGTH;

/**
 * Username (phone number) validation limits
 */
export const USERNAME_MIN_LENGTH = 10;
export const USERNAME_MAX_LENGTH = 10;

/**
 * PIN length for second-factor authentication
 */
export const PIN_LENGTH = 4;

/**
 * TOTP/2FA code length
 */
export const TOTP_CODE_LENGTH = 6;

/**
 * Activation code length
 */
export const ACTIVATION_CODE_MAX_LENGTH = 15;

/**
 * Onboarding step codes that should be SKIPPED during post-login routing.
 * These steps are part of the initial registration flow and should not block
 * an already-registered user from accessing the app after login.
 * 
 * CONFIRMATION_CODE: The user enters a code sent via email/SMS during initial registration.
 * After registration, the backend still reports this as the current step, but the user
 * has already completed it. We skip it on login and route to the next pending step.
 */
export const SKIPPED_POST_LOGIN_STEPS: readonly string[] = ['CONFIRMATION_CODE'] as const;