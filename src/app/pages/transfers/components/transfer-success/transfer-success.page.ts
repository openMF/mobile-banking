/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { loadScript, DOM_TO_IMAGE_SRC } from '@globals/utils/script-loader';
import { Component, OnInit, ViewChild, ElementRef, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { NavParams, ModalController } from '@ionic/angular/lazy';
import { environment } from '@env';
import { Share } from '@capacitor/share';
import { TranslateService } from '@ngx-translate/core';
import { formatDate } from '@angular/common';
import { Browser } from '@capacitor/browser';
import { CodesService } from '@services/catalogs/codes.service';
import { parseFineractTransferDate } from '../../transfer-helpers';
import { BRAND } from '@core/brand/brand';

declare let domtoimage: any;

@Component({
    selector: 'app-transfer-success',
    templateUrl: './transfer-success.page.html',
    styleUrls: ['./transfer-success.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TransferSuccessPage implements OnInit {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  public accountNumber: string;

  public clientName: string;

  public concept: string;

  public folio: number;

  public reference: string;

  public transferAmount: string;

  public fecha: string;

  public rfc: string;

  public accountNoSelected: string;

  public beneficiary: string;

  public transactionId: string;

  public ownerFullName: string;

  public destinationBank: string;

  public dateFormat: string;

  public cepUrl: string;

  public interbankNo: string;
  /** Amount as a number for the currency pipe. */
  public amountNumber = 0;
  public sharing = false;
  /** Fecha de transacción parseada para mostrar en el idioma de la app. */
  public transactionDateValue: Date | null = null;

  @ViewChild('pageShare', { static: true }) pageShare: ElementRef;

  constructor(
    protected navParams: NavParams,
    public modalController: ModalController,
    protected translate: TranslateService,
    private codesService: CodesService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {

    const { accountNumber, clientName, concept, folio, reference, transferAmount, rfc, accountNoSelected, beneficiary, ownerFullName, destinationBank, transactionId, interbankNo, transactionDate } = this.navParams.data;

    this.accountNumber = accountNumber;
    this.clientName = clientName;
    this.concept = concept;
    this.folio = folio;
    this.reference = reference;
    this.transferAmount = String(transferAmount ?? '').replace(/,/g, '');
    this.amountNumber = parseFloat(this.transferAmount) || 0;
    this.rfc = rfc;
    this.accountNoSelected = accountNoSelected;
    this.beneficiary = beneficiary;
    this.ownerFullName = ownerFullName;
    this.destinationBank = destinationBank;
    this.transactionId = transactionId;
    this.interbankNo = interbankNo;

    this.dateFormat = transactionDate;
    this.transactionDateValue = parseFineractTransferDate(transactionDate);

    if (this.transactionId) {

      this.codesService.getCep([
        {
          CuentaBeneficiaria: this.accountNumber,
          CuentaOrdenante: this.interbankNo,
          ClaveDeRastreo: this.transactionId,
          FechaOperacion: parseInt(formatDate(new Date(), 'yMMdd', environment.LOCALE)),
          Monto: parseFloat(this.transferAmount)
        }
      ]).toPromise().then((resp: any[]) => {
        if (resp && resp.length) {
          this.cepUrl = resp[0].URL;
        }
      }).catch(() => {
        // Without the CEP link the generic Banxico page is used.
      });

    }

  }

  /** "•••• 2847" */
  hideAccountNumber(accountNumber: string): string {
    const digits = String(accountNumber || '');
    return digits.length > 4 ? `•••• ${digits.slice(-4)}` : digits;
  }

  close() {
    this.modalController.dismiss();
  }

  public async openBanxicoLink() {
    const URL = this.cepUrl ? this.cepUrl : 'https://www.banxico.org.mx/cep';
    await Browser.open({ url: URL });
  }

  async onShare() {
    if (this.sharing) {
      return;
    }
    this.sharing = true;
    this.cdr.markForCheck();
    try {
      const element = this.pageShare.nativeElement;
      const scale = 900 / element.offsetWidth;
      // dom-to-image is loaded only when sharing, not at app start.
      await loadScript(DOM_TO_IMAGE_SRC);
      const dataUrl = await domtoimage.toPng(element, {
        height: element.offsetHeight * scale,
        width: element.offsetWidth * scale,
        style: {
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          width: `${element.offsetWidth}px`,
          height: `${element.offsetHeight}px`
        }
      });
      await Share.share({ title: '', text: '', url: dataUrl });
    } catch (e) {
      // Share cancelled or image not generated: nothing to report to the user.
    } finally {
      this.sharing = false;
      this.cdr.markForCheck();
    }
  }
}
