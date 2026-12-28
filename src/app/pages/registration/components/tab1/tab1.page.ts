/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { Subscription } from 'rxjs';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MenuController } from '@ionic/angular/lazy';
import * as CustomValidators from '@globals/custom.validator';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { AlertController } from '@ionic/angular/lazy';
import { TitleCasePipe } from '@angular/common';
import { NEW_PASSWORD_NOT_ALLOWED, PASSWORD_POLICY_MAX_LENGTH } from '@globals/constants/validation.constants';
import { BRAND } from '@core/brand/brand';

@Component({
    selector: 'app-tab1',
    templateUrl: './tab1.page.html',
    styleUrls: ['./tab1.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class Tab1Page implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  // Expose constants to template
  readonly PASSWORD_MAX_LENGTH = PASSWORD_POLICY_MAX_LENGTH;

  icon = true;

  reIcon = true;

  type = 'password';

  reType = 'password';

  registerForm: UntypedFormGroup;

  registrationType: 'client' | 'social-program';

  private cleanupSubs: Subscription[] = [];

  constructor(
    private router: Router,
    private activatedRoute: ActivatedRoute,
    public formBuilder: UntypedFormBuilder,
    public menuCtrl: MenuController,
    public secureStore: SecureStoreService,
    public alertController: AlertController,
    private titleCase: TitleCasePipe
  ) {

    this.registrationType = this.activatedRoute.snapshot.params.type;

    this.registerForm = formBuilder.group({
      username: [""],
      password: ["", [Validators.required, CustomValidators.ValidatePasswordPolicy]],
      confirmPassword: ["", [Validators.required]],
      email: ["", [Validators.required, CustomValidators.ValidateEmail]],
      mobileNumber: ["", [Validators.required, CustomValidators.ValidatePhoneNumber]],
      firstName: ["", Validators.compose([
        Validators.required,
        Validators.minLength(2),
        CustomValidators.ValidateText
      ])],
      surName: ["", Validators.compose([
        // se comenta por QA 
        //Validators.required,
        Validators.minLength(2),
        CustomValidators.ValidateText
      ])],
      lastName: ["", Validators.compose([
        Validators.required,
        Validators.minLength(2),
        CustomValidators.ValidateText
      ])]
    }, {
      validator: CustomValidators.ValidateMatch('password', 'confirmPassword')
    });

    // Clean the input as the user types: one subscription per field (not one per keystroke).
    const letters = '[^A-Za-znÑäÄëËïÏöÖüÜáéíóúáéíóúÁÉÍÓÚÂÊÎÔÛâêîôûàèìòùÀÈÌÒÙ ]';
    this.cleanupSubs.push(
      this.toOnlyRegex('firstName', letters),
      this.toOnlyRegex('lastName', letters),
      this.toOnlyRegex('surName', letters),
      this.toOnlyRegex('mobileNumber', '[^0-9]', false),
      // New password: the global policy (no spaces, accents or emoji are typed at all, as in «Recupera tu acceso»).
      this.toOnlyRegex('password', NEW_PASSWORD_NOT_ALLOWED.source, false),
      this.toOnlyRegex('confirmPassword', NEW_PASSWORD_NOT_ALLOWED.source, false)
    );
  }

  ngOnDestroy() {
    this.cleanupSubs.forEach(sub => sub.unsubscribe());
  }

  get passwordValue(): string {
    return this.registerForm.get('password')?.value || '';
  }

  get passwordsMatch(): boolean {
    const confirm = this.registerForm.get('confirmPassword')?.value || '';
    return this.passwordValue.length > 0 && this.passwordValue === confirm;
  }

  ngOnInit() {
    // Coming back from step 2 (back arrow, «Editar mis datos», «Cambiar número»): the form shows what was
    // typed. A NEW registration starts empty because «Registrarme» clears the draft.
    this.secureStore.get<Record<string, string>>('registration').then(data => {
      if (data) {
        this.registerForm.patchValue({ ...data, confirmPassword: data['password'] ?? '' });
      }
    }).catch(() => undefined);
  }

  async register() {

    if (!this.registerForm.valid) {
      return;
    }
    const form = { ...this.registerForm.value };
    delete form.confirmPassword;

    await this.secureStore.set('registration', form).then(() => {
      this.router.navigateByUrl(`/registration/${this.registrationType}/tab2`); //second-login
    });

  }

  toOnlyRegex(key: string, regex: string, uppercase = true): Subscription {
    const inputName = this.registerForm.get(key);
    const pattern = new RegExp(regex, 'g');
    return inputName.valueChanges.subscribe(value => {
      const text = String(value || '');
      const clean = (uppercase ? text.toUpperCase() : text).replace(pattern, '');
      if (clean !== value) {
        inputName.setValue(clean, { emitEvent: false });
      }
    });
  }

  viewRePassword() {
    if (this.reIcon) {
      console.log("view repassword");
      this.reIcon = false;
      this.reType = "text";
    } else {
      console.log("not view repassword");
      this.reIcon = true;
      this.reType = "password";
    }
  }

  viewPassword() {
    if (this.icon) {
      console.log("view password");
      this.icon = false;
      this.type = "text";
    } else {
      console.log("not view password");
      this.icon = true;
      this.type = "password";
    }
  }

}
