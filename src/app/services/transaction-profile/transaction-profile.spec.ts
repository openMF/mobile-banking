/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { ProfileValues } from './transaction-profile';
import {
  PROFILE_FIELDS, changedFields, emptyProfile, formatNumber, isAsked, parseAmount, profileFieldError, toDraft, toEconomicActivities,
  toProfileChange, toProfileHistory, toTransactionProfileState, toggleOption
} from './transaction-profile';

const values = (over: Partial<ProfileValues> = {}): ProfileValues => ({
  accountReasons: ['SAVINGS'], incomeAmount: 7000, incomePeriod: 'FORTNIGHTLY', sourceOfFunds: 'SALARY', monthlyExpenses: 9000,
  depositCount: 'FROM_1_TO_5', depositAmount: 'FROM_1_TO_15000', depositMethods: ['CASH', 'TRANSFER'],
  withdrawalCount: 'FROM_1_TO_5', withdrawalAmount: 'FROM_1_TO_15000', withdrawalMethods: ['CASH'],
  internationalTransfers: false, occupation: 'EMPLOYEE', activitySector: null, economicActivity: null, ...over
});

const CATALOGS = {
  accountReasons: [{ key: 'SAVINGS', name: 'Ahorro' }, { key: 'CREDIT', name: 'Crédito' }],
  incomePeriod: [{ key: 'FORTNIGHTLY', name: 'Quincenal' }, { key: 'MONTHLY', name: 'Mensual' }],
  sourceOfFunds: [{ key: 'SALARY', name: 'Sueldos y salarios' }],
  depositCount: [{ key: 'FROM_1_TO_5', name: 'Entre 1 y 5' }], withdrawalCount: [{ key: 'FROM_1_TO_5', name: 'Entre 1 y 5' }],
  depositAmount: [{ key: 'FROM_1_TO_15000', name: 'De 1 a 15,000 MN' }], withdrawalAmount: [{ key: 'FROM_1_TO_15000', name: 'De 1 a 15,000 MN' }],
  depositMethods: [{ key: 'CASH', name: 'Efectivo' }, { key: 'TRANSFER', name: 'Transferencia' }],
  withdrawalMethods: [{ key: 'CASH', name: 'Efectivo' }], occupation: [{ key: 'EMPLOYEE', name: 'Empleo' }]
};

const response = (over: Record<string, unknown> = {}) => ({
  enabled: true, authentication: 'PIN', currency: 'MXN', maxAmount: 1000000, asksActivity: false, catalogs: CATALOGS,
  profile: { ...values(), names: { incomePeriod: ['Quincenal'] }, updatedAt: '2026-12-24T06:49' }, pending: null,
  declaration: { version: '2026-12', text: 'Confirmo' }, ...over
});

const field = (key: string) => PROFILE_FIELDS.find(f => f.key === key)!;

