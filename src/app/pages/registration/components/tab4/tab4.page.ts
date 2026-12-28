/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, inject } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ToastController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { Subscription, firstValueFrom } from 'rxjs';
import * as CustomValidators from '@globals/custom.validator';
import { NEW_PASSWORD_NOT_ALLOWED, PASSWORD_POLICY_MAX_LENGTH } from '@globals/constants/validation.constants';
import { BRAND } from '@core/brand/brand';
import { HelpersService } from '@services/helpers/helpers.service';
import { KycSessionService } from '@services/kyc/kyc-session.service';
import { KycUploadService } from '@services/kyc/kyc-upload.service';
import { ExistingClientService } from '@services/registration/existing-client.service';
import { existingClientError } from '@services/registration/existing-client';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { TermsConsentService } from '@services/terms/terms-consent.service';
import { AuthenticationService } from '@services/user/authentication.service';

const ID_FILE_WARNING = 'Your account was created, but we could not save your identification file. We will contact you to complete it.';

const ACTIVE_MESSAGE = 'Your account is active. Sign in with your mobile number and your password.';

/**
 * «Ya soy cliente» step 2: biometric validation (consent, ID, liveness + face match) and the password.
 * The client profile is already in Fineract, so nothing else is asked; the CURP and the birth date typed in
 * step 1 are compared on the device with the ones read on the INE. When everything is done the user is
 * created (`existing-client/complete`), signs in once to store the identification file, and the login opens.
 */
