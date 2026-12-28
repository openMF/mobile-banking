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

import { AutomaticTokenPageRoutingModule } from './automatic-token-routing.module';

import { AutomaticTokenPage } from './automatic-token.page';
import { LegacySoftTokenPage } from './legacy-soft-token.page';
import { HeaderModule } from '@components/header/header.module';
import { FooterModule } from '@components/footer/footer.module';
import { TranslateModule } from '@ngx-translate/core';

@NgModule({
    imports: [
        CommonModule,
        FormsModule,
        IonicModule,
        AutomaticTokenPageRoutingModule,
        HeaderModule,
        FooterModule,
        TranslateModule
    ],
    declarations: [AutomaticTokenPage, LegacySoftTokenPage]
})
export class AutomaticTokenPageModule {}
