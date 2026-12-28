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

import { MovementsPageRoutingModule } from './movements-routing.module';

import { MovementsPage } from './movements.page';
import { TranslateModule } from '@ngx-translate/core';
import { HeaderModule } from '@components/header/header.module';
import { FooterModule } from '@components/footer/footer.module';
import { MoneyPipeModule } from '@pipes/money/money.module';
import { BottomBarModule } from '@components/bottom-bar/bottom-bar.module';

@NgModule({
    imports: [
        CommonModule,
        FormsModule,
        IonicModule,
        MovementsPageRoutingModule,
        TranslateModule,
        LocalizedDateModule,
        RevealModule,
        HeaderModule,
        FooterModule,
        MoneyPipeModule,
        BottomBarModule
    ],
    declarations: [MovementsPage]
})
export class MovementsPageModule {}
