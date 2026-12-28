/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthAlertModule } from '@components/auth-alert/auth-alert.module';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular/lazy';

import { SecondLoginPageRoutingModule } from './second-login-routing.module';

import { SecondLoginPage } from './second-login.page';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { TranslateModule } from '@ngx-translate/core';
import { SvgModule } from '@components/svg/svg.module';
import { FooterModule } from '@components/footer/footer.module';
import { HeaderModule } from '@components/header/header.module';
@NgModule({
    imports: [
        CommonModule,
        FormsModule,
        IonicModule,
        SecondLoginPageRoutingModule,
        ReactiveFormsModule,
        InputErrorModule,
        TranslateModule,
    AuthAlertModule,
        SvgModule,
        FooterModule,
        HeaderModule,
    ],
    declarations: [SecondLoginPage]
})
export class SecondLoginPageModule {}
