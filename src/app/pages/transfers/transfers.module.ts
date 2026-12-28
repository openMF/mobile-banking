/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { StateMessageModule } from '@components/state-message/state-message.module';
import { RevealModule } from '@components/reveal/reveal.module';
import { TransferReviewComponent } from './components/transfer-review/transfer-review.component';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular/lazy';

import { TranfersPageRoutingModule } from './transfers-routing.module';

import { TransfersPage } from './transfers.page';
import { TranslateModule } from '@ngx-translate/core';
import { CardAccountModule } from '@components/card-account/card-account.module';
import { ManageAccountPageModule } from './components/manage-account/manage-account.module';
import { HeaderModule } from '@components/header/header.module';
import { BottomBarModule } from '@components/bottom-bar/bottom-bar.module';
import { FooterModule } from '@components/footer/footer.module';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { TransferSuccessPageModule } from './components/transfer-success/transfer-success.module';
import { AutomaticTokenPageModule } from '@pages/automatic-token/automatic-token.module';
import { TransactionPinAuthorizeModule } from '@components/transaction-pin-authorize/transaction-pin-authorize.module';

@NgModule({
  imports: [
    BottomBarModule,
    TranslateModule,
    CommonModule,
    FormsModule,
    IonicModule,
    TranfersPageRoutingModule,
    CardAccountModule,
    ReactiveFormsModule,
    ManageAccountPageModule,
    StateMessageModule,
    TransferSuccessPageModule,
    HeaderModule,
    FooterModule,
    InputErrorModule,
    AutomaticTokenPageModule,
    TransactionPinAuthorizeModule,
    RevealModule
  ],
  declarations: [TransfersPage, TransferReviewComponent]
})
export class TransfersPageModule {}
