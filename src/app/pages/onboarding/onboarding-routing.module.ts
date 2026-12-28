/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { OnboardingPage } from './onboarding.page';

const routes: Routes = [
  {
    path: '',
    component: OnboardingPage
  },
  {
    path: 'confirmation-code',
    loadChildren: () => import('./confirmation-code/confirmation-code.module').then(m => m.ConfirmationCodePageModule)
  },
  {
    path: 'continue',
    loadChildren: () => import('./continue/continue.module').then(m => m.ContinuePageModule)
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class OnboardingPageRoutingModule {}
