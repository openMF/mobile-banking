/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { CollectCodiPage } from './collect-codi.page';

const routes: Routes = [
  {
    path: '',
    component: CollectCodiPage
  },
  {
    path: 'generate-qr',
    loadChildren: () => import('./components/collect-codi-qr/collect-codi-qr.module').then( m => m.CollectCodiQrPageModule)
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class CollectCodiPageRoutingModule {}
