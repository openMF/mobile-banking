/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NavController, Platform } from '@ionic/angular/lazy';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { TransactionAuthorizationFlowService } from '@components/transaction-pin-authorize/transaction-authorization-flow.service';
import type { EconomicActivity, ProfileChange, ProfileValues, TransactionProfileState } from '@services/transaction-profile/transaction-profile';
import { PROFILE_FIELDS } from '@services/transaction-profile/transaction-profile';
import { TransactionProfileService } from '@services/transaction-profile/transaction-profile.service';
import { TransactionProfilePage } from './transaction-profile.page';

const PROFILE: ProfileValues = {
  accountReasons: ['SAVINGS'], incomeAmount: 7000, incomePeriod: 'FORTNIGHTLY', sourceOfFunds: 'SALARY', monthlyExpenses: 9000,
  depositCount: 'FROM_1_TO_5', depositAmount: 'FROM_1_TO_15000', depositMethods: ['CASH', 'TRANSFER'],
  withdrawalCount: 'FROM_1_TO_5', withdrawalAmount: 'FROM_1_TO_15000', withdrawalMethods: ['CASH'],
  internationalTransfers: false, occupation: 'EMPLOYEE', activitySector: null, economicActivity: null
};

const CATALOGS: TransactionProfileState['catalogs'] = {
  accountReasons: [{ key: 'SAVINGS', name: 'Ahorro' }, { key: 'CREDIT', name: 'Crédito' }],
  incomePeriod: [{ key: 'FORTNIGHTLY', name: 'Quincenal' }, { key: 'MONTHLY', name: 'Mensual' }],
  sourceOfFunds: [{ key: 'SALARY', name: 'Sueldos y salarios' }],
  depositCount: [{ key: 'FROM_1_TO_5', name: 'Entre 1 y 5' }], withdrawalCount: [{ key: 'FROM_1_TO_5', name: 'Entre 1 y 5' }],
  depositAmount: [{ key: 'FROM_1_TO_15000', name: 'De 1 a 15,000 MN' }], withdrawalAmount: [{ key: 'FROM_1_TO_15000', name: 'De 1 a 15,000 MN' }],
  depositMethods: [{ key: 'CASH', name: 'Efectivo' }, { key: 'TRANSFER', name: 'Transferencia' }],
  withdrawalMethods: [{ key: 'CASH', name: 'Efectivo' }], occupation: [{ key: 'EMPLOYEE', name: 'Empleo' }]
};

const state = (over: Partial<TransactionProfileState> = {}): TransactionProfileState => ({
  enabled: true, authentication: 'PIN', profile: { ...PROFILE }, names: { incomePeriod: ['Quincenal'] }, updatedAt: null, pending: null,
  catalogs: CATALOGS, asksActivity: false, currency: 'MXN', maxAmount: 1000000, declaration: { version: '2026-12', text: 'Confirmo' }, ...over
});

const change = (over: Partial<ProfileChange> = {}): ProfileChange =>
  ({ folio: 'PRF-1', status: 'APPLIED', channel: 'Mobile app', date: null, first: false, changes: [], ...over });

const field = (key: string) => PROFILE_FIELDS.find(f => f.key === key)!;