@Component({
  selector: 'app-tab4',
  templateUrl: './tab4.page.html',
  // Same hero + sheet system as step 1 (tab1.page.scss) plus the step-2 parts (tab2.page.scss).
  styleUrls: ['../tab1/tab1.page.scss', '../tab2/tab2.page.scss', './tab4.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class Tab4Page implements OnDestroy {
  public readonly brand = BRAND;

  readonly PASSWORD_MAX_LENGTH = PASSWORD_POLICY_MAX_LENGTH;

  /** Remote identification of this activation (consent, ID, liveness, face match): in memory only. */
  readonly kyc = inject(KycSessionService);

  readonly existing = inject(ExistingClientService);

  private readonly kycUpload = inject(KycUploadService);

  private readonly termsConsent = inject(TermsConsentService);

  private readonly router = inject(Router);

  private readonly helpers = inject(HelpersService);

  private readonly auth = inject(AuthenticationService);

  private readonly secureStore = inject(SecureStoreService);

  private readonly toastCtrl = inject(ToastController);

  private readonly translate = inject(TranslateService);

  private readonly cdr = inject(ChangeDetectorRef);

  readonly form: UntypedFormGroup;

  waiting = false;

  acceptTermsConditions = false;

  /** True once the Terms and Conditions were read to the end; until then the checkbox stays disabled. */
  termsRead = false;

  private readonly subs: Subscription[] = [];

  constructor(formBuilder: UntypedFormBuilder) {
    this.form = formBuilder.group({
      username: [''],
      password: ['', [Validators.required, CustomValidators.ValidatePasswordPolicy]],
      confirmPassword: ['', [Validators.required]],
    }, { validator: CustomValidators.ValidateMatch('password', 'confirmPassword') });

    this.subs.push(
      this.clean('password', v => v.replace(new RegExp(NEW_PASSWORD_NOT_ALLOWED.source, 'g'), '')),
      this.clean('confirmPassword', v => v.replace(new RegExp(NEW_PASSWORD_NOT_ALLOWED.source, 'g'), '')),
      this.clean('username', v => v.replace(/\D/g, '').slice(0, 10)),
    );
  }

  ionViewWillEnter() {
    // Without a confirmed code (app restarted, link opened directly) the activation starts again.
    if (!this.existing.verified) {
      this.router.navigateByUrl('/registration/client/tab3', { replaceUrl: true });
      return;
    }
    const username = this.form.get('username');
    if (this.usernameRequired) {
      username.setValidators([Validators.required, CustomValidators.ValidatePhoneNumber]);
    } else {
      username.clearValidators();
    }
    username.updateValueAndValidity({ emitEvent: false });

    // Data typed in step 1, compared on the device with the INE (a company's ID is its representative's).
    this.kyc.setDeclaredCurp(this.existing.declaredCurp);
    this.kyc.setDeclaredBirthDate(this.existing.isCompany ? null : this.existing.session?.referenceDate ?? null);

    // Coming back from the Terms page: apply its decision. The checkbox needs the whole document read.
    this.termsRead = this.termsConsent.isRead;
    const decision = this.termsConsent.takeDecision();
    if (decision === 'accepted') {
      this.acceptTermsConditions = true;
    } else if (decision === 'declined') {
      this.acceptTermsConditions = false;
    }
    if (!this.termsRead) {
      this.acceptTermsConditions = false;
    }
    this.cdr.markForCheck();
  }

  ngOnDestroy() {
    this.subs.forEach(s => s.unsubscribe());
  }

  get usernameRequired(): boolean {
    return !!this.existing.session?.confirmation?.usernameRequired;
  }

  get maskedUsername(): string {
    return this.existing.session?.confirmation?.maskedUsername ?? '';
  }

  get maskedName(): string {
    return this.existing.session?.profile.maskedName ?? '';
  }

  get passwordValue(): string {
    return this.form.get('password')?.value || '';
  }

  get confirmValue(): string {
    return this.form.get('confirmPassword')?.value || '';
  }

  get canRegister(): boolean {
    return this.form.valid && !this.waiting && this.acceptTermsConditions && this.kyc.complete;
  }

  async register(): Promise<void> {
    // The identity check is required: without it the activation would leave an incomplete client file.
    if (!this.canRegister) {
      this.form.markAllAsTouched();
      return;
    }
    this.waiting = true;
    this.cdr.markForCheck();
    const { password, username } = this.form.value;
    let createdUser: string | null = null;
    try {
      this.helpers.presentLoading();
      const created = await this.existing.complete(password, this.usernameRequired ? username : null);
      createdUser = created.username;
      const warn = await this.storeIdentification(createdUser, password);
      await this.finish(warn);
    } catch (error) {
      if (createdUser) {
        // The user exists: the file is completed by the institution, the person can sign in.
        await this.finish(true);
      } else {
        await this.reportError(error);
      }
    } finally {
      this.helpers.hideLoading();
      this.waiting = false;
      this.cdr.markForCheck();
    }
  }

  /** One sign-in as the new user to store the identification file; true when something could not be stored. */
  private async storeIdentification(username: string, pw: string): Promise<boolean> {
    try {
      const user = await firstValueFrom(this.auth.simpleLogin(username, pw)) as
        { clientId?: number; base64EncodedAuthenticationKey?: string } | null;
      if (!user?.clientId || !user.base64EncodedAuthenticationKey) {
        return true;
      }
      // A company's selfie is its legal representative's: not used as the client picture.
      const company = this.existing.isCompany;
      const result = await this.kycUpload.uploadAll(user.clientId, user.base64EncodedAuthenticationKey, undefined,
        { profilePicture: !company });
      const selfie = this.kyc.state.liveness?.selfie;
      if (selfie && !company) {
        await this.secureStore.set('image-profile', selfie).catch(() => undefined);
      }
      return result.unsupported || result.failed.length > 0;
    } catch {
      return true;
    }
  }

  private async finish(warn: boolean): Promise<void> {
    this.kyc.reset();
    this.termsConsent.reset();
    this.existing.reset();
    this.form.reset();
    await this.toast(warn ? [ACTIVE_MESSAGE, ID_FILE_WARNING] : [ACTIVE_MESSAGE]);
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  private async reportError(error: unknown): Promise<void> {
    const e = existingClientError(error);
    this.helpers.hideLoading();
    if (e.kind === 'duplicate-username') {
      const role = await this.helpers.showActionAlert('We could not activate your mobile banking', e.key,
        'Recover password', 'Cancel');
      if (role === 'primary') {
        this.router.navigate(['/forgot-password']);
      }
      return;
    }
    if (e.kind === 'expired' || e.kind === 'code-expired' || e.kind === 'code-invalid') {
      // The completion window closed: the client data has to be confirmed again (the captures are kept).
      this.existing.reset();
      await this.helpers.showErrorMessage('We could not activate your mobile banking', 'Your verification expired. Start again, please.');
      await this.router.navigateByUrl('/registration/client/tab3', { replaceUrl: true });
      return;
    }
    await this.helpers.showErrorMessage('We could not activate your mobile banking', e.key);
  }

  private async toast(keys: string[]): Promise<void> {
    const texts = await firstValueFrom(this.translate.get(keys)) as Record<string, string>;
    const toast = await this.toastCtrl.create({ message: keys.map(k => texts[k] ?? k).join(' '), duration: 6000, position: 'top' });
    await toast.present();
  }

  private clean(key: string, fn: (value: string) => string): Subscription {
    const control = this.form.get(key)!;
    return control.valueChanges.subscribe(value => {
      const clean = fn(String(value ?? ''));
      if (clean !== value && value !== null) {
        control.setValue(clean, { emitEvent: false });
      }
    });
  }
}
