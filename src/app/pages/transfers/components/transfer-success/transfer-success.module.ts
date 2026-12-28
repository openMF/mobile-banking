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

import { TransferSuccessPageRoutingModule } from './transfer-success-routing.module';

import { TransferSuccessPage } from './transfer-success.page';
import { TranslateModule } from '@ngx-translate/core';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { HeaderModule } from '@components/header/header.module';
import { FooterModule } from '@components/footer/footer.module';
import { MoneyFormatModule } from '@components/money-format/money-format.module';
import { LocalizedDateModule } from '@pipes/localized-date/localized-date.module';

@NgModule({
    imports: [
        CommonModule,
        FormsModule,
        IonicModule,
        TransferSuccessPageRoutingModule,
        IonicModule,
        TranslateModule,
        ReactiveFormsModule,
        InputErrorModule,
        HeaderModule,
        FooterModule,
        MoneyFormatModule,
        LocalizedDateModule
    ],
    declarations: [TransferSuccessPage]
})
export class TransferSuccessPageModule {}