describe('TransactionProfilePage', () => {
  let page: TransactionProfilePage;
  let service: jasmine.SpyObj<TransactionProfileService>;
  let flow: jasmine.SpyObj<TransactionAuthorizationFlowService>;
  let nav: jasmine.SpyObj<NavController>;

  async function open(value = state()) {
    service.get.and.returnValue(of(value));
    page.ionViewWillEnter();
    await Promise.resolve();
    await Promise.resolve();
  }

  /** Up to the confirmation, with a new income. */
  async function toConfirm(value = state()) {
    await open(value);
    page.edit();
    page.type(field('incomeAmount'), '15,000');
    page.review();
    page.accepted = true;
  }

  beforeEach(() => {
    service = jasmine.createSpyObj('TransactionProfileService', ['get', 'update', 'history', 'activities']);
    flow = jasmine.createSpyObj('TransactionAuthorizationFlowService', ['authorizeIfRequired', 'requestOtpToken']);
    nav = jasmine.createSpyObj('NavController', ['navigateBack']);
    TestBed.configureTestingModule({
      declarations: [TransactionProfilePage],
      imports: [FormsModule, TranslateModule.forRoot()],
      providers: [
        { provide: TransactionProfileService, useValue: service },
        { provide: TransactionAuthorizationFlowService, useValue: flow },
        { provide: NavController, useValue: nav },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: Platform, useValue: { backButton: { subscribeWithPriority: () => ({ unsubscribe: () => undefined }) } } }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).overrideComponent(TransactionProfilePage, { set: { template: '' } });
    page = TestBed.createComponent(TransactionProfilePage).componentInstance;
  });

  it('shows the profile in force; off or an older server is not an error', async () => {
    await open();
    expect(page.step).toBe('view');
    expect(page.canEdit).toBeTrue();
    expect(page.display(field('incomeAmount'), 10000)).toBe('$10,000 MXN');
    expect(page.display(field('depositMethods'), ['CASH', 'TRANSFER'], ['Efectivo', 'Transferencia'])).toBe('Efectivo, Transferencia');
    expect(page.groups.some(group => group.fields.some(f => f.kind === 'activity'))).toBeFalse();
    expect(page.incomplete).toBeFalse();
    await open(state({ enabled: false }));
    expect(page.step).toBe('unavailable');
    service.get.and.returnValue(throwError(() => ({ status: 404 })));
    await page.load();
    expect(page.step).toBe('unavailable');
    service.get.and.returnValue(throwError(() => ({ status: 500 })));
    await page.load();
    expect(page.step).toBe('error');
  });

  it('cannot be changed while an update is in review, nor without a way to authorize it', async () => {
    await open(state({ pending: change({ status: 'PENDING_REVIEW' }) }));
    expect(page.canEdit).toBeFalse();
    await open(state({ authentication: null }));
    expect(page.canEdit).toBeFalse();
  });

  it('does not go on with nothing changed or something missing', async () => {
    await open();
    page.edit();
    expect(page.typed.incomeAmount).toBe('7,000');
    page.review();
    expect([page.step, page.error]).toEqual(['edit', 'You have not changed anything.']);
    page.type(field('incomeAmount'), 'abc');
    page.review();
    expect(page.error).toBe('Check the fields marked in red.');
    expect(page.errorOf(field('incomeAmount'))).toBeTruthy();
    page.type(field('incomeAmount'), '15000');
    expect([page.error, page.errorOf(field('incomeAmount'))]).toEqual([null, null]);
  });

  it('never answers the yes/no questions for the person', async () => {
    await open(state({ profile: null }));
    page.edit();
    expect([page.draft.internationalTransfers, page.draft.depositMethods]).toEqual([null, null]);
  });

  it('authorizes exactly what it sends, and only with the declaration accepted', async () => {
    flow.authorizeIfRequired.and.resolveTo({ kind: 'authorized', token: 'fake-grant' });
    service.update.and.returnValue(of(change()));
    await toConfirm();
    expect(page.changes.map(c => c.field.key)).toEqual(['incomeAmount']);
    page.accepted = false;
    await page.confirm();
    expect(flow.authorizeIfRequired).not.toHaveBeenCalled();
    page.accepted = true;
    await page.confirm();
    const [action, payload] = flow.authorizeIfRequired.calls.mostRecent().args;
    const [update, authorization] = service.update.calls.mostRecent().args;
    expect(action).toBe('UPDATE_TRANSACTION_PROFILE');
    expect(payload).toEqual({ ...PROFILE, incomeAmount: 15000 });
    expect(update.values as Record<string, unknown>).toEqual(payload);
    expect(authorization).toEqual({ kind: 'PIN', token: 'fake-grant' });
    expect([page.step, page.sending]).toEqual(['done', false]);
  });

  it('shows in the summary the names of the lists, before and after', async () => {
    await open();
    page.edit();
    page.toggle(field('accountReasons'), 'CREDIT');
    page.choose(field('incomePeriod'), 'MONTHLY');
    page.review();
    expect(page.changes.map(c => [c.field.key, c.previousNames, c.currentNames])).toEqual([
      ['accountReasons', [], ['Ahorro', 'Crédito']], ['incomePeriod', ['Quincenal'], ['Mensual']]
    ]);
  });

  it('asks for the activity, which brings its sector; only the latest search counts', async () => {
    const first = new Subject<EconomicActivity[]>();
    const dairy = { key: '0111', name: 'Cría', sectorKey: 'S1', sectorName: 'Ganadería' };
    service.activities.and.returnValues(first, of([dairy]));
    await open(state({ asksActivity: true }));
    expect(page.incomplete).toBeTrue();
    page.edit();
    page.review();
    expect(page.errorOf(field('economicActivity'))).toBeTruthy();
    page.openActivities();
    await page.loadActivities();
    first.next([]);
    first.complete();
    await Promise.resolve();
    expect([page.searchStatus, page.activities.length]).toEqual(['ready', 1]);
    page.pickActivity(dairy);
    expect([page.step, page.draft.economicActivity, page.draft.activitySector, page.sectorName]).toEqual(['edit', '0111', 'S1', 'Ganadería']);
    page.review();
    expect(page.changes.map(c => c.currentNames)).toEqual([['Ganadería'], ['Cría']]);
  });

  it('uses a code when the institution does not use the PIN', async () => {
    flow.requestOtpToken.and.resolveTo('fake-code-grant');
    service.update.and.returnValue(of(change({ status: 'PENDING_REVIEW' })));
    await toConfirm(state({ authentication: 'CODE' }));
    await page.confirm();
    expect(service.update.calls.mostRecent().args[1]).toEqual({ kind: 'CODE', token: 'fake-code-grant' });
    expect(page.result?.status).toBe('PENDING_REVIEW');
  });

  it('sends nothing when the person cancels the authorization', async () => {
    flow.authorizeIfRequired.and.resolveTo({ kind: 'stopped', leaving: false });
    await toConfirm();
    await page.confirm();
    expect(service.update).not.toHaveBeenCalled();
    expect([page.step, page.sending, page.error]).toEqual(['confirm', false, null]);
  });

  it('a retry keeps the same request; another value is another request', async () => {
    flow.authorizeIfRequired.and.resolveTo({ kind: 'authorized', token: 'fake-grant' });
    service.update.and.returnValue(throwError(() => ({ status: 504 })));
    await toConfirm();
    await page.confirm();
    expect(page.error).toBe('We could not confirm the update. Try again: it will not be applied twice.');
    await page.confirm();
    page.type(field('incomeAmount'), '16000');
    await page.confirm();
    const ids = service.update.calls.allArgs().map(args => args[0].requestId);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('back returns one step, and waits while sending', async () => {
    await toConfirm();
    page.sending = true;
    page.back();
    expect(page.step).toBe('confirm');
    page.sending = false;
    page.back();
    expect(page.step).toBe('edit');
    expect(page.typed.incomeAmount).toBe('15,000');
    page.back();
    expect(page.step).toBe('view');
    page.back();
    expect(nav.navigateBack).toHaveBeenCalledOnceWith('/settings');
  });

  it('loads the history by pages without repeating', async () => {
    await open();
    service.history.and.returnValues(
      of({ items: [change({ folio: 'B' })], received: 20, hasMore: true }),
      of({ items: [change({ folio: 'B' }), change({ folio: 'A' })], received: 2, hasMore: false })
    );
    page.openHistory();
    await Promise.resolve();
    await Promise.resolve();
    await page.loadHistory();
    expect(service.history.calls.allArgs()).toEqual([[0], [20]]);
    expect(page.history.map(c => c.folio)).toEqual(['B', 'A']);
    expect(page.hasMore).toBeFalse();
  });
});
