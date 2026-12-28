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

import { CollectCodiPageRoutingModule } from './collect-codi-routing.module';

import { CollectCodiPage } from './collect-codi.page';
import { TranslateModule } from '@ngx-translate/core';
import { RoundingButtonModule } from '@components/rounding-button/rounding-button.module';
import { InputErrorModule } from '@components/input-error/input-error.module';
import { HeaderModule } from '@components/header/header.module';
import { FooterModule } from '@components/footer/footer.module';
import { WrapperModule } from '@components/wrapper/wrapper.module';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    CollectCodiPageRoutingModule,
    TranslateModule,
    RoundingButtonModule,
    ReactiveFormsModule,
    InputErrorModule,
    HeaderModule,
    FooterModule,
    WrapperModule
  ],
  declarations: [CollectCodiPage]
})
export class CollectCodiPageModule {}
