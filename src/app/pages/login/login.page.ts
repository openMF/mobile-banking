/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, ViewChild, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Subscription } from 'rxjs';
import { Validators, UntypedFormGroup, UntypedFormBuilder } from '@angular/forms';
import { AuthenticationService } from '@services/user/authentication.service';
import { NavController, IonInput } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { HelpersService } from '@services/helpers/helpers.service';
import { BRAND } from '@core/brand/brand';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@globals/constants/validation.constants';

@Component({
    selector: 'app-login',
    templateUrl: './login.page.html',
    styleUrls: ['./login.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LoginPage implements OnInit, OnDestroy {
  /** Longest password accepted (global policy maximum). */
  readonly PASSWORD_MAX_LENGTH = PASSWORD_MAX_LENGTH;

  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  icon = true;

  type = 'password';

  loginForm: UntypedFormGroup;

  disabledButtons = false;

  interval;

  textTitle = '';

  showImage = true;

  isSubmitting = false;

  private usernameSub: Subscription;

  constructor(
      public formBuilder: UntypedFormBuilder,
      private authenticationService: AuthenticationService,
      private navCtrl: NavController,
      private helpersService: HelpersService,
      protected translate: TranslateService,
      private cdr: ChangeDetectorRef
    ) {
    this.loginForm = formBuilder.group({
      username: ['', Validators.compose([
        Validators.required,
        Validators.minLength(10)
      ])],
      // Sign-in field of the global password policy: no new-password rules (older accounts), never cut a compliant one.
      password: ['', Validators.compose([
        Validators.required,
        Validators.minLength(PASSWORD_MIN_LENGTH),
        Validators.maxLength(PASSWORD_MAX_LENGTH)
      ])]
    });
    // Username is a 10-digit number: strip anything else as the user types (one subscription only).
    // Digits only, cut to 10 after cleaning (so a pasted "55 1234 5678" still works).
    this.usernameSub = this.toOnlyRegex('username', '[^0-9]', true, 10);
    this.formSub = this.loginForm.valueChanges.subscribe(() => this.clearAuthError());
  }

  ngOnInit() {
  }

  ngOnDestroy() {
    this.usernameSub?.unsubscribe();
    this.formSub?.unsubscribe();
  }

  @ViewChild('passwordInput') passwordInput: IonInput;

  /** Inline sign-in error ('credentials' | 'session' | 'unknown'), cleared when the user edits a field. */
  public authError: 'credentials' | 'session' | 'unknown' | null = null;

  public shake = false;

  private formSub: Subscription;

  /** Show/hide toggles for the username and the password (both masked by default). */
  public usernameVisible = false;

  public passwordVisible = false;

  ionViewWillEnter() {
    this.showImage = true;
  }

  ionViewWillLeave() {
    this.clearAuthError();
    // Mask both fields again for the next visit.
    this.usernameVisible = false;
    this.passwordVisible = false;
    this.showImage = false;
  }

  public Route(route: string) {
    this.showImage = false;
    this.navCtrl.navigateRoot([route]);
  }

  toOnlyRegex(key: string, regex: string, uppercase = true, maxLength?: number): Subscription {
    const inputName = this.loginForm.get(key);
    const pattern = new RegExp(regex, 'g');
    return inputName.valueChanges.subscribe(value => {
      let clean = ((uppercase ? (value || '').toUpperCase() : (value || '')) as string).replace(pattern, '');
      if (maxLength) {
        clean = clean.slice(0, maxLength);
      }
      if (clean !== value) {
        inputName.setValue(clean, { emitEvent: false });
      }
    });
  }

  signIn() {
    if (this.loginForm.invalid || this.isSubmitting) {
      return;
    }
    const form = { ...this.loginForm.value };
    this.isSubmitting = true;
    this.cdr.markForCheck();
    this.clearAuthError();
    this.authenticationService.login(form, true, { inlineErrors: true }).catch( async err => {
      const kind = err?.authErrorKind;
      if (kind === 'locked') {
        this.helpersService.blockYourAccountMessage(form.username);
      } else if (kind === 'credentials' || kind === 'session' || kind === 'unknown') {
        this.showAuthError(kind);
      }
    }).finally(() => {
      // Zoneless app: re-render the button once the request settles.
      this.isSubmitting = false;
      this.cdr.markForCheck();
    });
  }

  /** Inline error: shake the fields, clear and focus the password so the user can retype right away. */
  private showAuthError(kind: 'credentials' | 'session' | 'unknown') {
    this.authError = kind;
    if (kind === 'credentials') {
      const password = this.loginForm.get('password');
      password.setValue('', { emitEvent: false });
      // Fresh field: the alert explains what happened, so no "required" message under it.
      password.markAsPristine();
      password.markAsUntouched();
      this.shake = false;
      this.cdr.markForCheck();
      requestAnimationFrame(() => {
        this.shake = true;
        this.cdr.markForCheck();
        setTimeout(() => { this.shake = false; this.cdr.markForCheck(); }, 520);
      });
      setTimeout(() => this.passwordInput?.setFocus(), 80);
    }
    this.cdr.markForCheck();
  }

  public clearAuthError() {
    if (this.authError) {
      this.authError = null;
      this.cdr.markForCheck();
    }
  }

  viewPassword() {
    if (this.icon) {
      this.icon = false;
      this.type = 'text';
    } else {
      this.icon = true;
      this.type = 'password';
    }
  }

}
