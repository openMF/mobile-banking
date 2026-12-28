/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CardAccount, ACCOUNT_TYPE_LOAN, ACCOUNT_TYPE_SAVINGS } from '@globals/classes/card-account';
import { accountItems, maskAccount, normalize, savingsMovementItems, searchItems } from './search-index';

const account = (over: Partial<CardAccount>): CardAccount => Object.assign(
  new CardAccount(1, '000000123456', '0', 'MARIA', ACCOUNT_TYPE_SAVINGS, false), { productName: 'MONEDERO' }, over);

describe('search-index', () => {
  it('normalize ignores case, accents and extra spaces', () => {
    expect(normalize('  Depósito   NÓMINA ')).toBe('deposito nomina');
  });

  it('maskAccount shows only the last 4 digits', () => {
    expect(maskAccount('000000123456')).toBe('•••• 3456');
    expect(maskAccount('')).toBe('');
  });

  it('finds an account by name or by the last digits', () => {
    const items = accountItems([account({}), account({ id: 2, accountNo: '987654', productName: 'VIVIENDA', accountType: ACCOUNT_TYPE_LOAN })]);
    expect(searchItems(items, 'monedero').map(i => i.accountId)).toEqual([1]);
    expect(searchItems(items, '7654').map(i => i.accountId)).toEqual([2]);
    expect(searchItems(items, 'préstamo').map(i => i.accountId)).toEqual([2]);
  });

  it('indexes movements like the Dashboard: transfers and payments only, no reversed ones', () => {
    const response = {
      transactions: [
        { id: 10, amount: 1500, note: 'Pago renta', transfer: {}, transactionType: { id: 2 }, submittedOnDate: [2026, 12, 1] },
        { id: 11, amount: 99, note: 'Reversada', transfer: {}, reversed: true, submittedOnDate: [2026, 12, 2] },
        { id: 12, amount: 5, note: 'Interés', transactionType: { id: 3 }, submittedOnDate: [2026, 12, 3] },
        { id: 13, amount: 250.5, paymentDetailData: {}, transactionType: { id: 1, deposit: true }, submittedOnDate: [2026, 11, 20] }
      ]
    };
    const items = savingsMovementItems(account({}), 0, response);
    expect(items.map(i => i.key)).toEqual(['movement-1-10', 'movement-1-13']);
    expect(items[1].title).toBe('Deposit');
    expect(items[1].translateTitle).toBeTrue();
  });

  it('matches every word in any order, plus amounts, dates and Spanish words', () => {
    const items = savingsMovementItems(account({}), 0, {
      transactions: [
        { id: 10, amount: 1500, note: 'Pago renta', transfer: {}, transactionType: { id: 2 }, submittedOnDate: [2026, 12, 1] },
        { id: 13, amount: 250.5, paymentDetailData: {}, transactionType: { id: 1, deposit: true }, submittedOnDate: [2026, 11, 20] }
      ]
    });
    expect(searchItems(items, 'renta pago').length).toBe(1);
    expect(searchItems(items, '1,500').length).toBe(1);
    expect(searchItems(items, '250.50').length).toBe(1);
    expect(searchItems(items, '20/11/2026').length).toBe(1);
    expect(searchItems(items, 'depósito').map(i => i.amount)).toEqual([250.5]);
    expect(searchItems(items, '')).toEqual([]);
  });

  it('lists the newest movement first', () => {
    const items = savingsMovementItems(account({}), 0, {
      transactions: [
        { id: 1, amount: 10, transfer: {}, submittedOnDate: [2026, 1, 1] },
        { id: 2, amount: 10, transfer: {}, submittedOnDate: [2026, 6, 1] }
      ]
    });
    expect(searchItems(items, '10').map(i => i.key)).toEqual(['movement-1-2', 'movement-1-1']);
  });
});
