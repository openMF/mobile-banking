/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { TransfersPage } from './transfers.page';
import { AuthGuard } from '@core/guards/auth/auth.guard';

const routes: Routes = [
  {
    path: '',
    component: TransfersPage
  },
  {
    path: 'manage-account',
    canActivate: [AuthGuard],
    loadChildren: () => import('./components/manage-account/manage-account.module').then( m => m.ManageAccountPageModule)
  }, 
  {
    path: 'transfer-success',
    loadChildren: () => import('./components/transfer-success/transfer-success.module').then( m => m.TransferSuccessPageModule)
  },

];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class TranfersPageRoutingModule {}
