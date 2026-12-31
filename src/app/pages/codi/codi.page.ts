/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { BarcodeScanner } from '@capacitor-community/barcode-scanner';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { HelpersService } from '@services/helpers/helpers.service';
import QRCode from 'qrcode';
import { BRAND } from '@core/brand/brand';

@Component({
    selector: 'app-codi',
    templateUrl: './codi.page.html',
    styleUrls: ['./codi.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CodiPage implements OnInit {

  codiForm: UntypedFormGroup;

  qrData = BRAND.name;

  qrDataUrl = '';

  scannedCode = null;

  /** The scanner plugin does not support Swift Package Manager, so the iOS app does not include it. */
  readonly canScan = Capacitor.getPlatform() !== 'ios';

  hasWriteAccess = false;

  constructor(public formBuilder: UntypedFormBuilder,
              private helpersService: HelpersService) {

    this.checkPermissions();

    this.codiForm = formBuilder.group({
      payment: ["", Validators.compose([
        Validators.required,
        Validators.minLength(9),
        Validators.pattern('[0-9]')
      ])],
      concept: ["", Validators.compose([
        Validators.required,
        Validators.minLength(3),
        Validators.pattern('^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])[a-zA-Z0-9]+$')
      ])],
      reference: ["", Validators.compose([
        Validators.required,
        Validators.minLength(3),
        Validators.pattern('^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])[a-zA-Z0-9]+$')
      ])]
    });

    this.generateQrCode();
  }

  ngOnInit() {
  }

  async generateQrCode() {
    try {
      this.qrDataUrl = await QRCode.toDataURL(this.qrData, {
        width: 300,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#00000000'
        }
      });
    } catch (err) {
      console.error('QR code generation error:', err);
    }
  }

  createQr() {
    this.qrData = this.codiForm.controls.payment.value +
    this.codiForm.controls.concept.value +
    this.codiForm.controls.reference.value;
    this.generateQrCode();
  }

  async scanCode() {
    try {
      const result = await BarcodeScanner.startScan();
      console.log(result);
      this.scannedCode = result;
    } catch {
      this.helpersService.showErrorMessage();
    }
  }

  downloadQr() {
    const link = document.createElement('a');
    link.download = 'qr-image.png';
    link.href = this.qrDataUrl;
    link.click();
    console.log('QR code downloaded');
  }

  checkPermissions() {
    // WRITE_EXTERNAL_STORAGE permission is a native-only concern;
    // on Capacitor/web it is granted by default.
    this.hasWriteAccess = true;
  }

}
