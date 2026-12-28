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

import { Tab2PageRoutingModule } from './tab2-routing.module';

import { Tab2Page } from './tab2.page';
import { TranslateModule } from '@ngx-translate/core';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { BirthDateFieldModule } from '@components/birth-date-field/birth-date-field.module';
import { KycModule } from '../kyc/kyc.module';
import { EnrollmentActivationModule } from '../enrollment-activation/enrollment-activation.module';

@NgModule({ declarations: [Tab2Page], imports: [CommonModule,
        FormsModule,
        IonicModule,
        Tab2PageRoutingModule,
        TranslateModule,
        ReactiveFormsModule,
        InputErrorModule,
        KycModule,
        BirthDateFieldModule,
        EnrollmentActivationModule], providers: [provideHttpClient(withXhr(), withInterceptorsFromDi())] })
export class Tab2PageModule {}
