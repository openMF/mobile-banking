/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { fineractDateToDate } from './fineract-date';

/** Status of one installment, as shown in the payment calendar. */
export type InstallmentStatus = 'paid' | 'partial' | 'overdue' | 'pending';

export interface LoanInstallment {
  number: number;
  dueDate: Date | null;
  /** Amount due for the installment (principal + interest + fees + penalties). */
  amount: number;
  paid: number;
  outstanding: number;
  /** Loan balance after this installment is paid. */
  balanceAfter: number | null;
  status: InstallmentStatus;
}

export interface LoanTransaction {
  id: number;
  /** Translation key: 'Disbursement', 'Repayment', … or the Fineract type value. */
  label: string;
  /** Repayments reduce the debt; disbursements increase it. */
  isRepayment: boolean;
  amount: number;
  balanceAfter: number | null;
  date: Date | null;
}

export interface LoanSummary {
  productName: string;
  accountNo: string;
  balance: number;
  original: number;
  paid: number;
  /** 0–100 */
  progress: number;
  totalInstallments: number;
  paidInstallments: number;
  overdue: number;
  maturityDate: Date | null;
}

const num = (value: any): number => {
  const n = Number(value);
  return isNaN(n) ? 0 : n;
};

/** "AHORRO PARA EL RETIRO" → "Ahorro para el Retiro". */
export function toProductTitle(value: string): string {
  const small = new Set(['de', 'del', 'el', 'la', 'las', 'los', 'para', 'por', 'y', 'e', 'en', 'a']);
  return (value || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => (i > 0 && small.has(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** Repayment schedule rows (the disbursement row without a period number is skipped). */
export function toInstallments(loan: any, today: Date = new Date()): LoanInstallment[] {
  const periods: any[] = Array.isArray(loan?.repaymentSchedule?.periods) ? loan.repaymentSchedule.periods : [];
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

  return periods
    .filter(p => typeof p.period === 'number')
    .map(p => {
      const dueDate = fineractDateToDate(p.dueDate);
      const amount = num(p.totalDueForPeriod ?? p.totalInstallmentAmountForPeriod);
      const paid = num(p.totalPaidForPeriod);
      const outstanding = num(p.totalOutstandingForPeriod ?? Math.max(amount - paid, 0));
      let status: InstallmentStatus;
      if (p.complete === true || outstanding <= 0) {
        status = 'paid';
      } else if (dueDate && dueDate.getTime() < startOfToday) {
        status = 'overdue';
      } else if (paid > 0) {
        status = 'partial';
      } else {
        status = 'pending';
      }
      return {
        number: p.period,
        dueDate,
        amount,
        paid,
        outstanding,
        balanceAfter: p.principalLoanBalanceOutstanding !== undefined ? num(p.principalLoanBalanceOutstanding) : null,
        status
      };
    });
}

/** First installment that still has something to pay (overdue ones come first by date). */
export function nextInstallment(installments: LoanInstallment[]): LoanInstallment | null {
  return installments.find(i => i.status !== 'paid') || null;
}

/** Loan transactions, newest first; reversed ones and accruals are left out. */
export function toLoanTransactions(loan: any): LoanTransaction[] {
  const list: any[] = Array.isArray(loan?.transactions) ? loan.transactions : [];
  return list
    .filter(t => !t.manuallyReversed && !t.type?.accrual && !t.type?.accrualActivity)
    .map(t => {
      const type = t.type || {};
      let label: string;
      if (type.disbursement) {
        label = 'Disbursement';
      } else if (type.repayment || type.downPayment || type.repaymentAtDisbursement) {
        label = 'Repayment';
      } else if (type.waiveInterest || type.waiveCharges) {
        label = 'Waiver';
      } else if (type.chargePayment) {
        label = 'Charge payment';
      } else {
        label = type.value || 'Movement';
      }
      return {
        id: t.id,
        label,
        isRepayment: !type.disbursement,
        amount: num(t.amount),
        balanceAfter: t.outstandingLoanBalance !== undefined ? num(t.outstandingLoanBalance) : null,
        date: fineractDateToDate(t.date || t.submittedOnDate)
      };
    })
    .sort((a, b) => {
      const byDate = (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0);
      return byDate !== 0 ? byDate : b.id - a.id;
    });
}

/**
 * Repayment progress used everywhere in the app (Dashboard card and loan screen):
 * principal repaid ÷ principal disbursed, as a percentage rounded to ONE decimal (9.67 → 9.7).
 * Rounding here, once, means every screen shows exactly the same number.
 */
export function loanProgressPercent(principalPaid: number, principalDisbursed: number): number {
  const paid = Number(principalPaid) || 0;
  const total = Number(principalDisbursed) || 0;
  if (total <= 0) {
    return 0;
  }
  const pct = Math.min(100, Math.max(0, (paid / total) * 100));
  return Math.round(pct * 10) / 10;
}

export function toLoanSummary(loan: any, installments: LoanInstallment[] = toInstallments(loan)): LoanSummary {
  const s = loan?.summary || {};
  const original = num(s.principalDisbursed ?? loan?.principal);
  const balance = num(s.totalOutstanding ?? s.principalOutstanding);
  // Principal repaid (interest and fees are not part of "Pagado $X de $original").
  const paid = num(s.principalPaid ?? Math.max(0, original - num(s.principalOutstanding)));
  return {
    productName: toProductTitle(loan?.loanProductName || ''),
    accountNo: loan?.accountNo || '',
    balance,
    original,
    paid,
    progress: loanProgressPercent(paid, original),
    totalInstallments: installments.length,
    paidInstallments: installments.filter(i => i.status === 'paid').length,
    overdue: num(s.totalOverdue),
    maturityDate: fineractDateToDate(loan?.timeline?.expectedMaturityDate || loan?.timeline?.actualMaturityDate)
  };
}

/** A loan installment due within this many days counts as "due soon". */
export const LOAN_DUE_SOON_DAYS = 7;

export type LoanAlert = 'overdue' | 'due-soon' | null;

export interface LoanUrgency {
  alert: LoanAlert;
  next: LoanInstallment | null;
  /** Whole days until the next due date (negative when overdue). */
  daysToDue: number | null;
  /** Installments fully paid / in the schedule (null when the schedule is unknown). */
  paidInstallments: number | null;
  totalInstallments: number | null;
  /** From the loan detail (null when it is unknown): principal repaid, disbursed, and progress %. */
  principalPaid: number | null;
  principalDisbursed: number | null;
  progress: number | null;
}

/**
 * How urgent a loan is for the client: overdue (something past due), due soon (next installment
 * within LOAN_DUE_SOON_DAYS) or nothing. `inArrears` from the accounts list counts as overdue
 * even when the schedule could not be loaded.
 */
export function loanUrgency(loan: any, inArrears = false, today: Date = new Date(),
                            soonDays: number = LOAN_DUE_SOON_DAYS): LoanUrgency {
  const installments = loan ? toInstallments(loan, today) : [];
  const next = nextInstallment(installments);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const daysToDue = next?.dueDate
    ? Math.round((new Date(next.dueDate.getFullYear(), next.dueDate.getMonth(), next.dueDate.getDate()).getTime() - startOfToday) / 86400000)
    : null;
  const summary = loan ? toLoanSummary(loan, installments) : null;
  const principalPaid = summary ? summary.paid : null;
  const principalDisbursed = summary ? summary.original : null;
  const progress = summary ? summary.progress : null;
  const paidInstallments = installments.length ? installments.filter(i => i.status === 'paid').length : null;
  const totalInstallments = installments.length || null;
  const overdue = inArrears === true
    || Number(loan?.summary?.totalOverdue) > 0
    || installments.some(i => i.status === 'overdue');
  if (overdue) {
    // Point at the oldest unpaid installment (that is what is late).
    const late = installments.find(i => i.status === 'overdue') || next;
    return { alert: 'overdue', next: late, daysToDue, paidInstallments, totalInstallments, principalPaid, principalDisbursed, progress };
  }
  if (next && daysToDue !== null && daysToDue >= 0 && daysToDue <= soonDays) {
    return { alert: 'due-soon', next, daysToDue, paidInstallments, totalInstallments, principalPaid, principalDisbursed, progress };
  }
  return { alert: null, next, daysToDue, paidInstallments, totalInstallments, principalPaid, principalDisbursed, progress };
}
