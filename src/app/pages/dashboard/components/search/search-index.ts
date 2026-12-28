/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Client-side search over the data the Dashboard already gets from the server: the client's accounts and the
// movements of each one. Nothing here calls the API; search.page.ts loads the movements and calls these helpers.
import { ACCOUNT_TYPE_LOAN, type CardAccount } from '@globals/classes/card-account';
import { fineractDateToDate } from '@globals/utils/fineract-date';
import { toLoanTransactions, toProductTitle } from '@globals/utils/loan';

export type SearchKind = 'account' | 'movement';

/** Fields of GET /self/savingsaccounts/{id}?associations=transactions read by the search. */
export interface SavingsTransaction {
  id: number;
  amount?: number | string;
  note?: string | null;
  reversed?: boolean;
  transfer?: unknown;
  paymentDetailData?: unknown;
  entryType?: string;
  transactionType?: { id?: number; deposit?: boolean };
  submittedOnDate?: number[] | string;
  date?: number[] | string;
}

export interface SavingsTransactionsResponse {
  transactions?: SavingsTransaction[];
}

/** GET /self/loans/{id} as returned by ClientsService.getLoanDetail; read by toLoanTransactions. */
export type LoanDetailResponse = Parameters<typeof toLoanTransactions>[0];

export interface SearchItem {
  /** Unique within the index (for trackBy). */
  key: string;
  kind: SearchKind;
  /** Position of the account in the Dashboard list (the card the Dashboard scrolls to). */
  accountIndex: number;
  accountId: number;
  isLoan: boolean;
  /** Accounts: product name. Movements: note or translation key ('Deposit', 'Repayment', …). */
  title: string;
  /** Translate `title` with the translate pipe (fallback labels are i18n keys, notes are not). */
  translateTitle: boolean;
  /** Masked account, e.g. "•••• 1234". */
  masked: string;
  /** Accounts: product name of the account the movement belongs to (movements only). */
  accountName: string;
  amount: number | null;
  /** Movements: money in (savings) or repayment (loans). */
  isCredit: boolean;
  /** false for loan movements: shown without +/−, same as the Dashboard. */
  signed: boolean;
  date: Date | null;
  /** Normalized text the query is matched against. */
  haystack: string;
}

/** Results shown per kind, so a broad query stays fast to render and easy to scan. */
export const SEARCH_RESULT_LIMIT = 40;

/** Lower case, no accents, single spaces: "  Depósito  NÓMINA" → "deposito nomina". */
export function normalize(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function maskAccount(accountNo: string): string {
  const digits = String(accountNo || '').replace(/\s/g, '');
  return digits ? `•••• ${digits.slice(-4)}` : '';
}

function amountTerms(amount: number | null): string {
  if (amount === null || !isFinite(amount)) {
    return '';
  }
  // "1500.00", "1,500.00" and "1500": the person may type any of them.
  return [amount.toFixed(2), amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    String(Math.trunc(amount))].join(' ');
}

function dateTerms(date: Date | null): string {
  if (!date || isNaN(date.getTime())) {
    return '';
  }
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy} ${date.getDate()}/${date.getMonth() + 1}/${yyyy} ${yyyy}-${mm}-${dd}`;
}

const accountName = (a: CardAccount) => toProductTitle(a.productName || a.displayName || '');

export function accountItems(accounts: CardAccount[]): SearchItem[] {
  return (accounts || []).map((a, index) => {
    const isLoan = a.accountType === ACCOUNT_TYPE_LOAN;
    const name = accountName(a);
    return {
      key: `account-${a.id}`,
      kind: 'account',
      accountIndex: index,
      accountId: a.id,
      isLoan,
      title: name,
      translateTitle: false,
      masked: maskAccount(a.accountNo),
      accountName: name,
      amount: null,
      isCredit: false,
      signed: false,
      date: null,
      haystack: normalize([
        name, a.displayName, a.accountNo, a.interbankNo,
        isLoan ? 'prestamo credito loan' : 'cuenta ahorro account savings'
      ].filter(Boolean).join(' '))
    } as SearchItem;
  });
}

/** Savings movements: same rule as the Dashboard preview and the Movements screen (transfers and payments, not reversed). */
export function savingsMovementItems(account: CardAccount, accountIndex: number,
                                     response: SavingsTransactionsResponse | null): SearchItem[] {
  const transactions: SavingsTransaction[] = Array.isArray(response?.transactions) ? response.transactions : [];
  const name = accountName(account);
  return transactions
    .filter(item => (item.transfer || item.paymentDetailData) && !item.reversed)
    .map(item => {
      const isCredit = item.transactionType?.deposit === true || item.entryType === 'CREDIT' || item.transactionType?.id === 1;
      const note = String(item.note || '').trim();
      const amount = Number(item.amount) || 0;
      const date = fineractDateToDate(item.submittedOnDate || item.date);
      return {
        key: `movement-${account.id}-${item.id}`,
        kind: 'movement',
        accountIndex,
        accountId: account.id,
        isLoan: false,
        title: note || (isCredit ? 'Deposit' : 'Withdrawal'),
        translateTitle: !note,
        masked: maskAccount(account.accountNo),
        accountName: name,
        amount,
        isCredit,
        signed: true,
        date,
        haystack: normalize([
          note, name, account.accountNo,
          isCredit ? 'deposit deposito abono ingreso entrada' : 'withdrawal retiro cargo salida pago transferencia',
          amountTerms(amount), dateTerms(date)
        ].join(' '))
      } as SearchItem;
    });
}

export function loanMovementItems(account: CardAccount, accountIndex: number, loan: LoanDetailResponse): SearchItem[] {
  const name = accountName(account);
  return toLoanTransactions(loan).map(t => ({
    key: `movement-${account.id}-${t.id}`,
    kind: 'movement',
    accountIndex,
    accountId: account.id,
    isLoan: true,
    title: t.label,
    translateTitle: true,
    masked: maskAccount(account.accountNo),
    accountName: name,
    amount: t.amount,
    isCredit: t.isRepayment,
    signed: false,
    date: t.date,
    haystack: normalize([
      t.label, name, account.accountNo,
      t.isRepayment ? 'repayment pago abono' : 'disbursement desembolso',
      'prestamo credito loan', amountTerms(t.amount), dateTerms(t.date)
    ].join(' '))
  } as SearchItem));
}

/**
 * Items whose text contains EVERY word of the query (any order, accents and case ignored).
 * Movements come newest first. An empty query matches nothing.
 */
export function searchItems(items: SearchItem[], query: string, limit: number = SEARCH_RESULT_LIMIT): SearchItem[] {
  const words = normalize(query).split(' ').filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  return items
    .filter(item => words.every(w => item.haystack.includes(w)))
    .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0))
    .slice(0, limit);
}
