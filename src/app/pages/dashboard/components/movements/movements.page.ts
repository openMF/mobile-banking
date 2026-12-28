/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { ModalController, NavParams } from '@ionic/angular/lazy';
import { ClientsService } from '@services/clients/clients.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { fineractDateToDate } from '@globals/utils/fineract-date';

export type MovementFilter = 'all' | 'in' | 'out';

/** Dismiss role when the person taps Search in the bottom bar: the Dashboard opens its search sheet. */
export const MOVEMENTS_ROLE_SEARCH = 'search';

/** One transaction as shown in the list. */
export interface MovementItem {
  id: number;
  folio: number;
  label: string;
  isCredit: boolean;
  amount: number;
  runningBalance: number | null;
  date: Date | null;
}

/** Transactions of the same day, newest day first. */
export interface MovementGroup {
  key: string;
  date: Date | null;
  items: MovementItem[];
}

/** Account details shown above the list. */
export interface MovementsAccount {
  productName: string;
  accountNo: string;
  balance: number | null;
}

@Component({
    selector: 'app-nts',
    templateUrl: './movements.page.html',
    styleUrls: ['./movements.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})

export class MovementsPage implements OnInit {

  public isLoading = true;

  public hasError = false;

  public filter: MovementFilter = 'all';

  public account: MovementsAccount | null = null;

  public groups: MovementGroup[] = [];

  public totalCount = 0;

  /** Totals of all loaded movements (not affected by the filter), for the Entradas / Salidas tiles. */
  public moneyIn = 0;

  public moneyOut = 0;

  public countIn = 0;

  public countOut = 0;

  /** The list is scrolling: the bottom bar turns translucent (frosted glass). */
  public barScrolling = false;

  /** Position of the sliding highlight in the filter switch. */
  get filterIndex(): number {
    return this.filter === 'in' ? 1 : this.filter === 'out' ? 2 : 0;
  }

  private movements: MovementItem[] = [];

  constructor(public modalController: ModalController, private clientsService: ClientsService, private helpersService: HelpersService, private navParams: NavParams, private cdr: ChangeDetectorRef) {
    this.initialize();
  }

  ngOnInit() {
  }

  public dismissModal() {
    this.modalController.dismiss();
  }

  /** Bottom bar › Search: back to Home, which opens the search sheet (it has the accounts to search). */
  public openSearch() {
    this.modalController.dismiss(null, MOVEMENTS_ROLE_SEARCH);
  }

  public onFilterChange(value: MovementFilter) {
    this.filter = value || 'all';
    this.applyFilter();
  }

  public retry() {
    this.initialize();
  }

  public trackByGroup(_index: number, group: MovementGroup) {
    return group.key;
  }

  public trackByMovement(_index: number, item: MovementItem) {
    return item.id;
  }

  private initialize() {
    const { accountNumber } = this.navParams.data;

    this.isLoading = true;
    this.hasError = false;
    this.cdr.markForCheck();

    this.clientsService.getMovements(String(accountNumber)).toPromise()
      .then(response => {
        this.account = {
          productName: this.toTitleCase(response?.savingsProductName || ''),
          accountNo: response?.accountNo || '',
          balance: this.toNumber(response?.summary?.availableBalance ?? response?.summary?.accountBalance)
        };
        const transactions: any[] = Array.isArray(response?.transactions) ? response.transactions
          : Array.isArray(response) ? response : [];
        this.movements = transactions
          .filter(item => (item.transfer || item.paymentDetailData) && !item.reversed)
          .map(item => this.toMovement(item))
          // Newest first; transactions on the same day are ordered by id (newest first).
          .sort((a, b) => {
            const byDate = (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0);
            return byDate !== 0 ? byDate : b.id - a.id;
          });
        this.totalCount = this.movements.length;
        this.moneyIn = this.movements.filter(m => m.isCredit).reduce((sum, m) => sum + m.amount, 0);
        this.moneyOut = this.movements.filter(m => !m.isCredit).reduce((sum, m) => sum + m.amount, 0);
        this.countIn = this.movements.filter(m => m.isCredit).length;
        this.countOut = this.totalCount - this.countIn;
        this.applyFilter();
      })
      .catch(err => {
        console.log(err);
        this.movements = [];
        this.groups = [];
        this.totalCount = 0;
        this.hasError = true;
      })
      .finally(() => {
        this.isLoading = false;
        // The app runs zoneless (Angular 22 default), so a resolved Promise doesn't re-render by itself.
        this.cdr.markForCheck();
      });
  }

  private applyFilter() {
    const visible = this.movements.filter(item =>
      this.filter === 'all' || (this.filter === 'in' ? item.isCredit : !item.isCredit));

    const groups: MovementGroup[] = [];
    for (const item of visible) {
      const key = item.date ? item.date.toDateString() : 'no-date';
      let group = groups[groups.length - 1];
      if (!group || group.key !== key) {
        group = { key, date: item.date, items: [] };
        groups.push(group);
      }
      group.items.push(item);
    }
    this.groups = groups;
    this.cdr.markForCheck();
  }

  private toMovement(item: any): MovementItem {
    const isCredit = item.transactionType?.deposit === true || item.entryType === 'CREDIT' || item.transactionType?.id === 1;
    let fallback: string;
    if (item.transfer) {
      fallback = isCredit ? 'Transfer received' : 'Transfer made';
    } else if (item.paymentDetailData?.paymentType?.name === 'PAYMENT_ORDER') {
      fallback = 'PAYMENT_ORDER';
    } else {
      fallback = isCredit ? 'Deposit' : 'Withdrawal';
    }
    return {
      id: item.id,
      folio: item.transfer?.id || item.id,
      label: (item.note || '').trim() || fallback,
      isCredit,
      amount: this.toNumber(item.amount) ?? 0,
      runningBalance: this.toNumber(item.runningBalance),
      date: fineractDateToDate(item.submittedOnDate || item.date)
    };
  }

  private toNumber(value: any): number | null {
    const n = Number(value);
    return value === null || value === undefined || isNaN(n) ? null : n;
  }

  /** "MONEDERO" → "Monedero". */
  private toTitleCase(value: string): string {
    return value.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
  }
}
