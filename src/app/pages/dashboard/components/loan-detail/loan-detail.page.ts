/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { ModalController, NavParams } from '@ionic/angular/lazy';
import { ClientsService } from '@services/clients/clients.service';
import {
  LoanInstallment, LoanSummary, LoanTransaction,
  nextInstallment, toInstallments, toLoanSummary, toLoanTransactions
} from '@globals/utils/loan';

export type LoanTab = 'schedule' | 'movements';

/** Dismiss role when the person taps Search in the bottom bar: the Dashboard opens its search sheet. */
export const LOAN_DETAIL_ROLE_SEARCH = 'search';

/** Installments of the same year, for the calendar headings. */
export interface InstallmentYear {
  year: number | null;
  items: LoanInstallment[];
}

@Component({
    selector: 'app-loan-detail',
    templateUrl: './loan-detail.page.html',
    styleUrls: ['./loan-detail.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LoanDetailPage {

  public tab: LoanTab = 'schedule';

  public isLoading = true;

  public hasError = false;

  public summary: LoanSummary | null = null;

  public next: LoanInstallment | null = null;

  public years: InstallmentYear[] = [];

  public transactions: LoanTransaction[] = [];

  /** Paid installments are hidden by default so the calendar starts with what is still due. */
  public showPaid = false;

  public paidCount = 0;

  /** The sheet is scrolling: the bottom bar turns translucent (frosted glass). */
  public barScrolling = false;

  private installments: LoanInstallment[] = [];

  private loanId: number;

  constructor(
    private modalController: ModalController,
    private navParams: NavParams,
    private clientsService: ClientsService,
    private cdr: ChangeDetectorRef
  ) {
    const { loanId, tab } = this.navParams.data;
    this.loanId = loanId;
    this.tab = tab === 'movements' ? 'movements' : 'schedule';
    this.load();
  }

  /** Circumference of the progress ring (r = 32). */
  public readonly ringLength = 2 * Math.PI * 32;

  /** Position of the sliding highlight in the tab switch. */
  get tabIndex(): number {
    return this.tab === 'movements' ? 1 : 0;
  }

  /** Stroke offset for the progress ring (full ring = 0). */
  get ringOffset(): number {
    const p = Math.min(100, Math.max(0, this.summary?.progress || 0)) / 100;
    return this.ringLength * (1 - p);
  }

  public dismissModal() {
    this.modalController.dismiss();
  }

  /** Bottom bar › Search: back to Home, which opens the search sheet (it has the accounts to search). */
  public openSearch() {
    this.modalController.dismiss(null, LOAN_DETAIL_ROLE_SEARCH);
  }

  public onTabChange(value: LoanTab) {
    this.tab = value === 'movements' ? 'movements' : 'schedule';
    this.cdr.markForCheck();
  }

  public togglePaid() {
    this.showPaid = !this.showPaid;
    this.applyScheduleView();
  }

  public retry() {
    this.load();
  }

  public trackByYear(_index: number, group: InstallmentYear) {
    return group.year;
  }

  public trackByInstallment(_index: number, item: LoanInstallment) {
    return item.number;
  }

  public trackByTransaction(_index: number, item: LoanTransaction) {
    return item.id;
  }

  private load() {
    this.isLoading = true;
    this.hasError = false;
    this.cdr.markForCheck();

    this.clientsService.getLoanDetail(this.loanId).toPromise()
      .then(loan => {
        const installments = toInstallments(loan);
        this.summary = toLoanSummary(loan, installments);
        this.next = nextInstallment(installments);
        this.transactions = toLoanTransactions(loan);
        this.installments = installments;
        this.paidCount = installments.filter(i => i.status === 'paid').length;
        // Nothing left to pay: show the full history instead of an empty calendar.
        this.showPaid = this.paidCount === installments.length;
        this.applyScheduleView();
      })
      .catch(err => {
        console.log('loan detail error', err);
        this.hasError = true;
      })
      .finally(() => {
        this.isLoading = false;
        // Zoneless app: re-render once the request settles.
        this.cdr.markForCheck();
      });
  }

  private applyScheduleView() {
    const visible = this.showPaid ? this.installments : this.installments.filter(i => i.status !== 'paid');
    this.years = this.groupByYear(visible);
    this.cdr.markForCheck();
  }

  private groupByYear(installments: LoanInstallment[]): InstallmentYear[] {
    const groups: InstallmentYear[] = [];
    for (const item of installments) {
      const year = item.dueDate ? item.dueDate.getFullYear() : null;
      let group = groups[groups.length - 1];
      if (!group || group.year !== year) {
        group = { year, items: [] };
        groups.push(group);
      }
      group.items.push(item);
    }
    return groups;
  }
}
