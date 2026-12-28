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

import { Tab4PageRoutingModule } from './tab4-routing.module';

import { Tab4Page } from './tab4.page';
import { TranslateModule } from '@ngx-translate/core';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { PasswordPolicyModule } from '@components/password-policy/password-policy.module';
import { KycModule } from '../kyc/kyc.module';

@NgModule({ declarations: [Tab4Page], imports: [CommonModule,
        FormsModule,
        IonicModule,
        Tab4PageRoutingModule,
        TranslateModule,
        ReactiveFormsModule,
        InputErrorModule,
        KycModule,
        PasswordPolicyModule], providers: [provideHttpClient(withXhr(), withInterceptorsFromDi())] })
export class Tab4PageModule {}
