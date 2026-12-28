/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { RegistrationPage } from './registration.page';
import { RegistrationGuard } from '@core/guards/registration/registration.guard';

const routes: Routes = [
  {
    path: '',
    component: RegistrationPage
  },
  // «Empresas» (persona moral): its own 2 steps; client-user with legalFormId 2.
  {
    path: 'company/step1',
    loadChildren: () => import('./components/company-step1/company-step1.module').then(m => m.CompanyStep1PageModule)
  },
  {
    path: 'company/step2',
    loadChildren: () => import('./components/company-step2/company-step2.module').then(m => m.CompanyStep2PageModule)
  },
  {
    path: ':type/tab1',
    canActivate: [RegistrationGuard],
    loadChildren: () => import('./components/tab1/tab1.module').then( m => m.Tab1PageModule)
  },
  {
    path: ':type/tab2',
    canActivate: [RegistrationGuard],
    loadChildren: () => import('./components/tab2/tab2.module').then( m => m.Tab2PageModule)
  },
  {
    path: ':type/tab3',
    canActivate: [RegistrationGuard],
    loadChildren: () => import('./components/tab3/tab3.module').then( m => m.Tab3PageModule)
  },
  {
    path: ':type/tab4',
    canActivate: [RegistrationGuard],
    loadChildren: () => import('./components/tab4/tab4.module').then( m => m.Tab4PageModule)
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class RegistrationPageRoutingModule {}
