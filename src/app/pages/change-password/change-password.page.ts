/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthenticationService } from '@services/user/authentication.service';
import { UserService } from '@services/user/user.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-change-password',
  templateUrl: './change-password.page.html',
  styleUrls: ['./change-password.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class ChangePasswordPage implements OnInit {
  passwordForm: UntypedFormGroup;

  loading = false;

  showCurrent = false;

  showNew = false;

  showConfirm = false;

  constructor(
    private formBuilder: UntypedFormBuilder,
    private router: Router,
    private authService: AuthenticationService,
    private userService: UserService,
    private helpersService: HelpersService,
    private translate: TranslateService
  ) {
    this.passwordForm = this.formBuilder.group({
      currentPassword: ['', [Validators.required, Validators.minLength(8)]],
      newPassword: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required]]
    }, { validators: this.passwordMatchValidator });
  }

  ngOnInit() {}

  passwordMatchValidator(form: UntypedFormGroup) {
    const newPassword = form.get('newPassword')?.value;
    const confirmPassword = form.get('confirmPassword')?.value;
    return newPassword === confirmPassword ? null : { mismatch: true };
  }

  async submitPassword() {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    await this.helpersService.presentLoading();

    try {
      // TODO: Call the change password endpoint
      // For now, just navigate to dashboard
      this.router.navigate(['/dashboard']);
    } catch (error) {
      await this.helpersService.showErrorMessage(
        'Error',
        'Failed to change password. Please try again.'
      );
    } finally {
      this.loading = false;
      await this.helpersService.hideLoading();
    }
  }

  toggleCurrentVisibility() {
    this.showCurrent = !this.showCurrent;
  }

  toggleNewVisibility() {
    this.showNew = !this.showNew;
  }

  toggleConfirmVisibility() {
    this.showConfirm = !this.showConfirm;
  }
}
