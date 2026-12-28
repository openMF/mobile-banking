/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { ModalController, MenuController, IonContent } from '@ionic/angular/lazy';
import { MovementsPage, MOVEMENTS_ROLE_SEARCH } from './components/movements/movements.page';
import { SearchPage, SearchSelection } from './components/search/search.page';
import { CardAccountComponent } from '@components/card-account/card-account.component';
import { BOTTOM_BAR_OPEN_SEARCH_STATE } from '@components/bottom-bar/bottom-bar.component';
import { LoanDetailPage, LoanTab, LOAN_DETAIL_ROLE_SEARCH } from './components/loan-detail/loan-detail.page';
import { BarcodeScanner, SupportedFormat } from '@capacitor-community/barcode-scanner';
import { Router } from '@angular/router';
import { ClientsService } from '@services/clients/clients.service';
import { PersonalInfo } from '@globals/interfaces/personal-info';
import { CardAccount, ACCOUNT_TYPE_LOAN, ACCOUNT_TYPE_SAVINGS } from '@globals/classes/card-account';
import { LoginInfo } from '@globals/interfaces/login-info';
import { HelpersService } from '@services/helpers/helpers.service';
import { AuthenticationService } from '@services/user/authentication.service';
import { CodesService } from '@services/catalogs/codes.service';
import { Storage } from '@ionic/storage-angular';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { fineractDateToDate } from '@globals/utils/fineract-date';
import { LoanInstallment, nextInstallment, toInstallments, toLoanTransactions, loanUrgency } from '@globals/utils/loan';
import { BRAND } from '@core/brand/brand';

/** A transaction as shown in the "Recent movements" preview. */
export interface RecentMovement {
  id: number;
  label: string;
  isCredit: boolean;
  /** false for loan movements: shown without +/− (a repayment is not money in or out of the client's wallet). */
  signed?: boolean;
  icon?: string;
  amount: number;
  date: Date | null;
}

const RECENT_MOVEMENTS_LIMIT = 4;
/** Longest wait for loan schedules before showing the accounts anyway (in the normal order). */
const LOAN_SCHEDULE_TIMEOUT_MS = 6000;

