/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular/lazy';
import { TranslateModule } from '@ngx-translate/core';

import { DocumentCameraComponent } from './document-camera/document-camera.component';
import { KycConsentComponent } from './kyc-consent/kyc-consent.component';
import { IdDocumentCaptureComponent } from './id-document-capture/id-document-capture.component';
import { LivenessCardComponent } from './liveness-card/liveness-card.component';
import { LivenessModalComponent } from './liveness-modal/liveness-modal.component';

/** Remote identification (KYC) of registration step 2: consent, official ID, liveness + face match. */
@NgModule({
  declarations: [KycConsentComponent, IdDocumentCaptureComponent, LivenessCardComponent, LivenessModalComponent, DocumentCameraComponent],
  imports: [CommonModule, FormsModule, IonicModule, TranslateModule],
  exports: [KycConsentComponent, IdDocumentCaptureComponent, LivenessCardComponent],
})
export class KycModule {}
