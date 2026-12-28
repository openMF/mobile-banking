/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular/lazy';
import { TranslateModule } from '@ngx-translate/core';
import { StateMessageModule } from '@components/state-message/state-message.module';
import { TransactionPinAuthorizeModule } from '@components/transaction-pin-authorize/transaction-pin-authorize.module';
import { AutomaticTokenPageModule } from '@pages/automatic-token/automatic-token.module';
import { LocalizedDateModule } from '@pipes/localized-date/localized-date.module';
import { TransactionProfilePageRoutingModule } from './transaction-profile-routing.module';
import { TransactionProfilePage } from './transaction-profile.page';

// TransactionProfilePageRoutingModule es una clase y va antes: AutomaticTokenPageModule también registra la ruta ''
// y gana la primera. Un RouterModule.forChild() escrito aquí quedaría después.
@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    TranslateModule,
    LocalizedDateModule,
    StateMessageModule,
    TransactionProfilePageRoutingModule,
    TransactionPinAuthorizeModule,
    AutomaticTokenPageModule
  ],
  declarations: [TransactionProfilePage]
})
export class TransactionProfilePageModule {}
