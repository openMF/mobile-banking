/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { HelpPage } from './help.page';

const routes: Routes = [
  {
    path: '',
    component: HelpPage
  },
  {
    // Answers open inside Ayuda (accordion).
    path: 'answer',
    redirectTo: '',
    pathMatch: 'full'
  },
  {
    path: 'contact',
    loadChildren: () => import('./components/contact/contact.module').then( m => m.ContactPageModule)
  },
  {
    path: 'chat',
    loadChildren: () => import('./components/chat/chat.module').then( m => m.ChatPageModule)
  },
  {
    path: 'offices',
    loadChildren: () => import('./components/offices/offices.module').then( m => m.OfficesPageModule)
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class HelpPageRoutingModule {}
