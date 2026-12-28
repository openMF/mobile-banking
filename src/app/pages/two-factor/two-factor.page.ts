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
import { HelpersService } from '@services/helpers/helpers.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-two-factor',
  templateUrl: './two-factor.page.html',
  styleUrls: ['./two-factor.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class TwoFactorPage implements OnInit {
  totpForm: UntypedFormGroup;

  loading = false;

  constructor(
    private formBuilder: UntypedFormBuilder,
    private router: Router,
    private authService: AuthenticationService,
    private helpersService: HelpersService,
    private translate: TranslateService
  ) {
    this.totpForm = this.formBuilder.group({
      code: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(6), Validators.pattern('^[0-9]*$')]]
    });
  }

  ngOnInit() {}

  async submitCode() {
    if (this.totpForm.invalid) {
      this.totpForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    await this.helpersService.presentLoading();

    try {
      // TODO: Call the 2FA verification endpoint
      // For now, just navigate to dashboard
      this.router.navigate(['/dashboard']);
    } catch (error) {
      await this.helpersService.showErrorMessage(
        'Error',
        'Invalid 2FA code. Please try again.'
      );
    } finally {
      this.loading = false;
      await this.helpersService.hideLoading();
    }
  }
}
