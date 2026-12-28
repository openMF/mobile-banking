/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { PasswordPolicyComponent } from './password-policy.component';

@NgModule({
  imports: [CommonModule, TranslateModule],
  declarations: [PasswordPolicyComponent],
  exports: [PasswordPolicyComponent],
})
export class PasswordPolicyModule {}
