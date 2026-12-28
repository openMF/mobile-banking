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
import { TranslateModule } from '@ngx-translate/core';
import { PinPadModule } from '@components/pin-pad/pin-pad.module';
import { AutomaticTokenPageModule } from '@pages/automatic-token/automatic-token.module';
import { TransactionPinPageRoutingModule } from './transaction-pin-routing.module';
import { TransactionPinPage } from './transaction-pin.page';

// TransactionPinPageRoutingModule va antes: AutomaticTokenPageModule también registra la ruta '' y gana la primera.
@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, TranslateModule, PinPadModule, TransactionPinPageRoutingModule, AutomaticTokenPageModule],
  declarations: [TransactionPinPage]
})
export class TransactionPinPageModule {}
