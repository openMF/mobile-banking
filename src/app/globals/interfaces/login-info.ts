/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export interface Role {
    id: number;
    name: string;
    description: string;
    disabled: boolean;
}

export interface LoginInfo {
    username: string;
    /** El plugin no devuelve email; se resuelve de GET /self/clients/{id} en otra tarea. */
    email?: string;
    /** El plugin no devuelve phone. */
    phone?: string;
    userId: number;
    /** Numero de cliente del plugin: clients[0]; userId NO es un clientId. */
    clientId?: number;
    clients?: number[];
    base64EncodedAuthenticationKey: string;
    /** Access token opaco en base64. Se rota con refreshToken en /self/authentication/token. */
    refreshToken: string;
    authenticated: boolean;
    officeId: number;
    officeName: string;
    roles: Role[];
    permissions: string[];
    /** El plugin no devuelve lastLogin. */
    lastLogin?: number[];
    shouldRenewPassword: boolean;
    isTwoFactorAuthenticationRequired: boolean;
    country?: string;
    kycValidations?: unknown;
    onboarding?: {
      onboardingComplete: boolean;
      totalSteps: number;
      completedSteps: number;
      progressPercent: number;
      currentStep: number;
      steps: unknown[];
    };
    userMessageGlobalisationCode?: string;
}


