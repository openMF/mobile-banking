/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular/lazy';

import { CollectCodiQrPageRoutingModule } from './collect-codi-qr-routing.module';

import { CollectCodiQrPage } from './collect-codi-qr.page';
import { RoundingButtonModule } from '@components/rounding-button/rounding-button.module';
import { MoneyFormatModule } from '@components/money-format/money-format.module';
import { TranslateModule } from '@ngx-translate/core';
import { HeaderModule } from '@components/header/header.module';
import { FooterModule } from '@components/footer/footer.module';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    CollectCodiQrPageRoutingModule,
    RoundingButtonModule,
    MoneyFormatModule,
    TranslateModule,
    HeaderModule,
    FooterModule
  ],
  declarations: [CollectCodiQrPage]
})
export class CollectCodiQrPageModule {}