@Component({
    selector: 'app-dashboard',
    templateUrl: './dashboard.page.html',
    styleUrls: ['./dashboard.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class DashboardPage implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  @ViewChild(IonContent) private content: IonContent;

  @ViewChild('cardAccount') private cardAccount: CardAccountComponent;

  /** The page is scrolling: the bottom bar turns translucent (frosted glass). */
  public barScrolling = false;

  /** Search was tapped in the bottom bar of another page: open the search sheet once the accounts load. */
  private searchWhenLoaded = false;

  public tabIdex = 0;

  public color = 'success';

  public accounts: any = [
  ];

  private accountSelected: CardAccount;

  private personalInfo: PersonalInfo;

  private globalConfig: any;

  public isLoading = false;

  /** The accounts could not be loaded (network / server): show a retry message, not "no accounts". */
  public loadError = false;

  /** Increases on every load and on sign-out; responses from an older load are ignored. */
  private loadId = 0;

  private authSub: Subscription;

  public loginInfo: LoginInfo;

  /** First name(s) for the greeting, e.g. "Maria Elena". */
  public greetingName = '';

  /** Last login as a real Date, or null when the server doesn't send it. */
  public lastLoginDate: Date | null = null;

  public recentMovements: RecentMovement[] = [];

  /** Loans only: the next installment to pay (or the overdue one). */
  public nextPayment: LoanInstallment | null = null;

  public recentLoading = false;

  public recentError = false;

  private recentRequestId = 0;

  /** Loan details (schedule + transactions) fetched for ordering, reused by the "Próximo pago" panel. */
  private loanDetailCache = new Map<number, Promise<any>>();

  constructor(
    private modalController: ModalController,
    private router: Router,
    private menuCtrl: MenuController,
    private clientsService: ClientsService,
    private helpersService: HelpersService,
    private authentication: AuthenticationService,
    private codesService: CodesService,
    private storage: Storage,
    private secureStore: SecureStoreService,
    private cdr: ChangeDetectorRef
  ) {
    this.checkPermissions();
  }

  ngOnDestroy() {
    this.authSub?.unsubscribe();
  }

  ngOnInit() {
    // Ionic keeps this page alive across sign-out / sign-in, so forget the previous session's data
    // as soon as the session ends (it must never be shown to the next user).
    this.authSub = this.authentication.authState.subscribe(isAuth => {
      if (!isAuth) {
        this.resetSessionState();
      }
    });
    this.menuCtrl.enable(true);
    // Cierre por 5 min de inactividad en todos los entornos: es una regla de seguridad del producto.
    this.authentication.startIdleTimer();
  }

  ionViewDidEnter() {
    this.takeSearchRequest();
    this.initialize(null);
  }

  /** Reads (and clears, so Back does not repeat it) the bottom bar's «open the search» request. */
  private takeSearchRequest() {
    const state = typeof history !== 'undefined' ? history.state : null;
    if (state?.[BOTTOM_BAR_OPEN_SEARCH_STATE]) {
      this.searchWhenLoaded = true;
      history.replaceState({ ...state, [BOTTOM_BAR_OPEN_SEARCH_STATE]: false }, '');
    }
  }

  protected checkPermissions() {
    // WRITE_EXTERNAL_STORAGE permission is a native-only concern;
    // on Capacitor/web it is granted by default.
  }

  public async scannerQRCode() {

    let payload: any;

    try {
      await BarcodeScanner.checkPermission();
      const result = await BarcodeScanner.startScan({
        targetedFormats: [SupportedFormat.QR_CODE]
      });
      // Barcode data logged for debugging - disabled to prevent sensitive data exposure
      payload = result.hasContent ? result.content : '';
    } catch (err) {
      // Error details are intentionally not logged to prevent information leakage.
      payload = JSON.stringify({ error: 'No se pudo leer correctamente el código' });
    }

    this.router.navigate(['pay-codi', payload]);

  }

  /** "Buenos días" / "Buenas tardes" / "Buenas noches", from the phone's local time. */
  public get timeGreeting(): string {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) { return 'Good morning'; }
    if (hour >= 12 && hour < 19) { return 'Good afternoon'; }
    return 'Good evening';
  }

  /** True when the account on screen is a loan. */
  public get selectedIsLoan(): boolean {
    return this.accounts?.length > 0 && this.accountSelected?.accountType === ACCOUNT_TYPE_LOAN;
  }

  async presentModal() {
    if (!this.accountSelected) {
      return;
    }
    if (this.selectedIsLoan) {
      return this.presentLoanDetail('movements');
    }
    this.color = 'secondary';
    const modal = await this.modalController.create({
      component: MovementsPage,
      componentProps: {
        accountNumber: this.accountSelected.id
      }
    });
    await modal.present();
    // Bottom bar › Search inside Movimientos: the search sheet lives here (it needs every account).
    const { role } = await modal.onWillDismiss();
    if (role === MOVEMENTS_ROLE_SEARCH) {
      await this.openSearch();
    }
  }

  /** Loan detail modal: balance, payment schedule and transactions. */
  public async presentLoanDetail(tab: LoanTab = 'schedule') {
    if (!this.accountSelected || !this.selectedIsLoan) {
      return;
    }
    const modal = await this.modalController.create({
      component: LoanDetailPage,
      componentProps: {
        loanId: this.accountSelected.id,
        tab
      }
    });
    await modal.present();
    // Bottom bar › Search inside the loan detail: the search sheet lives here (it needs every account).
    const { role } = await modal.onWillDismiss();
    if (role === LOAN_DETAIL_ROLE_SEARCH) {
      await this.openSearch();
    }
  }

  public goToTransfers() {
    this.router.navigate(['/transfers']);
  }

  /** Bottom bar › Home while already on Home: back to the top (same as X and most native apps). */
  public scrollToTop() {
    this.content?.scrollToTop(400);
  }

  /** Bottom bar › Search: accounts and movements. A result moves the card to its account (and opens its movements). */
  public async openSearch() {
    if (this.isLoading) {
      return;
    }
    const modal = await this.modalController.create({
      component: SearchPage,
      componentProps: {
        accounts: this.accounts,
        loadLoanDetail: (loanId: number) => this.getLoanDetailCached(loanId)
      }
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<SearchSelection>();
    const account: CardAccount = role === 'select' && data ? this.accounts?.[data.accountIndex] : null;
    if (!account) {
      return;
    }
    this.content?.scrollToTop(300);
    // Moving the card emits valueChange → onChangeAccount, which loads that account's recent movements.
    this.cardAccount?.goTo(data.accountIndex);
    if (data.kind === 'movement') {
      this.accountSelected = account;
      await this.presentModal();
    }
  }

  /** Clears everything that belongs to a session (accounts, selection, previews). */
  private resetSessionState() {
    this.loadId++;
    this.searchWhenLoaded = false;
    this.loanDetailCache.clear();
    this.recentRequestId++;
    this.accounts = [];
    this.accountSelected = null;
    this.recentMovements = [];
    this.nextPayment = null;
    this.recentLoading = false;
    this.recentError = false;
    this.loadError = false;
    this.loginInfo = null;
    this.lastLoginDate = null;
    this.greetingName = '';
    this.cdr.markForCheck();
  }

  public retryLoad() {
    this.initialize(null);
  }

  /**
   * Right after sign-in the session data may still be landing in storage on slow devices:
   * wait for it briefly instead of concluding that the client has no accounts.
   */
  private async waitForLoginInfo(attempts = 6, delayMs = 400): Promise<LoginInfo | null> {
    for (let i = 0; i < attempts; i++) {
      const info: LoginInfo = await this.clientsService.getLoginInfo() as LoginInfo;
      if (info?.clients?.length) {
        return info;
      }
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
    return null;
  }

  public initialize(event: any) {
    const loadId = ++this.loadId;
    this.loadError = false;

    // Every load (including pull-to-refresh) gets fresh loan schedules.
    this.loanDetailCache.clear();

    if (!event) {
      // A fresh load starts from a clean slate (no selection or preview from before).
      this.accountSelected = null;
      this.recentRequestId++;
      this.recentMovements = [];
      this.nextPayment = null;
      this.recentLoading = false;
      this.recentError = false;
      this.isLoading = true;
      // The app runs zoneless (Angular 22 default for bootstrapModule), so state
      // changes made outside template events must schedule change detection explicitly.
      this.cdr.markForCheck();
      //this.helpersService.presentLoading();
    }

    this.secureStore.get<PersonalInfo>('personal-info')
      .then((data: PersonalInfo) => {
        this.personalInfo = data;
        this.greetingName = this.buildGreetingName(data);
        // Zoneless app: values set after an async read must be announced, or dev mode reports NG0100
        // (secure storage reads go through the native bridge and can resolve between checks).
        this.cdr.markForCheck();
        return this.storage.get('globals');
      })
      .then((data: any) => {
        // Default to showing savings if the config isn't there (it is always true today).
        this.globalConfig = data || { showSavingAccounts: { description: true } };
        return this.waitForLoginInfo();
      })
      .then(async (data: LoginInfo) => {
        if (loadId !== this.loadId) {
          return data;
        }
        if (!data) {
          // No session data at all: the session is really gone.
          throw Object.assign(new Error('NO_SESSION'), { noSession: true });
        }
        this.loginInfo = data;
        this.lastLoginDate = fineractDateToDate(data?.lastLogin);
        this.cdr.markForCheck();
        if (event) {
          // Pull-to-refresh means "get fresh data": skip the 24h accounts cache.
          await this.clientsService.clearAccountsCache();
        }
        try {
          await this.getAccounts(this.loginInfo?.clients?.[0], this.globalConfig?.showSavingAccounts?.description, loadId);
        } catch (firstError) {
          if (firstError?.status === 401 || loadId !== this.loadId) {
            throw firstError;
          }
          // One automatic retry covers short network drops.
          await new Promise(resolve => setTimeout(resolve, 1500));
          await this.getAccounts(this.loginInfo?.clients?.[0], this.globalConfig?.showSavingAccounts?.description, loadId);
        }
        // On pull-to-refresh the card component isn't recreated, so reload the preview here.
        if (event && this.accountSelected) {
          this.loadRecentMovements(this.accountSelected);
        }
        return data;
      })
      .catch(err => {
        // Error details are intentionally not logged to prevent information leakage.
        if (loadId !== this.loadId) {
          return;
        }
        if (err?.noSession) {
          this.router.navigate(['/login']);
          this.helpersService.showErrorMessage();
          return;
        }
        // 401 is already handled by the interceptor (sign-out). Anything else (network, timeout,
        // server error) keeps the user here with a retry option instead of sending them to sign in.
        if (err?.status !== 401) {
          this.loadError = true;
        }
      })
      .finally(() => {
        if (event) {
          event.target.complete();
        }
        if (loadId === this.loadId && !event) {
          this.isLoading = false;
          //this.helpersService.hideLoading();
          if (this.searchWhenLoaded) {
            this.searchWhenLoaded = false;
            // Without accounts there is nothing to search: the person sees the error or empty state instead.
            if (!this.loadError && this.accounts?.length > 0) {
              setTimeout(() => this.openSearch(), 0);
            }
          }
        }
        // Render the loaded accounts / hide the spinner (zoneless: no automatic CD after a Promise resolves).
        this.cdr.markForCheck();
      });

  }

  private getAccounts(clientId?: number, showSavingAccounts?: boolean, loadId: number = this.loadId): Promise<any> {
    const holder = this.personalInfo?.displayName || 'Cliente';
    // A loan-list failure must not hide the savings accounts, so it falls back to [].
    const loansPromise = this.clientsService.getLoanAccounts(clientId).catch(err => {
        // Error details are intentionally not logged to prevent information leakage.
        return [];
    });
    // Loan schedules are fetched together with the savings balances, so urgent loans can go first.
    const loansWithUrgency = loansPromise.then(loans => Promise.all((loans || []).map(element =>
      this.withTimeout(this.getLoanDetailCached(element.id), LOAN_SCHEDULE_TIMEOUT_MS)
        .then(detail => ({ element, urgency: loanUrgency(detail, element.inArrears === true) }))
        .catch(() => ({ element, urgency: loanUrgency(null, element.inArrears === true) }))
    )));
    return Promise.all([
      this.clientsService.getSavingsAccounts(clientId, true, showSavingAccounts),
      loansWithUrgency
    ]).then( ([savings, loans]) => {
      const savingsAccounts: CardAccount[] = [];
      if (this.globalConfig?.showSavingAccounts?.description) {
        savings.forEach(element => {
          const account: CardAccount = new CardAccount(element.id, element.accountNo, element.availableBalance, holder, ACCOUNT_TYPE_SAVINGS, !element.status?.active);
          account.productName = element.productName;
          savingsAccounts.push(account);
        });
      }
      const loanAccounts: CardAccount[] = (loans || []).map(({ element, urgency }) => {
        const account: CardAccount = new CardAccount(element.id, element.accountNo, element.loanBalance, holder, ACCOUNT_TYPE_LOAN, false);
        account.productName = element.productName;
        account.originalLoan = Number(element.originalLoan) || 0;
        account.amountPaid = Number(element.amountPaid) || 0;
        account.loanAlert = urgency.alert;
        account.nextDueDate = urgency.next?.dueDate || null;
        account.nextDueAmount = urgency.next ? urgency.next.outstanding : null;
        account.daysToDue = urgency.daysToDue;
        account.nextDueNumber = urgency.next?.number ?? null;
        account.paidInstallments = urgency.paidInstallments;
        account.totalInstallments = urgency.totalInstallments;
        // Same figures as the loan screen whenever the loan detail is available.
        if (urgency.progress !== null) {
          account.progressPercent = urgency.progress;
          account.amountPaid = urgency.principalPaid;
          account.originalLoan = urgency.principalDisbursed;
        }
        return account;
      });
      // A newer load (or a sign-out) happened meanwhile: don't overwrite its result.
      if (loadId !== this.loadId) {
        return;
      }
      this.accounts = this.orderAccounts(savingsAccounts, loanAccounts);
    } );
  }

  /**
   * Overdue loans first (oldest due date first), then loans due soon (nearest first),
   * then savings, then the remaining loans. Within each group the API order is kept.
   */
  private orderAccounts(savings: CardAccount[], loans: CardAccount[]): CardAccount[] {
    const due = (a: CardAccount) => a.nextDueDate ? a.nextDueDate.getTime() : Number.MAX_SAFE_INTEGER;
    const overdue = loans.filter(l => l.loanAlert === 'overdue').sort((a, b) => due(a) - due(b));
    const dueSoon = loans.filter(l => l.loanAlert === 'due-soon').sort((a, b) => due(a) - due(b));
    const others = loans.filter(l => !l.loanAlert);
    return [...overdue, ...dueSoon, ...savings, ...others];
  }

  /** One request per loan per load; the result is shared with the "Próximo pago" panel. */
  private getLoanDetailCached(loanId: number): Promise<any> {
    if (!this.loanDetailCache.has(loanId)) {
      const request = this.clientsService.getLoanDetail(loanId).toPromise();
      // A failed request must not stay cached: the panel retries it.
      request.catch(() => this.loanDetailCache.delete(loanId));
      this.loanDetailCache.set(loanId, request);
    }
    return this.loanDetailCache.get(loanId);
  }

  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
      promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
    });
  }

  /** Label for the "Próximo pago" panel of the loan on screen. */
  public get selectedLoanAlert(): 'overdue' | 'due-soon' | null {
    return this.selectedIsLoan ? (this.accountSelected?.loanAlert || null) : null;
  }

  public onChangeAccount(param: CardAccount) {
    this.accountSelected = param;
    this.loadRecentMovements(param);
  }

  public onInitCardAccount(param: CardAccount) {
    // seteamos nueva cuenta
    this.accountSelected = param;
    // Emitted from the card component's ngOnInit (mid change detection): defer the state update.
    queueMicrotask(() => this.loadRecentMovements(param));
  }

  public trackByMovement(_index: number, item: RecentMovement) {
    return item.id;
  }

  /** Loads the latest transactions of the account on screen; ignores responses for accounts swiped away. */
  private loadRecentMovements(account: CardAccount) {
    if (!account?.id) {
      return;
    }
    const requestId = ++this.recentRequestId;
    this.recentLoading = true;
    this.recentError = false;
    this.nextPayment = null;
    this.cdr.markForCheck();

    if (account.accountType === ACCOUNT_TYPE_LOAN) {
      this.loadLoanPreview(account, requestId);
      return;
    }

    this.clientsService.getMovements(String(account.id)).toPromise()
      .then(response => {
        if (requestId !== this.recentRequestId) {
          return;
        }
        const transactions: any[] = Array.isArray(response?.transactions) ? response.transactions : [];
        this.recentMovements = transactions
          .filter(item => (item.transfer || item.paymentDetailData) && !item.reversed)
          .map(item => this.toRecentMovement(item))
          .sort((a, b) => {
            const byDate = (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0);
            return byDate !== 0 ? byDate : b.id - a.id;
          })
          .slice(0, RECENT_MOVEMENTS_LIMIT);
      })
      .catch(err => {
        if (requestId !== this.recentRequestId) {
          return;
        }
        // Error details are intentionally not logged to prevent information leakage.
        this.recentMovements = [];
        this.recentError = true;
      })
      .finally(() => {
        if (requestId !== this.recentRequestId) {
          return;
        }
        this.recentLoading = false;
        this.cdr.markForCheck();
      });
  }

  /** Loan on screen: next installment + latest loan transactions. */
  private loadLoanPreview(account: CardAccount, requestId: number) {
    this.getLoanDetailCached(account.id)
      .then(loan => {
        if (requestId !== this.recentRequestId) {
          return;
        }
        this.nextPayment = nextInstallment(toInstallments(loan));
        this.recentMovements = toLoanTransactions(loan)
          .slice(0, RECENT_MOVEMENTS_LIMIT)
          .map(t => ({
            id: t.id,
            label: t.label,
            isCredit: t.isRepayment,
            signed: false,
            icon: t.isRepayment ? 'checkmark-outline' : 'cash-outline',
            amount: t.amount,
            date: t.date
          }));
      })
      .catch(err => {
        if (requestId !== this.recentRequestId) {
          return;
        }
        // Error details are intentionally not logged to prevent information leakage.
        this.recentMovements = [];
        this.recentError = true;
      })
      .finally(() => {
        if (requestId !== this.recentRequestId) {
          return;
        }
        this.recentLoading = false;
        this.cdr.markForCheck();
      });
  }

  private toRecentMovement(item: any): RecentMovement {
    const isCredit = item.transactionType?.deposit === true || item.entryType === 'CREDIT' || item.transactionType?.id === 1;
    const fallback = isCredit ? 'Deposit' : 'Withdrawal';
    return {
      id: item.id,
      label: (item.note || '').trim() || fallback,
      isCredit,
      amount: Number(item.amount) || 0,
      date: fineractDateToDate(item.submittedOnDate || item.date)
    };
  }

  /** "MARIA ELENA" → "Maria Elena". Falls back to the first word of the display name. */
  private buildGreetingName(info: PersonalInfo): string {
    const raw = (info?.firstname || info?.displayName?.split(' ')[0] || '').trim();
    return raw
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

}
