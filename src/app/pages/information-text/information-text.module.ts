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

import { InformationTextPageRoutingModule } from './information-text-routing.module';

import { InformationTextPage } from './information-text.page';
import { TranslateModule } from '@ngx-translate/core';
import { LegalTextModule } from '@components/legal-text/legal-text.module';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    InformationTextPageRoutingModule,
    TranslateModule,
    LegalTextModule
  ],
  declarations: [InformationTextPage]
})
export class InformationTextPageModule {}
