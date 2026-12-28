/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import * as CustomValidators from '@globals/custom.validator';
import { UserService } from '@services/user/user.service';
import { ClientsService } from '@services/clients/clients.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { LoginInfo } from '@globals/interfaces/login-info';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { LegacySoftTokenPage } from '@pages/automatic-token/legacy-soft-token.page';
import { ModalController, NavController } from '@ionic/angular/lazy';
import { BRAND } from '@core/brand/brand';

@Component({
    selector: 'app-change-phone',
    templateUrl: './change-phone.page.html',
    styleUrls: ['./change-phone.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ChangePhonePage implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  form: UntypedFormGroup;

  /** Current number on file (digits only) and its masked form for display. */
  public currentPhone = '';

  public maskedCurrent = '';

  /** True from the tap on "Cambiar número" until the flow ends (blocks double taps). */
  public isSubmitting = false;

  private phoneSub: Subscription;

  constructor(public formBuilder: UntypedFormBuilder,
    protected modalController: ModalController,
    private userService: UserService,
    private clientsService: ClientsService,
    private helpersService: HelpersService,
    private secureStore: SecureStoreService,
    private navCtrl: NavController,
    private cdr: ChangeDetectorRef
    ) {

    this.form = formBuilder.group({
      shaded: true,
      phone: ["", Validators.compose([
        Validators.required,
        CustomValidators.ValidatePhoneNumber
      ])]
    });

    // Digits only, max 10; pasted "55 1234 5678" becomes "5512345678". One subscription, not one per keystroke.
    const control = this.form.get('phone');
    this.phoneSub = control.valueChanges.subscribe(value => {
      const clean = String(value || '').replace(/[^0-9]/g, '').slice(0, 10);
      if (clean !== value) {
        control.setValue(clean, { emitEvent: false });
      }
    });
  }

  ngOnInit() {
    // The new-number field starts empty; the current number is shown separately.
    Promise.all([this.clientsService.getLoginInfo(), this.secureStore.get('personal-info'), this.secureStore.get('username')])
      .then(([loginInfo, info, username]: [LoginInfo, any, string]) => {
        this.currentPhone = String(loginInfo?.phone || info?.mobileNo || username || '').replace(/\D/g, '');
        this.maskedCurrent = this.currentPhone.length >= 4 ? `•••• ${this.currentPhone.slice(-4)}` : '';
        this.cdr.markForCheck();
      })
      .catch(() => {});
  }

  ngOnDestroy() {
    this.phoneSub?.unsubscribe();
  }

  get digits(): number {
    return String(this.form.get('phone')?.value || '').length;
  }

  get tenDigits(): boolean {
    return this.digits === 10;
  }

  get differentFromCurrent(): boolean {
    const value = String(this.form.get('phone')?.value || '');
    return value.length > 0 && value !== this.currentPhone;
  }

  get canSubmit(): boolean {
    return this.form.valid && this.differentFromCurrent && !this.isSubmitting;
  }

  private setSubmitting(value: boolean) {
    this.isSubmitting = value;
    // Zoneless app: re-render the button after async steps.
    this.cdr.markForCheck();
  }

  async changePhone() {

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
      .then(async () => {
        await this.updatePhone(form.phone);
        await this.helpersService.showSuccessMessage('Successful change', 'Your phone has been modified correctly');
        this.navCtrl.navigateBack(['/settings']);
      })
      .catch( async error => {
        if (error?.status === 504 || error?.status === 0) {
          // Connectivity problems are reported by the HTTP interceptor.
        } else {
          this.helpersService.showErrorMessage();
        }
      })
      .finally(() => {
        this.helpersService.hideLoading();
        this.setSubmitting(false);
      });
  }

  /** Keep both stored copies in sync so Settings and the menu show the new number. */
  private async updatePhone(phone: string): Promise<void> {
    const [loginInfo, info] = await Promise.all([this.clientsService.getLoginInfo() as Promise<LoginInfo>, this.secureStore.get<any>('personal-info')]);
    if (loginInfo) {
      loginInfo.phone = phone;
      await this.secureStore.set('login-info', loginInfo);
    }
    if (info) {
      info.mobileNo = phone;
      await this.secureStore.set('personal-info', info);
    }
  }

}
