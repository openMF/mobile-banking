/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { LanguageService } from '@services/language/language.service';
import { ActivityService } from '@services/activity/activity.service';
import { ACTIVITY_FILTERS, ActivityPage, toActivityPage } from '@services/activity/activity-feed';
import { NotificationsPage } from './notifications.page';

const page = (ids: number[], total = ids.length): ActivityPage => toActivityPage({
  totalFilteredRecords: total,
  pageItems: ids.map(id => ({ id, type: 'LOGIN', outcome: 'SUCCESS', occurredAt: '2026-12-23T10:00:00', ipAddress: null, details: {} }))
});

describe('NotificationsPage (Actividad)', () => {
  let activity: jasmine.SpyObj<ActivityService>;
  let router: jasmine.SpyObj<Router>;
  let view: NotificationsPage;

  const ids = () => view.days.flatMap(d => d.items.map(i => i.id));
  const event = () => {
    const complete = jasmine.createSpy('complete');
    return { complete, ev: { target: { complete } } as unknown as Event };
  };

  beforeEach(() => {
    activity = jasmine.createSpyObj('ActivityService', ['list']);
    activity.list.and.returnValue(of(page([3, 2, 1])));
    router = jasmine.createSpyObj('Router', ['navigate']);
    TestBed.configureTestingModule({
      declarations: [NotificationsPage],
      providers: [{ provide: ActivityService, useValue: activity }, { provide: Router, useValue: router },
        { provide: LanguageService, useValue: { current: 'es' } }]
    }).overrideComponent(NotificationsPage, { set: { template: '', styleUrls: [] } });
    view = TestBed.createComponent(NotificationsPage).componentInstance;
  });

  it('loads the activity of the person', async () => {
    await view.load();
    expect(view.state).toBe('ready');
    expect(ids()).toEqual([3, 2, 1]);
    expect(view.hasMore).toBeFalse();
  });

  it('shows the error inside the page and recovers on retry', async () => {
    activity.list.and.returnValue(throwError(() => ({ status: 500 })));
    await view.load();
    expect(view.state).toBe('error');
    activity.list.and.returnValue(of(page([1])));
    await view.load();
    expect(view.state).toBe('ready');
  });

  it('adds the next page without repeating entries, until the end', async () => {
    activity.list.and.returnValue(of(page([5, 4, 3], 5)));
    await view.load();
    expect(view.hasMore).toBeTrue();
    activity.list.and.returnValue(of(page([3, 2], 5)));
    const { ev, complete } = event();
    await view.loadMore(ev);
    expect(activity.list.calls.mostRecent().args).toEqual([[], 3]);
    expect(ids()).toEqual([5, 4, 3, 2]);
    expect(view.hasMore).toBeFalse();
    expect(complete).toHaveBeenCalled();
  });

  it('keeps the list when the next page fails and lets the person try again', async () => {
    activity.list.and.returnValue(of(page([5, 4], 4)));
    await view.load();
    activity.list.and.returnValue(throwError(() => ({ status: 0 })));
    await view.loadMore();
    expect(view.moreFailed).toBeTrue();
    expect(ids()).toEqual([5, 4]);
    activity.list.and.returnValue(of(page([3, 2], 4)));
    await view.loadMore();
    expect(view.moreFailed).toBeFalse();
    expect(ids()).toEqual([5, 4, 3, 2]);
  });

  it('asks the server for the types of the filter; the same filter again does nothing', async () => {
    await view.load();
    const transfers = ACTIVITY_FILTERS.find(f => f.id === 'transfers')!;
    view.select(transfers);
    expect(activity.list.calls.mostRecent().args).toEqual([['TRANSFER_CONFIRMED'], 0]);
    const calls = activity.list.calls.count();
    view.select(transfers);
    expect(activity.list.calls.count()).toBe(calls);
  });

  it('with the panel stuck, the new list starts under it; otherwise the page does not move', () => {
    const at = (top: number) => ({ nativeElement: { getBoundingClientRect: () => ({ top }) } }) as never;
    const scrollByPoint = jasmine.createSpy('scrollByPoint');
    view.content = { scrollByPoint } as never;
    view.filtersStart = at(200);
    view.filtersBar = at(200);
    view.select(ACTIVITY_FILTERS[1]);
    expect(scrollByPoint).not.toHaveBeenCalled();
    view.filtersStart = at(-500);
    view.filtersBar = at(0);
    view.select(ACTIVITY_FILTERS[2]);
    expect(scrollByPoint).toHaveBeenCalledOnceWith(0, -498, 0);
  });

  it('ignores the late answer of a previous filter', async () => {
    const slow = new Subject<ActivityPage>();
    activity.list.and.returnValue(slow);
    const first = view.load();
    activity.list.and.returnValue(of(page([9])));
    view.select(ACTIVITY_FILTERS[1]);
    await Promise.resolve();
    slow.next(page([1]));
    await first;
    expect(ids()).toEqual([9]);
  });

  it('pull to refresh keeps the previous entries if it fails', async () => {
    await view.load();
    activity.list.and.returnValue(throwError(() => ({ status: 504 })));
    const { ev, complete } = event();
    await view.refresh(ev);
    expect(view.state).toBe('ready');
    expect(view.refreshFailed).toBeTrue();
    expect(ids()).toEqual([3, 2, 1]);
    expect(complete).toHaveBeenCalled();
  });

  it('forgets the activity on leaving the page', async () => {
    await view.load();
    view.ionViewDidLeave();
    expect(view.days).toEqual([]);
    expect(view.state).toBe('loading');
  });

  it('opens one detail at a time', async () => {
    await view.load();
    const [a, b] = view.days[0].items;
    view.toggle(a);
    view.toggle(b);
    expect(view.openId).toBe(b.id);
    view.toggle(b);
    expect(view.openId).toBeNull();
  });

  it('writes the day in Spanish order and adds the year only when it is another one', () => {
    const day = (date: Date) => ({ key: '', date, items: [] });
    expect(view.dayFormat(day(new Date()))).toBe("EEEE d 'de' MMMM");
    expect(view.dayFormat(day(new Date(2020, 1, 1)))).toBe("EEEE d 'de' MMMM 'de' y");
  });

  it('opens a chat by its folio', () => {
    view.openChat({ folio: 'CHAT-20261224-7K3M9Q' } as never);
    expect(router.navigate).toHaveBeenCalledWith(['/help/chat'], { queryParams: { folio: 'CHAT-20261224-7K3M9Q' } });
  });

  it('leads to change the password and to the help', () => {
    view.changePassword();
    view.contactUs();
    expect(router.navigate.calls.allArgs()).toEqual([[['/settings/change-password']], [['/help']]]);
  });
});
