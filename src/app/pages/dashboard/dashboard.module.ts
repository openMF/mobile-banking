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
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular/lazy';

import { DashboardPageRoutingModule } from './dashboard-routing.module';

import { DashboardPage } from './dashboard.page';
import { MovementsPageModule } from './components/movements/movements.module';
import { LoanDetailPageModule } from './components/loan-detail/loan-detail.module';
import { CardAccountModule } from '@components/card-account/card-account.module';
import { TranslateModule } from '@ngx-translate/core';
import { HeaderModule } from '@components/header/header.module';
import { BottomBarModule } from '@components/bottom-bar/bottom-bar.module';
import { SearchPageModule } from './components/search/search.module';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    DashboardPageRoutingModule,
    MovementsPageModule,
    LoanDetailPageModule,
    CardAccountModule,
    TranslateModule,
        LocalizedDateModule,
    RevealModule,
    HeaderModule,
    BottomBarModule,
    SearchPageModule
  ],
  declarations: [DashboardPage]
})
export class DashboardPageModule { }
