/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AuthGuard } from '@core/guards/auth/auth.guard';
import { AuthPinGuard } from '@core/guards/auth-pin/auth-pin.guard';
import { RegistrationGuard } from '@core/guards/registration/registration.guard';
import { OnboardingGuard } from '@core/guards/onboarding/onboarding.guard';

const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  {
    path: 'second-login',
    canActivate: [AuthGuard],
    loadChildren: () => import('@pages/second-login/second-login.module').then(m => m.SecondLoginPageModule)
  },
  {
    path: 'dashboard',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('@pages/dashboard/dashboard.module').then(m => m.DashboardPageModule)
  },
  {
    path: 'registration',
    loadChildren: () => import('@pages/registration/registration.module').then(m => m.RegistrationPageModule)
  },
  {
    path: 'forgot-password',
    loadChildren: () => import('@pages/forgot-password/forgot-password.module').then(m => m.ForgotPasswordPageModule)
  },
  {
    path: 'codi',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('@pages/codi/codi.module').then(m => m.CodiPageModule)
  },
  {
    path: 'pay-codi/:payload',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('@pages/codi/components/pay-codi/pay-codi.module').then(m => m.PayCodiPageModule)
  },
  {
    path: 'collect-codi',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('@pages/codi/components/collect-codi/collect-codi.module').then(m => m.CollectCodiPageModule)
  },
  {
    path: 'soft-token',
    // canActivate: [AuthGuard],
    loadChildren: () => import('@pages/soft-token/soft-token.module').then(m => m.SoftTokenPageModule)
  },
  {
    path: 'transfers',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('@pages/transfers/transfers.module').then(m => m.TransfersPageModule)
  },
  {
    path: 'notifications',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('./pages/notifications/notifications.module').then(m => m.NotificationsPageModule)
  },
  {
    path: 'postponed',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('./pages/postponed/postponed.module').then(m => m.PostponedPageModule)
  },
  {
    path: 'login',
    canActivate: [AuthPinGuard],
    loadChildren: () => import('./pages/login/login.module').then(m => m.LoginPageModule)
  },
  {
    path: 'help',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('./pages/help/help.module').then(m => m.HelpPageModule)
  },
  {
    // Sucursales from the side menu (same page as /help/offices, with the menu button).
    path: 'branches',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('./pages/help/components/offices/offices.module').then(m => m.OfficesPageModule)
  },
  {
    path: 'about-us',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('./pages/about-us/about-us.module').then(m => m.AboutUsPageModule)
  },
  {
    path: 'settings',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('./pages/settings/settings.module').then(m => m.SettingsPageModule)
  },
  {
    path: 'not-found',
    canActivate: [AuthGuard, OnboardingGuard],
    loadChildren: () => import('./pages/not-found/not-found.module').then(m => m.NotFoundPageModule)
  },
  {
    path: 'automatic-token',
    loadChildren: () => import('./pages/automatic-token/automatic-token.module').then( m => m.AutomaticTokenPageModule)
  },
  {
    path: 'information-text',
    loadChildren: () => import('./pages/information-text/information-text.module').then( m => m.InformationTextPageModule)
  },
  // La pantalla antigua de límites es ahora el perfil transaccional (Ajustes).
  {
    path: 'transaction-limit',
    redirectTo: 'settings/transaction-profile',
    pathMatch: 'full'
  },
  {
    path: 'two-factor',
    canActivate: [AuthGuard],
    loadChildren: () => import('./pages/two-factor/two-factor.module').then( m => m.TwoFactorPageModule)
  },
  {
    path: 'change-password',
    canActivate: [AuthGuard],
    loadChildren: () => import('./pages/change-password/change-password.module').then( m => m.ChangePasswordPageModule)
  },
  {
    path: 'onboarding',
    canActivate: [AuthGuard],
    loadChildren: () => import('./pages/onboarding/onboarding.module').then( m => m.OnboardingPageModule)
  },
  { path: "**", redirectTo: "not-found" },
];

@NgModule({
  imports: [
    TranslateModule,
    RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })
  ],
  exports: [RouterModule]
})
export class AppRoutingModule { }
