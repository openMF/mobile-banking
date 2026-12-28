/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, Input, ChangeDetectionStrategy } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { environment } from '@env';

@Component({
    selector: 'app-money-format',
    templateUrl: './money-format.component.html',
    styleUrls: ['./money-format.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MoneyFormatComponent implements OnInit {

  @Input() amount: string;

  public decimals: string;

  constructor(protected currencyPipe: CurrencyPipe) { }

  ngOnInit() {
    //TODO cambiar para que el transform solo tenga como parametro el amount - hay que poner el locale solo en un modulo 
    const amount = this.currencyPipe.transform(this.amount, undefined, 'symbol', undefined, "en-US"  );
    const len = amount ? amount.length : 0;
    this.decimals = amount ? amount.substring(len - 2, len) : '00';
    this.amount = amount ? amount.substring(0, len - 2) : '0';
  }

}
