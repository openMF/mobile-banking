/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { RevealModule } from '@components/reveal/reveal.module';
import { LocalizedDateModule } from '@pipes/localized-date/localized-date.module';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular/lazy';
import { TranslateModule } from '@ngx-translate/core';
import { HeaderModule } from '@components/header/header.module';
import { BottomBarModule } from '@components/bottom-bar/bottom-bar.module';
import { LoanDetailPage } from './loan-detail.page';

@NgModule({
  imports: [
    CommonModule,
    IonicModule,
    TranslateModule,
        LocalizedDateModule,
    RevealModule,
    HeaderModule,
    BottomBarModule
  ],
  declarations: [LoanDetailPage]
})
export class LoanDetailPageModule {}
