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
import { TranslateModule } from '@ngx-translate/core';
import { BirthDateFieldModule } from '@components/birth-date-field/birth-date-field.module';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { EnrollmentActivationModule } from '../enrollment-activation/enrollment-activation.module';
import { KycModule } from '../kyc/kyc.module';
import { ShareholdersComponent } from '../shareholders/shareholders.component';
import { CompanyStep2PageRoutingModule } from './company-step2-routing.module';
import { CompanyStep2Page } from './company-step2.page';

@NgModule({
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule, IonicModule, TranslateModule, InputErrorModule, BirthDateFieldModule,
    KycModule, EnrollmentActivationModule, CompanyStep2PageRoutingModule,
  ],
  declarations: [CompanyStep2Page, ShareholdersComponent],
})
export class CompanyStep2PageModule {}
