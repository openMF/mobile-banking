/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HeaderModule } from '@components/header/header.module';
import { FooterModule } from '@components/footer/footer.module';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular/lazy';
import { OnboardingPageRoutingModule } from './onboarding-routing.module';
import { OnboardingPage } from './onboarding.page';
import { TranslateModule } from '@ngx-translate/core';

@NgModule({
  imports: [
    HeaderModule,
    FooterModule,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    IonicModule,
    OnboardingPageRoutingModule,
    TranslateModule
  ],
  declarations: [OnboardingPage]
})
export class OnboardingPageModule {}
