/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular/lazy';
import { RoundingButtonComponent } from './rounding-button.component';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

@NgModule({
  declarations: [RoundingButtonComponent],
  imports: [
    IonicModule,
    CommonModule,
    RouterModule,
    TranslateModule
  ],
  exports: [RoundingButtonComponent]
})
export class RoundingButtonModule { }
