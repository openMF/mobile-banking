/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import * as CustomValidators from '@globals/custom.validator';
import { NEW_PASSWORD_NOT_ALLOWED, PASSWORD_POLICY_MAX_LENGTH } from '@globals/constants/validation.constants';
import { HelpersService } from '@services/helpers/helpers.service';
import { RenewPasswordBody, UserService } from '@services/user/user.service';
import { BRAND } from '@core/brand/brand';

/** Shortest code the plugin emails (6 digits); up to 10 accepted in case the length changes. */
export const RESET_CODE_MIN_LENGTH = 6;

/** Characters removed while typing (the global rule for new passwords: printable ASCII only). */
export const RENEW_PASSWORD_NOT_ALLOWED = NEW_PASSWORD_NOT_ALLOWED;

/** Server error code (`userMessageGlobalisationCode`) → [title, message] i18n keys. */
const RENEW_ERRORS: Record<string, [string, string]> = {
  'error.msg.self.service.password.renew.token.invalid': ['Invalid code', 'The code is not valid. Check it and try again.'],
  'error.msg.self.service.password.renew.token.expired': ['Code expired', 'The code expired. Request a new one.'],
  'error.msg.self.service.password.renew.token.consumed': ['Code already used', 'This code was already used. Request a new one.'],
  'error.msg.self.service.password.renew.passwords.do.not.match': ['Incorrect data', 'Passwords do not match'],
  'error.msg.self.service.password.renew.policy.violation': ['Password not allowed', 'The password does not meet the security policy. Try a different one.'],
  'error.msg.password.already.used': ['Old password', 'This password has already been used before, enter a different password']
};

/**
 * Step 3 of «Recupera tu acceso»: verification code + new password.
 * POST /self/password/renew { username, externalAuthenticationToken, password, repeatPassword }.
 */
@Component({
    selector: 'app-renew-password',
    templateUrl: './renew-password.page.html',
    styleUrls: ['../../forgot-password.page.scss', './renew-password.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class RenewPasswordPage implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  renewForm: UntypedFormGroup;

  readonly maxLength = PASSWORD_POLICY_MAX_LENGTH;

  /** Username from «Recupera tu acceso» (router state); enables «Reenviar código» and goes with the code. */
  username = '';

  isSubmitting = false;

  isResending = false;

  private subscriptions = new Subscription();

  private readonly formBuilder = inject(UntypedFormBuilder);

  private readonly helpersService = inject(HelpersService);

  private readonly userService = inject(UserService);

  private readonly router = inject(Router);

  private readonly translate = inject(TranslateService);

  private readonly alertController = inject(AlertController);

  private readonly toastController = inject(ToastController);

  private readonly cdr = inject(ChangeDetectorRef);

  ngOnInit() {
    this.renewForm = this.formBuilder.group({
      token: ['', [Validators.required, Validators.minLength(RESET_CODE_MIN_LENGTH)]],
      password: ['', [Validators.required, CustomValidators.ValidatePasswordPolicy]],
      repeatPassword: ['', [Validators.required]]
    }, {
      validator: CustomValidators.ValidateMatch('password', 'repeatPassword')
    });

    const state = (this.router.getCurrentNavigation()?.extras?.state ?? history.state ?? {}) as { username?: string };
    this.username = /^[0-9]{10}$/.test(state.username || '') ? state.username : '';

    // One subscription per field (the old (input) handler subscribed again on every keystroke).
    this.keepOnly('token', /[^0-9]/g);
    this.keepOnly('password', RENEW_PASSWORD_NOT_ALLOWED);
    this.keepOnly('repeatPassword', RENEW_PASSWORD_NOT_ALLOWED);
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }

  get codeComplete(): boolean {
    return !!this.renewForm?.get('token')?.valid;
  }

  /** Request body exactly as the contract says (no `shaded`, no `token`); the service adds the username. */
  static toRenewBody(value: { token?: string; password?: string; repeatPassword?: string }): RenewPasswordBody {
    return {
      externalAuthenticationToken: String(value.token || '').trim(),
      ['password']: value.password || '',
      ['repeatPassword']: value.repeatPassword || ''
    };
  }

  /** Error code from a failed request; the body may be text (responseType 'text') or JSON. */
  static errorCode(error: { error?: unknown }): string {
    const raw = error?.error;
    const body = (typeof raw === 'string' ? UserService.parseTextOrJson(raw) : raw) as
      { userMessageGlobalisationCode?: string; errors?: { userMessageGlobalisationCode?: string }[] } | null;
    return body?.errors?.[0]?.userMessageGlobalisationCode || body?.userMessageGlobalisationCode || '';
  }

  renew() {
    if (this.renewForm.invalid || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    this.cdr.markForCheck();
    this.helpersService.presentLoading();

    this.userService.renewPassword(RenewPasswordPage.toRenewBody(this.renewForm.value), this.username).toPromise()
      .then(async () => {
        this.helpersService.hideLoading();
        await this.presentSuccess();
        this.router.navigate(['/login'], { replaceUrl: true });
      })
      .catch(async error => {
        this.helpersService.hideLoading();
        if (error?.status === 504 || error?.status === 0) {
          return; // No connection: the interceptor already informs the user.
        }
        const [title, message] = RENEW_ERRORS[RenewPasswordPage.errorCode(error)]
          || ['Incorrect data', 'The provided authentication code is incorrect'];
        await this.helpersService.showErrorMessage(title, message);
      })
      .finally(() => {
        this.helpersService.hideLoading();
        this.isSubmitting = false;
        this.cdr.markForCheck();
      });
  }

  /** «Reenviar código»: same request as step 1; the toast only after the server accepts it. */
  resendCode() {
    if (!this.username || this.isResending) {
      return;
    }
    this.isResending = true;
    this.helpersService.presentLoading();
    this.userService.recoverPassword({ username: this.username }, 'request').toPromise()
      .then(() => this.presentToast('We sent you a new code.'))
      .catch(async error => {
        if (error?.status !== 504 && error?.status !== 0) {
          await this.helpersService.showErrorMessage();
        }
      })
      .finally(() => {
        this.helpersService.hideLoading();
        this.isResending = false;
        this.cdr.markForCheck();
      });
  }

  private keepOnly(key: string, notAllowed: RegExp) {
    const control = this.renewForm.get(key);
    this.subscriptions.add(control.valueChanges.subscribe(value => {
      const clean = String(value ?? '').replace(notAllowed, '');
      if (clean !== value) {
        control.setValue(clean, { emitEvent: false });
      }
    }));
  }

  private async presentSuccess(): Promise<void> {
    const t = await this.translate.get([
      'Password updated',
      'The password was updated correctly, you can now access mobile banking with your new password',
      'Sign in'
    ]).toPromise();
    const alert = await this.alertController.create({
      cssClass: ['fb-alert', 'fb-alert--success'],
      header: t['Password updated'],
      message: t['The password was updated correctly, you can now access mobile banking with your new password'],
      backdropDismiss: false,
      buttons: [{ text: t['Sign in'], cssClass: 'fb-alert__primary' }]
    });
    await alert.present();
    await alert.onDidDismiss();
  }

  private async presentToast(key: string) {
    const toast = await this.toastController.create({
      message: await this.translate.get(key).toPromise(),
      duration: 4000,
      position: 'bottom'
    });
    await toast.present();
  }

}
