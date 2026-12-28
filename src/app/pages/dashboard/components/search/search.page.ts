/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, ViewChild, inject, type OnInit } from '@angular/core';
import { IonContent, IonSearchbar, ModalController } from '@ionic/angular/lazy';
import { firstValueFrom } from 'rxjs';
import { ACCOUNT_TYPE_LOAN, type CardAccount } from '@globals/classes/card-account';
import { ClientsService } from '@services/clients/clients.service';
import {
  accountItems, loanMovementItems, savingsMovementItems, searchItems,
  type LoanDetailResponse, type SavingsTransactionsResponse, type SearchItem, type SearchKind
} from './search-index';

/** What the Dashboard receives when the person taps a result (modal role 'select'). */
export interface SearchSelection {
  kind: SearchKind;
  accountIndex: number;
}

/**
 * Search sheet opened from the bottom bar: accounts and movements of the signed-in client.
 * Searches only data the Dashboard already shows (GET accounts, GET savings transactions, GET loan detail).
 * Bill payments are not searchable: there is no bill-payment API in the self-service plugin (known-issues.md).
 */
@Component({
  selector: 'app-dashboard-search',
  templateUrl: './search.page.html',
  styleUrls: ['./search.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class SearchPage implements OnInit {
  /** The Dashboard's accounts, in the order of its cards. */
  @Input() accounts: CardAccount[] = [];

  /** Loan detail loader (the Dashboard passes its cached one, so a loan is not requested twice). */
  @Input() loadLoanDetail: (loanId: number) => Promise<LoanDetailResponse>;

  @ViewChild(IonSearchbar) searchbar: IonSearchbar;

  @ViewChild(IonContent) content: IonContent;

  /** The results are scrolling: the bottom bar turns translucent (frosted glass). */
  public barScrolling = false;

  public query = '';

  public accountList: SearchItem[] = [];

  public accountResults: SearchItem[] = [];

  public movementResults: SearchItem[] = [];

  public loadingMovements = false;

  /** Accounts whose movements could not be loaded (their movements are missing from the results). */
  public failedAccounts = 0;

  private movementIndex: SearchItem[] = [];

  private readonly modalController = inject(ModalController);

  private readonly clientsService = inject(ClientsService);

  private readonly cdr = inject(ChangeDetectorRef);

  ngOnInit() {
    this.accountList = accountItems(this.accounts);
    this.loadMovements();
  }

  ionViewDidEnter() {
    this.searchbar?.setFocus();
  }

  public get hasQuery(): boolean {
    return this.query.trim().length > 0;
  }

  public get noResults(): boolean {
    return this.hasQuery && !this.loadingMovements && this.accountResults.length === 0 && this.movementResults.length === 0;
  }

  public onQuery(event: Event) {
    this.query = String((event as CustomEvent<{ value?: string | null }>)?.detail?.value ?? '');
    this.refresh();
  }

  public select(item: SearchItem) {
    const selection: SearchSelection = { kind: item.kind, accountIndex: item.accountIndex };
    this.modalController.dismiss(selection, 'select');
  }

  public close() {
    this.modalController.dismiss(null, 'cancel');
  }

  /** Bottom bar › Search while already here: back to the top of the results and into the field. */
  public focusSearch() {
    this.content?.scrollToTop(300);
    this.searchbar?.setFocus();
  }

  public trackByKey(_index: number, item: SearchItem) {
    return item.key;
  }

  private refresh() {
    this.accountResults = searchItems(this.accountList, this.query);
    this.movementResults = searchItems(this.movementIndex, this.query);
    this.cdr.markForCheck();
  }

  /** Movements of every account, in parallel; a failed account does not hide the others. */
  private loadMovements() {
    const accounts = this.accounts || [];
    if (accounts.length === 0) {
      return;
    }
    this.loadingMovements = true;
    const requests = accounts.map((account, index) => account.accountType === ACCOUNT_TYPE_LOAN
      ? (this.loadLoanDetail ? this.loadLoanDetail(account.id) : Promise.reject(new Error('no loan loader')))
        .then(loan => loanMovementItems(account, index, loan))
      : firstValueFrom(this.clientsService.getMovements(String(account.id)))
        .then((response: SavingsTransactionsResponse) => savingsMovementItems(account, index, response)));

    Promise.allSettled(requests).then(results => {
      // Error details are intentionally not logged to prevent information leakage.
      this.failedAccounts = results.filter(r => r.status === 'rejected').length;
      this.movementIndex = results
        .filter((r): r is PromiseFulfilledResult<SearchItem[]> => r.status === 'fulfilled')
        .flatMap(r => r.value);
      this.loadingMovements = false;
      this.refresh();
    });
  }
}
