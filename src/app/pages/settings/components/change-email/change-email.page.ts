/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';
import { ModalController, NavController } from '@ionic/angular/lazy';
import { Subscription } from 'rxjs';
import * as CustomValidators from '@globals/custom.validator';
import { UserService } from '@services/user/user.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { LoginInfo } from '@globals/interfaces/login-info';
import { ClientsService } from '@services/clients/clients.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { LegacySoftTokenPage } from '@pages/automatic-token/legacy-soft-token.page';
import { BRAND } from '@core/brand/brand';

/** Common email domains offered after "@" (tap to complete). */
const COMMON_DOMAINS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com.mx', 'icloud.com', 'live.com.mx'];

@Component({
    selector: 'app-change-email',
    templateUrl: './change-email.page.html',
    styleUrls: ['./change-email.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ChangeEmailPage implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  form: UntypedFormGroup;

  public currentEmail = '';

  public maskedCurrent = '';

  public suggestions: string[] = [];

  /** True from the tap on "Cambiar correo" until the flow ends (blocks double taps). */
  public isSubmitting = false;

  private emailSub: Subscription;

  constructor(
      public formBuilder: UntypedFormBuilder,
      private userService: UserService,
      private secureStore: SecureStoreService,
      private clientsService: ClientsService,
      private helpersService: HelpersService,
      protected modalController: ModalController,
      private navCtrl: NavController,
      private cdr: ChangeDetectorRef
    ) {

    this.form = formBuilder.group({
      shaded: true,
      email: ["", Validators.compose([
        Validators.required,
        CustomValidators.ValidateEmail
      ])]
    });

    // The validator only accepts lowercase, and phone keyboards capitalize the first letter:
    // normalize as the user types (lowercase, no spaces) and update the domain suggestions.
    const control = this.form.get('email');
    this.emailSub = control.valueChanges.subscribe(value => {
      const clean = String(value || '').toLowerCase().replace(/\s+/g, '');
      if (clean !== value) {
        control.setValue(clean, { emitEvent: false });
      }
      this.suggestions = this.domainSuggestions(clean);
    });
  }

  ngOnInit() {
    // The new-email field starts empty; the current email is shown separately.
    Promise.all([this.clientsService.getLoginInfo(), this.secureStore.get('personal-info')])
      .then(([loginInfo, info]: [LoginInfo, any]) => {
        this.currentEmail = String(loginInfo?.email || info?.emailAddress || info?.email || '').toLowerCase();
        const [user, domain] = this.currentEmail.split('@');
        this.maskedCurrent = user && domain ? `${user.charAt(0)}••••@${domain}` : '';
        this.cdr.markForCheck();
      })
      .catch(() => {});
  }

  ngOnDestroy() {
    this.emailSub?.unsubscribe();
  }

  get emailValue(): string {
    return String(this.form.get('email')?.value || '');
  }

  get formatOk(): boolean {
    return this.emailValue.length > 0 && !this.form.get('email')?.errors;
  }

  get differentFromCurrent(): boolean {
    return this.emailValue.length > 0 && this.emailValue !== this.currentEmail;
  }

  get canSubmit(): boolean {
    return this.form.valid && this.differentFromCurrent && !this.isSubmitting;
  }

  /** After "@": the common domains that start with what was typed (hidden once complete). */
  private domainSuggestions(value: string): string[] {
    const at = value.indexOf('@');
    if (at < 1 || value.indexOf('@', at + 1) !== -1) {
      return [];
    }
    const typed = value.slice(at + 1);
    return COMMON_DOMAINS.filter(d => d.startsWith(typed) && d !== typed).slice(0, 4);
  }

  public applyDomain(domain: string) {
    const user = this.emailValue.split('@')[0];
    const control = this.form.get('email');
    control.setValue(`${user}@${domain}`);
    control.markAsTouched();
  }

  public trackByDomain(_: number, domain: string) {
    return domain;
  }

  private setSubmitting(value: boolean) {
    this.isSubmitting = value;
    // Zoneless app: re-render the button after async steps.
    this.cdr.markForCheck();
  }

  async changeEmail() {

    if (!this.canSubmit) { return; }
    this.setSubmitting(true);

    const modal = await this.modalController.create({
      component: LegacySoftTokenPage,
      cssClass: 'confirm-sheet-modal',
      breakpoints: [0, 1],
      initialBreakpoint: 1
    });
    await modal.present();
    const { data } = await modal.onDidDismiss();

    // Closing the confirmation sheet without confirming returns no data.
    if (!data?.accept) {
      this.setSubmitting(false);
      return;
    }

    const form = { ...this.form.value };
    this.helpersService.presentLoading();
    this.userService.changeData(form)
      .toPromise()
      .then( async () => {
        await this.updateEmail(form.email);
        await this.helpersService.showSuccessMessage('Successful change', 'Your email has been modified correctly');
        this.navCtrl.navigateBack(['/settings']);
      })
      .catch( async error => {
        if (error?.status === 504 || error?.status === 0) {
          // Connectivity problems are reported by the HTTP interceptor.
        } else if (error?.error?.userMessageGlobalisationCode === 'error.msg.unknown.data.integrity.issue') {
          await this.helpersService.showErrorMessage(
            'Email already exists',
            'Please try using a different email'
          );
        } else {
          this.helpersService.showErrorMessage();
        }
      })
      .finally(() => {
        this.helpersService.hideLoading();
        this.setSubmitting(false);
      });
  }

  /** Keep both stored copies in sync so Settings shows the new email. */
  private async updateEmail(email: string): Promise<void> {
    const [loginInfo, info] = await Promise.all([this.clientsService.getLoginInfo() as Promise<LoginInfo>, this.secureStore.get<any>('personal-info')]);
    if (loginInfo) {
      loginInfo.email = email;
      await this.secureStore.set('login-info', loginInfo);
    }
    if (info) {
      info.emailAddress = email;
      await this.secureStore.set('personal-info', info);
    }
  }

}
