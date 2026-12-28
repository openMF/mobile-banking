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

import { CodiPageRoutingModule } from './codi-routing.module';

import { CodiPage } from './codi.page';

import { TranslateModule } from '@ngx-translate/core';

@NgModule({
  imports: [
    TranslateModule ,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    IonicModule,
    CodiPageRoutingModule,
  ],
  declarations: [CodiPage]
})
export class CodiPageModule {}
