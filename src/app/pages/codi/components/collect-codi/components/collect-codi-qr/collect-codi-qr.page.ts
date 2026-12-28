/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import QRCode from 'qrcode';

@Component({
    selector: 'app-collect-codi-qr',
    templateUrl: './collect-codi-qr.page.html',
    styleUrls: ['./collect-codi-qr.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CollectCodiQrPage implements OnInit {

  public amount: number;

  public concept: string;

  public reference: string;

  public qrDataUrl = '';

  // Made-up sample: the real content comes from the server, when there is an endpoint for QR payments.
  public qrData = '{"ic": {"IDC": "0000000000", "SER": 1, "ENC": "EXAMPLE"}, "CRY": "EXAMPLE", "TYP": 19, "v": {"DEV": "5500000000/0"}}';

  constructor(protected activatedRoute: ActivatedRoute) { }

  ngOnInit() {
    const { amount, concept, reference } = this.activatedRoute.snapshot.queryParams;
    this.amount = amount;
    this.concept = concept;
    this.reference = reference;
    this.generateQrCode();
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

}
