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

import { OfficesPageRoutingModule } from './offices-routing.module';

import { OfficesPage } from './offices.page';
import { TranslateModule } from '@ngx-translate/core';
import { HeaderModule } from '@components/header/header.module';
import { BottomBarModule } from '@components/bottom-bar/bottom-bar.module';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    OfficesPageRoutingModule,
    TranslateModule,
    HeaderModule,
    BottomBarModule
  ],
  declarations: [OfficesPage]
})
export class OfficesPageModule {}
