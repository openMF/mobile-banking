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

import { SoftTokenPageRoutingModule } from './soft-token-routing.module';

import { SoftTokenPage } from './soft-token.page';
import { TranslateModule } from '@ngx-translate/core';
import { AutomaticTokenPageModule } from '@pages/automatic-token/automatic-token.module';
import { TransactionPinAuthorizeModule } from '@components/transaction-pin-authorize/transaction-pin-authorize.module';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    SoftTokenPageRoutingModule,
    TranslateModule,
    AutomaticTokenPageModule,
    TransactionPinAuthorizeModule
  ],
  declarations: [SoftTokenPage]
})
export class SoftTokenPageModule {}
