/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import * as CustomValidators from '@globals/custom.validator';
import { UserService } from '@services/user/user.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { MenuController, ModalController } from '@ionic/angular/lazy';
import { AuthenticationService } from '@services/user/authentication.service';
import { LegacySoftTokenPage } from '@pages/automatic-token/legacy-soft-token.page';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { TranslateService } from '@ngx-translate/core';
import { TransactionAuthorizationFlowService } from '@components/transaction-pin-authorize/transaction-authorization-flow.service';
import { StepUpService } from '@services/stepup/step-up.service';
import { apiErrorInfo, errorIs, lockMinutes, pinErrorMessage } from '@services/transaction-pin/transaction-pin-helpers';
import { PasswordAuthorization } from '@services/user/user.service';
import { NEW_PASSWORD_NOT_ALLOWED, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } from '@globals/constants/validation.constants';

import { CryptoService } from '@globals/utils/crypto.service';
import { BRAND } from '@core/brand/brand';

/** Operation of the server that protects PUT /self/user. */
const PROTECTED_ACTION = 'CHANGE_PASSWORD';

@Component({
    selector: 'app-change-password',
    templateUrl: './change-password.page.html',
    styleUrls: ['./change-password.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ChangePasswordPage implements OnInit {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  // Expose constants to template
  readonly PASSWORD_MAX_LENGTH = PASSWORD_MAX_LENGTH;

  form: UntypedFormGroup;

  /** True from the tap on "Cambiar contraseña" until the flow ends (blocks double taps). */
  public isSubmitting = false;

  inputTypes: any = {
    pin: {
      icon: true,
      type: 'password'
    },
    newPassword: {
      icon: true,
      type: 'password'
    },
    confirmPassword: {
      icon: true,
      type: 'password'
    },
    oldPassword: {
      icon: true,
      type: 'password'
    },
  }

  private readonly translate = inject(TranslateService);

  private readonly stepUpService = inject(StepUpService);

  private readonly authorizationFlow = inject(TransactionAuthorizationFlowService);

  constructor(
    private router: Router, 
    public formBuilder: UntypedFormBuilder, 
    public menuCtrl: MenuController, 
    private userService: UserService, 
    private helpersService: HelpersService,
    private authenticationService: AuthenticationService,
    protected modalController: ModalController,
    protected secureStore: SecureStoreService,
    private cdr: ChangeDetectorRef
  ) {
    this.form = formBuilder.group({
      oldPassword: ["", [Validators.required, Validators.minLength(PASSWORD_MIN_LENGTH), Validators.maxLength(PASSWORD_MAX_LENGTH)]],
      // New password: the global policy (sign-in style limits only for the current one).
      newPassword: ["", [Validators.required, CustomValidators.ValidatePasswordPolicy]],
      confirmPassword: ["", Validators.required]
    }, {
      validator: CustomValidators.ValidateMatch('newPassword', 'confirmPassword')
    });
  }

  ngOnInit() {
    // As in «Recupera tu acceso»: spaces, accents and emoji are never typed into the new password.
    for (const key of ['newPassword', 'confirmPassword']) {
      const control = this.form.get(key);
      control?.valueChanges.subscribe(value => {
        const clean = String(value ?? '').replace(NEW_PASSWORD_NOT_ALLOWED, '');
        if (clean !== (value ?? '')) {
          control.setValue(clean, { emitEvent: false });
        }
      });
    }
  }

  get newPasswordValue(): string {
    return this.form.get('newPassword')?.value || '';
  }

  get passwordsMatch(): boolean {
    const confirm = this.form.get('confirmPassword')?.value || '';
    return this.newPasswordValue.length > 0 && this.newPasswordValue === confirm;
  }

  /** The server rejects reused passwords; checking the current one here saves a round-trip. */
  get differentFromCurrent(): boolean {
    const current = this.form.get('oldPassword')?.value || '';
    return this.newPasswordValue.length > 0 && this.newPasswordValue !== current;
  }

  get canSubmit(): boolean {
    return this.form.valid && this.differentFromCurrent && !this.isSubmitting;
  }

  private setSubmitting(value: boolean) {
    this.isSubmitting = value;
    // Zoneless app: re-render the button after async steps.
    this.cdr.markForCheck();
  }


  viewPassword(inputName: string) {
    this.inputTypes[inputName].icon = !this.inputTypes[inputName].icon;
    this.inputTypes[inputName].type = this.inputTypes[inputName].type === 'password' && 'text' || 'password';
  }

  // toOnlyRegex removed - no longer needed for password fields

  async getCurrentUser(): Promise<any> {

      try {

        const oldPassword = this.form.get('oldPassword').value;

        if (!oldPassword) {
          throw new Error('Contraseña Incorrecta');
        }
      
        const encryptedUser = await this.secureStore.get<string>('user-hash');
        // Current format: key = SHA-256 of the password. Older installs stored the hash with the
        // plain password as key; accept that too until the next sign-in rewrites it.
        const keys = [await CryptoService.sha256(oldPassword), oldPassword];
        const decrypted = await Promise.all(keys.map(key => this.decryptUser(encryptedUser, key)));
        const usuario = decrypted.find(u => !!u);
        if (!usuario) {
          throw new Error('Contraseña Incorrecta');
        }

        return Promise.resolve({username: usuario.username, password: usuario.password});

      } catch(error) {
     
        await this.helpersService.showErrorMessage('Incorrect password', 'Please verify your password and try again');

        return Promise.resolve(null);
      }
   
    }

  /** Returns the stored user if `key` decrypts 'user-hash', otherwise null. */
  private async decryptUser(encryptedUser: string, key: string): Promise<any> {
    try {
      const text = await CryptoService.aesDecrypt(encryptedUser, key);
      const user = text ? JSON.parse(text) : null;
      return user && user.username ? user : null;
    } catch (e) {
      return null;
    }
  }

  /**
   * PIN + dynamic key, or a code, when the server protects the password change; otherwise only a confirmation.
   * `null` when the person stops.
   */
  private async authorize(): Promise<PasswordAuthorization | null> {
    const outcome = await this.authorizationFlow.authorizeIfRequired(
      PROTECTED_ACTION, {}, this.translate.instant('Change password'));
    if (outcome.kind === 'authorized') {
      return { pinToken: outcome.token };
    }
    if (outcome.kind === 'stopped') {
      return null;
    }
    const config = await this.stepUpService.getConfig().catch(() => null);
    if (config?.enabled && config.protectedActions?.includes(PROTECTED_ACTION)) {
      const stepUpToken = await this.authorizationFlow.requestOtpToken(PROTECTED_ACTION, {}, config);
      return stepUpToken ? { stepUpToken } : null;
    }
    const modal = await this.modalController.create({
      component: LegacySoftTokenPage,
      cssClass: 'confirm-sheet-modal',
      breakpoints: [0, 1],
      initialBreakpoint: 1
    });
    await modal.present();
    const { data } = await modal.onDidDismiss();
    return data?.accept ? {} : null;
  }

  private explainAuthorization(err: unknown) {
    const info = apiErrorInfo(err);
    if (info.status === 0 || info.status === 504) {
      return; // The interceptor already explains it.
    }
    if (errorIs(info, 'stepup.locked') || errorIs(info, 'stepup.rate.limited')) {
      this.helpersService.showErrorMessage(
        'Dynamic key', this.translate.instant('Try again in {{minutes}} min.', { minutes: lockMinutes(info.retryAfterSeconds) }));
      return;
    }
    this.helpersService.showErrorMessage('Transaction PIN', pinErrorMessage(info));
  }

  async changePassword() {

    if (!this.canSubmit) {
      return;
    }
    this.setSubmitting(true);

    const usuario = await this.getCurrentUser();

    if (!usuario) {
      this.setSubmitting(false);
      return;
    }

    let authorization: PasswordAuthorization | null;
    try {
      authorization = await this.authorize();
    } catch (err) {
      this.explainAuthorization(err);
      authorization = null;
    }
    if (!authorization) {
      this.setSubmitting(false);
      return;
    }

      const form = { ...this.form.value };

      this.helpersService.presentLoading();

      const formData = {
        pass: form.newPassword,
        repeatPass: form.confirmPassword
      };

      this.userService.changePassword(formData, authorization)
        .toPromise()
        .then(async () => {
          // Actualizar user-hash con la contraseña nueva para que el login con PIN siga funcionando
          const userString = JSON.stringify({
            username: usuario.username,
            ['password']: form.newPassword,
            curp: usuario.curp,
            email: usuario.email
          });
          await this.secureStore.set('user-hash', await CryptoService.aesEncrypt(userString, form.newPassword));

          await this.helpersService.showSuccessMessage('Successful change', 'Your password has been modified correctly');
          this.authenticationService.logout(true);
          this.router.navigate(['/login'], { replaceUrl: true });
        })
        .catch( async error => {
          if (error.status === 504 || error.status === 0) {
           
          } else if (error?.error?.userMessageGlobalisationCode === 'error.msg.password.already.used') {
            await this.helpersService.showErrorMessage('Old password','This password has already been used before, enter a different password');
          } else {
            this.helpersService.showErrorMessage();
          }
        })
        .finally( () => {
          this.helpersService.hideLoading();
          this.setSubmitting(false);
        } );

   
  }

}