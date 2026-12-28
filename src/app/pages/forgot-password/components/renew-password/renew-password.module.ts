/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular/lazy';

import { RenewPasswordPageRoutingModule } from './renew-password-routing.module';

import { RenewPasswordPage } from './renew-password.page';
import { TranslateModule } from '@ngx-translate/core';
import { PasswordPolicyModule } from '@components/password-policy/password-policy.module';
import { InputErrorModule } from '@components/input-error/input-error.module';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    RenewPasswordPageRoutingModule,
    TranslateModule,
    PasswordPolicyModule,
    ReactiveFormsModule,
    InputErrorModule
  ],
  declarations: [RenewPasswordPage]
})
export class RenewPasswordPageModule {}
