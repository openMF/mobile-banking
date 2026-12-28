/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HeaderModule } from '@components/header/header.module';
import { FooterModule } from '@components/footer/footer.module';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular/lazy';
import { ConfirmationCodePageRoutingModule } from './confirmation-code-routing.module';
import { ConfirmationCodePage } from './confirmation-code.page';
import { TranslateModule } from '@ngx-translate/core';

@NgModule({
  imports: [
    HeaderModule,
    FooterModule,
    InputErrorModule,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    IonicModule,
    ConfirmationCodePageRoutingModule,
    TranslateModule
  ],
  declarations: [ConfirmationCodePage]
})
export class ConfirmationCodePageModule {}