describe('transaction-profile', () => {
  it('reads the profile in force, its names and the update in review', () => {
    const state = toTransactionProfileState(response({
      pending: { folio: 'PRF-20261224-ABC234', status: 'PENDING_REVIEW', channel: 'MOBILE', createdAt: '2026-12-24T06:49:10' }
    }));
    expect(state.profile).toEqual(values());
    expect(state.names.incomePeriod).toEqual(['Quincenal']);
    expect(state.updatedAt?.getDate()).toBe(24);
    expect(state.pending?.channel).toBe('Mobile app');
  });

  it('a server with the first version of the form, or something else, does not open this one', () => {
    expect(toTransactionProfileState(response({ catalogs: { economicActivity: [{ key: 'EMPLOYEE', name: 'Empleo' }] } })).enabled).toBeFalse();
    expect(toTransactionProfileState({ enabled: false }).enabled).toBeFalse();
    expect(() => toTransactionProfileState('<html></html>')).toThrowError();
    expect(() => toProfileHistory({})).toThrowError();
    expect(() => toEconomicActivities({})).toThrowError();
    expect(toProfileChange({ folio: 'x', status: 'OTHER' })).toBeNull();
  });

  it('reads the history with the names of before and after, and ignores a field it does not know', () => {
    const page = toProfileHistory({
      hasMore: true,
      items: [{
        folio: 'PRF-1', status: 'APPLIED', channel: 'KIOSK', createdAt: '2026-12-24T06:49:10', first: false,
        changes: [
          { field: 'sourceOfFunds', previous: 'LOAN', current: 'SALARY', previousNames: ['Crédito'], currentNames: ['Sueldos y salarios'] },
          { field: 'other', previous: 1, current: 2 }
        ]
      }, null]
    });
    expect([page.received, page.items.length, page.items[0].channel]).toEqual([2, 1, 'Another channel']);
    expect(page.items[0].changes.map(c => [c.field.key, c.previousNames, c.currentNames]))
      .toEqual([['sourceOfFunds', ['Crédito'], ['Sueldos y salarios']]]);
  });

  it('lists what changed; the order of a list does not matter', () => {
    expect(changedFields(values(), values())).toEqual([]);
    expect(changedFields(values(), values({ depositMethods: toggleOption(['TRANSFER'], 'CASH') }))).toEqual([]);
    expect(changedFields(values(), values({ depositMethods: ['CASH'] })).map(f => f.key)).toEqual(['depositMethods']);
    expect(changedFields(null, values()).length).toBe(13);
  });

  it('adds and removes options in alphabetical order; none is «not answered»', () => {
    expect(toggleOption(null, 'TRANSFER')).toEqual(['TRANSFER']);
    expect(toggleOption(['TRANSFER'], 'CASH')).toEqual(['CASH', 'TRANSFER']);
    expect(toggleOption(['CASH'], 'CASH')).toBeNull();
  });

  it('starts the form without the answers that are no longer offered', () => {
    const state = toTransactionProfileState(response({
      profile: { ...values({ sourceOfFunds: 'LOAN', accountReasons: ['OLD', 'SAVINGS'], economicActivity: '0111', activitySector: 'S1' }) }
    }));
    const draft = toDraft(state);
    expect([draft.sourceOfFunds, draft.accountReasons, draft.economicActivity]).toEqual([null, ['SAVINGS'], null]);
    expect(draft.incomeAmount).toBe(7000);
  });

  it('asks occupation and activity only when the institution has loaded them', () => {
    const state = toTransactionProfileState(response({ catalogs: { ...CATALOGS, occupation: [] } }));
    expect(PROFILE_FIELDS.filter(f => !isAsked(f, state)).map(f => f.key)).toEqual(['occupation', 'activitySector', 'economicActivity']);
    expect(profileFieldError(field('occupation'), emptyProfile(), state)).toBeNull();
    const all = toTransactionProfileState(response({ asksActivity: true }));
    expect(PROFILE_FIELDS.every(f => isAsked(f, all))).toBeTrue();
    expect(profileFieldError(field('economicActivity'), values(), all)).toBe('Look for your activity and choose it.');
  });

  it('reads the activities with their sector', () => {
    expect(toEconomicActivities({ items: [{ key: '0111', name: 'Cría', sectorKey: 'S1', sectorName: 'Ganadería' }, { key: '1' }, null] }))
      .toEqual([{ key: '0111', name: 'Cría', sectorKey: 'S1', sectorName: 'Ganadería' }]);
  });

  it('reads and writes amounts', () => {
    expect([parseAmount('15,000.50'), parseAmount('$ 0'), parseAmount('1.234'), parseAmount('-5'), parseAmount('')]).toEqual([15000.5, 0, null, null, null]);
    expect([formatNumber(15000), formatNumber(15000.5), formatNumber(0)]).toEqual(['15,000', '15,000.50', '0']);
  });

  it('explains what is missing', () => {
    const state = toTransactionProfileState(response());
    expect(PROFILE_FIELDS.every(f => profileFieldError(f, values(), state) === null)).toBeTrue();
    expect(PROFILE_FIELDS.filter(f => profileFieldError(f, emptyProfile(), state)).length).toBe(13);
    expect(profileFieldError(field('incomeAmount'), values({ incomeAmount: 1000001 }), state)).toBe('The amount is too high.');
    expect(profileFieldError(field('monthlyExpenses'), values({ monthlyExpenses: 0 }), state)).toBeNull();
  });
});
