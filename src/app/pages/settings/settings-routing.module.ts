/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { SettingsPage } from './settings.page';

const routes: Routes = [
  {
    path: '',
    component: SettingsPage
  },
  {
    path: 'change-password',
    loadChildren: () => import('./components/change-password/change-password.module').then( m => m.ChangePasswordPageModule)
  },
  {
    path: 'transaction-pin',
    loadChildren: () => import('./components/transaction-pin/transaction-pin.module').then( m => m.TransactionPinPageModule)
  },
  {
    path: 'change-phone',
    loadChildren: () => import('./components/change-phone/change-phone.module').then( m => m.ChangePhonePageModule)
  },
  {
    path: 'change-email',
    loadChildren: () => import('./components/change-email/change-email.module').then( m => m.ChangeEmailPageModule)
  },
  {
    path: 'transaction-profile',
    loadChildren: () => import('./components/transaction-profile/transaction-profile.module').then( m => m.TransactionProfilePageModule)
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SettingsPageRoutingModule {}
