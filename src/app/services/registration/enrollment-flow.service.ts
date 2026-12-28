/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ModalController, ToastController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import {
  EnrollmentActivationComponent,
  type EnrollmentActivationResult,
} from '@pages/registration/components/enrollment-activation/enrollment-activation.component';
import { KycSessionService } from '@services/kyc/kyc-session.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { TermsConsentService } from '@services/terms/terms-consent.service';
import { AuthenticationService } from '@services/user/authentication.service';
import { CompanyDocumentsService } from './company-documents.service';
import { CompanyOwnershipService } from './company-ownership.service';
import { ID_FILE_WARNING, PendingIdentificationService, type StoreOutcome } from './pending-identification.service';
import { RegistrationDraftService } from './registration-draft.service';
import { maskEmail, maskMobile, type RegistrationStep1 } from './self-enrollment';

/** Activation not finished yet («Activar después»). No password: only the username and a masked e-mail. */
export interface PendingEnrollment {
  username: string;
  maskedEmail: string;
  /** Last 4 digits of the mobile number (resend by SMS / WhatsApp); empty when unknown. */
  maskedMobile?: string;
  createdAt: string;
}

export const PENDING_ENROLLMENT_KEY = 'pending-enrollment';
export const REGISTRATION_KEY = 'registration';

/** After this the code will have expired: the pending activation is forgotten. */
export const PENDING_ENROLLMENT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Activation step of the self-enrollment and what follows it: one sign-in as the new user to store the
 * identification file (selfie, ID, liveness video, evidence) in Fineract, then the login screen.
 */
@Injectable({ providedIn: 'root' })
export class EnrollmentFlowService {
  private readonly modalCtrl = inject(ModalController);

  private readonly toastCtrl = inject(ToastController);

  private readonly translate = inject(TranslateService);

  private readonly router = inject(Router);

  private readonly secureStore = inject(SecureStoreService);

  private readonly auth = inject(AuthenticationService);

  private readonly kyc = inject(KycSessionService);

  private readonly identification = inject(PendingIdentificationService);

  private readonly terms = inject(TermsConsentService);

  private readonly companyDocs = inject(CompanyDocumentsService);

  private readonly ownership = inject(CompanyOwnershipService);

  private readonly drafts = inject(RegistrationDraftService);

  async pending(now = Date.now()): Promise<PendingEnrollment | null> {
    const value = await this.secureStore.get<PendingEnrollment>(PENDING_ENROLLMENT_KEY).catch(() => null);
    if (!value?.username) {
      return null;
    }
    const age = now - Date.parse(value.createdAt);
    if (!(age >= 0 && age < PENDING_ENROLLMENT_MAX_AGE_MS)) {
      await this.clearPending();
      return null;
    }
    return value;
  }

  /** The account was created: remembers the pending activation and keeps the identification file for it. */
  async savePending(username: string, email: string, mobile?: string, isCompany = false): Promise<PendingEnrollment> {
    const value: PendingEnrollment = {
      username, maskedEmail: maskEmail(email), maskedMobile: maskMobile(mobile), createdAt: new Date().toISOString(),
    };
    await this.secureStore.set(PENDING_ENROLLMENT_KEY, value);
    await this.identification.save(username, isCompany);
    return value;
  }

  clearPending(): Promise<void> {
    return this.secureStore.remove(PENDING_ENROLLMENT_KEY).catch(() => undefined);
  }

  /**
   * Opens «Activa tu cuenta»; true once the code was accepted. `justSent`: the enrollment has just e-mailed a
   * code, so «Reenviar código» starts with the cooldown.
   */
  async openActivation(pending: PendingEnrollment, justSent = false): Promise<boolean> {
    const modal = await this.modalCtrl.create({
      component: EnrollmentActivationComponent,
      componentProps: {
        username: pending.username,
        maskedEmail: pending.maskedEmail,
        maskedMobile: pending.maskedMobile ?? '',
        justSent,
      },
      backdropDismiss: false,
      cssClass: 'enrollment-activation-modal',
    });
    await modal.present();
    const { data } = await modal.onWillDismiss<EnrollmentActivationResult>();
    return data?.activated === true;
  }

  /**
   * The user is active. When this session still holds the identification captures and the step-1 data,
   * signs in once to store them; otherwise the copy kept on the phone is stored at the first sign-in, and
   * without it the file is completed by the institution (the person is told).
   * Then clears the registration data and opens the login.
   */
  async completeActivation(onBusy?: (busy: boolean) => void): Promise<void> {
    // Username of this enrollment (the mobile number), kept with the pending activation.
    const username = (await this.pending())?.username;
    await this.clearPending();
    const step1 = await this.secureStore.get<RegistrationStep1 & { legalForm?: 'company' }>(REGISTRATION_KEY).catch(() => null);
    const isCompany = step1?.legalForm === 'company';
    const loginName = username || (step1?.mobileNumber ?? '').replace(/\D/g, '');
    let outcome: StoreOutcome = 'retry';
    if (loginName && step1?.password && this.kyc.complete) {
      onBusy?.(true);
      try {
        const user = await firstValueFrom(this.auth.simpleLogin(loginName, step1.password)) as
          { clientId?: number; base64EncodedAuthenticationKey?: string } | null;
        if (!user?.clientId || !user.base64EncodedAuthenticationKey) {
          throw new Error('login');
        }
        outcome = await this.identification.upload(user.clientId, user.base64EncodedAuthenticationKey, isCompany);
      } catch {
        outcome = 'retry';
      } finally {
        onBusy?.(false);
      }
    }
    let detail: string | null = null;
    if (outcome === 'retry' && loginName && await this.identification.find(loginName)) {
      detail = 'We will save your identification file when you sign in.';
    } else {
      await this.identification.remove();
      detail = outcome === 'saved' ? null : ID_FILE_WARNING;
    }
    this.kyc.reset();
    this.terms.reset();
    this.companyDocs.reset();
    this.ownership.reset();
    this.drafts.reset();
    await this.secureStore.remove(REGISTRATION_KEY).catch(() => undefined);
    const active = 'Your account is active. Sign in with your mobile number and your password.';
    await this.toast(detail ? [active, detail] : [active]);
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  async toast(keys: string[], duration = 6000): Promise<void> {
    const texts = await firstValueFrom(this.translate.get(keys)) as Record<string, string>;
    const toast = await this.toastCtrl.create({ message: keys.map(k => texts[k] ?? k).join(' '), duration, position: 'top' });
    await toast.present();
  }
}
