/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ACTIVITY_FILTERS, groupByDay, mergeActivity, parseActivityDate, relativeDay, toActivityItem, toActivityPage
} from './activity-feed';

const row = (over: Record<string, unknown> = {}) => ({
  id: 1, type: 'LOGIN', outcome: 'SUCCESS', occurredAt: '2026-12-23T20:02:15.123', ipAddress: '203.0.x.x', details: {}, ...over
});

describe('activity-feed', () => {
  it('keeps the clock of the institution, with or without Z, seconds or fractions', () => {
    for (const value of ['2026-12-23T20:02:15.123456', '2026-12-23T20:02:15Z', '2026-12-23T20:02']) {
      const date = parseActivityDate(value)!;
      expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes()]).toEqual([2026, 11, 23, 20, 2]);
    }
    expect(parseActivityDate('2026-02-31T10:00:00')).toBeNull();
    expect(parseActivityDate('yesterday')).toBeNull();
    expect(parseActivityDate(null)).toBeNull();
  });

  it('reads a transfer: amount in text, recipient and last four digits; pesos when the server sends no currency', () => {
    const item = toActivityItem(row({
      type: 'TRANSFER_CONFIRMED', details: { amount: '5000.000000', toName: 'María', toAccountLast4: '3677', transferId: '88' }
    }))!;
    expect(item.title).toBe('Transfer sent');
    expect(item.amount).toBe(5000);
    expect(item.currency).toBe('MXN');
    expect([item.name, item.accountLast4, item.reference]).toEqual(['María', '3677', '88']);
  });

  it('keeps another currency and ignores an invalid one', () => {
    expect(toActivityItem(row({ details: { amount: '10', currency: 'usd' } }))!.currency).toBe('USD');
    expect(toActivityItem(row({ details: { amount: '10', currency: '$$' } }))!.currency).toBe('MXN');
  });

  it('reads details sent as JSON text and survives broken ones', () => {
    expect(toActivityItem(row({ type: 'BENEFICIARY_ADDED', details: '{"name":"Luis"}' }))!.name).toBe('Luis');
    expect(toActivityItem(row({ details: '{broken' }))!.name).toBeNull();
    expect(toActivityItem(row({ details: null }))!.amount).toBeNull();
  });

  it('marks what the person should review', () => {
    expect(toActivityItem(row({ type: 'LOGIN_NEW_DEVICE' }))!.tone).toBe('alert');
    expect(toActivityItem(row({ type: 'LOGIN_FAILED', outcome: 'FAILURE' }))!.failed).toBeTrue();
    expect(toActivityItem(row({ type: 'LOGOUT', outcome: 'FAILURE' }))!.tone).toBe('alert');
    expect(toActivityItem(row())!.tone).toBe('neutral');
  });

  it('shows the changes of the transaction PIN and marks the ones to review', () => {
    const tones = (types: string[]) => types.map(type => toActivityItem(row({ type }))!.tone);
    expect(toActivityItem(row({ type: 'TRANSACTION_PIN_CHANGED' }))!.title).toBe('You changed your transaction PIN');
    expect(tones(['TRANSACTION_PIN_CREATED', 'TRANSACTION_PIN_CHANGED', 'TRANSACTION_PIN_RECOVERED'])).toEqual(['neutral', 'neutral', 'neutral']);
    const review = ACTIVITY_FILTERS.find(f => f.id === 'review')!.types.filter(type => type.startsWith('TRANSACTION_PIN_'));
    expect(review).toEqual([
      'TRANSACTION_PIN_FAILED', 'TRANSACTION_PIN_LOCKED', 'TRANSACTION_PIN_RESET_REQUIRED', 'TRANSACTION_PIN_DISABLED',
      'TRANSACTION_PIN_ENABLED'
    ]);
  });

  it('shows the updates of the transaction profile with their folio, in the «Profile» filter', () => {
    const item = toActivityItem(row({ type: 'TRANSACTION_PROFILE_IN_REVIEW', details: { folio: 'PRF-20261224-ABC234' } }))!;
    expect([item.title, item.folio]).toEqual(['Transaction profile in review', 'PRF-20261224-ABC234']);
    expect(toActivityItem(row({ type: 'TRANSACTION_PROFILE_REJECTED' }))!.tone).toBe('alert');
    expect(ACTIVITY_FILTERS.find(f => f.id === 'profile')!.types).toContain('TRANSACTION_PROFILE_UPDATED');
  });

  it('shows a type of a newer plugin with a neutral text', () => {
    expect(toActivityItem(row({ type: 'SOMETHING_NEW' }))!.title).toBe('Account activity');
    expect(toActivityItem(row({ type: 'constructor' }))!.title).toBe('Account activity');
  });

  it('explains what a verification was for; an unknown code is not shown', () => {
    expect(toActivityItem(row({ type: 'STEP_UP_VERIFIED', details: { action: 'ADD_BENEFICIARY' } }))!.purpose).toBe('To add a beneficiary');
    expect(toActivityItem(row({ type: 'STEP_UP_VERIFIED', details: { action: 'OTHER' } }))!.purpose).toBeNull();
  });

  it('shows the folio and the area of a message to the institution', () => {
    const item = toActivityItem({
      id: 9, type: 'SUPPORT_REQUEST_SENT', outcome: 'SUCCESS', occurredAt: '2026-12-24T00:39:00',
      details: { folio: 'UNE-20261224-7K3M9Q', topic: 'UNE' }
    });
    expect(item.title).toBe('You wrote to us');
    expect(item.folio).toBe('UNE-20261224-7K3M9Q');
    expect(item.reference).toBe('UNE-20261224-7K3M9Q');
    expect(item.purpose).toBe('Specialised User Service Unit (UNE)');
    expect(toActivityItem({ id: 1, type: 'TRANSFER_CONFIRMED', details: { transferId: '7' } }).folio).toBeNull();
  });

  it('shows the folio of a chat', () => {
    const item = toActivityItem({ id: 9, type: 'CHAT_STARTED', outcome: 'SUCCESS', details: { folio: 'CHAT-20261224-7K3M9Q' } });
    expect(item.title).toBe('You started a chat');
    expect(item.folio).toBe('CHAT-20261224-7K3M9Q');
  });

  it('drops invalid rows but counts them, so the next page starts in the right place', () => {
    const page = toActivityPage({ totalFilteredRecords: 9, pageItems: [row(), null, { id: 'x' }] });
    expect(page.items.length).toBe(1);
    expect(page.received).toBe(3);
    expect(page.total).toBe(9);
  });

  it('an answer that is not the API is an error, not an empty history', () => {
    expect(() => toActivityPage('<html></html>')).toThrowError();
    expect(() => toActivityPage(null)).toThrowError();
  });

  it('groups by day in order and does not repeat rows between pages', () => {
    const a = toActivityItem(row({ id: 3 }))!;
    const b = toActivityItem(row({ id: 2, occurredAt: '2026-12-23T08:00:00' }))!;
    const c = toActivityItem(row({ id: 1, occurredAt: '2026-12-22T08:00:00' }))!;
    const merged = mergeActivity([a, b], [b, c]);
    expect(merged.map(i => i.id)).toEqual([3, 2, 1]);
    expect(groupByDay(merged).map(d => d.items.length)).toEqual([2, 1]);
  });

  it('names today and yesterday, also across the new year', () => {
    const now = new Date(2027, 0, 1, 0, 5);
    expect(relativeDay(new Date(2027, 0, 1, 0, 1), now)).toBe('Today');
    expect(relativeDay(new Date(2026, 11, 31, 23, 59), now)).toBe('Yesterday');
    expect(relativeDay(new Date(2026, 11, 30), now)).toBeNull();
    expect(relativeDay(null, now)).toBeNull();
  });

  it('every type except the review shortcut belongs to exactly one filter', () => {
    const types = ACTIVITY_FILTERS.filter(f => f.id !== 'review').flatMap(f => f.types);
    expect(types.length).toBe(35);
    expect(new Set(types).size).toBe(35);
  });
});
