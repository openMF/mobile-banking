/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Fineract account types. */
export const ACCOUNT_TYPE_LOAN = 1;
export const ACCOUNT_TYPE_SAVINGS = 2;

export interface ICardAccount {
    id: number;
    accountNo: string;
    accountBalance: string;
    displayName: string;
    accountType: number;
    blocked: boolean;
}

export class CardAccount implements ICardAccount {
    id: number;

    accountNo: string;

    accountBalance: string;

    displayName: string;

    accountType: number;

    blocked: boolean;

    interbankNo?: string;

    /** Product name, e.g. "MONEDERO" or "AHORRO PARA EL RETIRO". */
    productName?: string;

    /** Loans only: original amount and amount repaid so far. */
    originalLoan?: number;

    amountPaid?: number;

    /** Loans only: 'overdue' or 'due-soon' puts the loan first on the Dashboard and shows an alert on its card. */
    loanAlert?: 'overdue' | 'due-soon' | null;

    nextDueDate?: Date | null;

    nextDueAmount?: number | null;

    daysToDue?: number | null;

    /** Loans only: number of the next (or overdue) installment, and the installment counts. */
    nextDueNumber?: number | null;

    paidInstallments?: number | null;

    totalInstallments?: number | null;

    /** Loans only: repayment progress (%, one decimal) from the loan detail, same as the loan screen. */
    progressPercent?: number | null;

    /** Fineract account types: 1 = loan, 2 = savings. */
    get isLoan(): boolean {
        return this.accountType === ACCOUNT_TYPE_LOAN;
    }

    constructor(pId: number, pAccountNo: string, pAccountBalance: string, pDisplayName: string, pAccountType: number, pBlocked: boolean, interbankNo?: string) {
        this.id = pId;
        this.accountNo = pAccountNo;
        this.accountBalance = pAccountBalance;
        this.displayName = pDisplayName;
        this.accountType = pAccountType;
        this.blocked = pBlocked;
        this.interbankNo = interbankNo;
    }
}