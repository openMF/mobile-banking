/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular/lazy';
import { TranslateModule } from '@ngx-translate/core';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { PasswordPolicyModule } from '@components/password-policy/password-policy.module';
import { CompanyStep1PageRoutingModule } from './company-step1-routing.module';
import { CompanyStep1Page } from './company-step1.page';

@NgModule({
  imports: [CommonModule, ReactiveFormsModule, IonicModule, TranslateModule, InputErrorModule, PasswordPolicyModule, CompanyStep1PageRoutingModule],
  declarations: [CompanyStep1Page],
})
export class CompanyStep1PageModule {}
