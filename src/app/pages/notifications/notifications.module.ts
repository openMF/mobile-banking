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
import { TranslateModule } from '@ngx-translate/core';

import { NotificationsPageRoutingModule } from './notifications-routing.module';
import { NotificationsPage } from './notifications.page';
import { BottomBarModule } from '@components/bottom-bar/bottom-bar.module';
import { StateMessageModule } from '@components/state-message/state-message.module';
import { LocalizedDateModule } from '@pipes/localized-date/localized-date.module';

@NgModule({
  imports: [
    CommonModule,
    IonicModule,
    NotificationsPageRoutingModule,
    TranslateModule,
    BottomBarModule,
    StateMessageModule,
    LocalizedDateModule
  ],
  declarations: [NotificationsPage]
})
export class NotificationsPageModule {}
