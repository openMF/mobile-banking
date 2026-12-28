/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LocalizedDateModule } from '@pipes/localized-date/localized-date.module';
import { NgModule, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { CardAccountComponent } from './card-account.component';
import { IonicModule } from '@ionic/angular/lazy';
import { MoneyFormatModule } from '@components/money-format/money-format.module';
import { TranslateModule } from '@ngx-translate/core';
import { MoneyPipeModule } from '@pipes/money/money.module';

@NgModule({
  declarations: [CardAccountComponent],
  imports: [
    CommonModule,
    LocalizedDateModule,
    IonicModule,
    MoneyFormatModule,
    TranslateModule,
    MoneyPipeModule
  ],
  exports: [CardAccountComponent],
  providers: [CurrencyPipe],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class CardAccountModule { }
