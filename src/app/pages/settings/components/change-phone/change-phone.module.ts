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

import { ChangePhonePageRoutingModule } from './change-phone-routing.module';
import { InputErrorModule } from '@components/input-error/input-error.module';

import { ChangePhonePage } from './change-phone.page';
import { TranslateModule } from '@ngx-translate/core';
import { HeaderModule } from '@components/header/header.module';
import { FooterModule } from '@components/footer/footer.module';
import { AutomaticTokenPageModule } from '@pages/automatic-token/automatic-token.module';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    ReactiveFormsModule,
    ChangePhonePageRoutingModule,
    InputErrorModule,
    TranslateModule,
    HeaderModule,
    FooterModule,
    AutomaticTokenPageModule
  ],
  declarations: [ChangePhonePage]
})
export class ChangePhonePageModule {}
