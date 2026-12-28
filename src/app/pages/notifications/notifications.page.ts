/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular/lazy';
import { firstValueFrom } from 'rxjs';
import { BRAND } from '@core/brand/brand';
import { LanguageService } from '@services/language/language.service';
import { ActivityService } from '@services/activity/activity.service';
import {
  ACTIVITY_DEFAULT_CURRENCY, ACTIVITY_FILTERS, ActivityDay, ActivityFilter, ActivityItem, groupByDay, mergeActivity, relativeDay
} from '@services/activity/activity-feed';

type LoadState = 'loading' | 'ready' | 'error';

/** Part of the events of ion-refresher and ion-infinite-scroll that this page uses. */
type CompletableEvent = Event & { target: { complete?: () => unknown } | null };

/**
 * Actividad (route `/notifications`, tab «Actividad»): sign-ins, transfers, beneficiaries and security changes of the
 * signed-in user, so that a use they do not recognise is easy to spot. Source: selfservice-plugin `/self/activity`.
 * Loaded again on every visit and forgotten on leaving: nothing of it is kept on the phone.
 */
@Component({
  selector: 'app-notifications',
  templateUrl: './notifications.page.html',
  styleUrls: ['./notifications.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class NotificationsPage implements OnDestroy {

  @ViewChild(IonContent) content?: IonContent;

  /** Where the filter panel sits before it sticks to the top. */
  @ViewChild('filtersStart') filtersStart?: ElementRef<HTMLElement>;

  @ViewChild('filtersBar') filtersBar?: ElementRef<HTMLElement>;

  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  public readonly filters = ACTIVITY_FILTERS;

  public readonly defaultCurrency = ACTIVITY_DEFAULT_CURRENCY;

  public readonly skeleton = Array.from({ length: 6 });

  public filter: ActivityFilter = ACTIVITY_FILTERS[0];

  public state: LoadState = 'loading';

  public days: ActivityDay[] = [];

  /** Entry whose detail is open (one at a time keeps the list easy to scan). */
  public openId: number | null = null;

  /** There are older entries on the server. */
  public hasMore = false;

  /** The next page failed: the list stays and offers to try again. */
  public moreFailed = false;

  public loadingMore = false;

  /** Pull to refresh failed: the entries on screen are the previous ones. */
  public refreshFailed = false;

  /** The page is scrolling: the bottom bar turns translucent (frosted glass). */
  public barScrolling = false;

  /** The filter panel is stuck at the top of the screen (solid background over the list). */
  public filtersStuck = false;

  private readonly activity = inject(ActivityService);

  private readonly language = inject(LanguageService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly router = inject(Router);

  private stickObserver: IntersectionObserver | null = null;

  private items: ActivityItem[] = [];

  private offset = 0;

  /** Only the answer to the latest request is used (fast changes of filter, leaving the page). */
  private request = 0;

  ionViewWillEnter() {
    this.load();
  }

  ionViewDidEnter() {
    this.watchFilters();
  }

  ionViewDidLeave() {
    this.unwatchFilters();
    this.request++;
    this.setItems([]);
    this.state = 'loading';
    this.cdr.markForCheck();
  }

  ngOnDestroy() {
    this.unwatchFilters();
  }

  /** First page of the current filter. */
  public async load() {
    this.state = 'loading';
    this.setItems([]);
    this.cdr.markForCheck();
    if (!await this.loadFirstPage()) {
      this.state = 'error';
      this.cdr.markForCheck();
    }
  }

  /** Pull to refresh: the list stays on screen while the new one arrives. */
  public async refresh(event: Event) {
    if (this.state !== 'ready') {
      await this.load();
    } else if (!await this.loadFirstPage()) {
      this.refreshFailed = true;
      this.cdr.markForCheck();
    }
    this.complete(event);
  }

  public async loadMore(event?: Event) {
    if (this.loadingMore || !this.hasMore) {
      this.complete(event);
      return;
    }
    const request = this.request;
    this.loadingMore = true;
    this.moreFailed = false;
    this.cdr.markForCheck();
    try {
      const page = await firstValueFrom(this.activity.list(this.filter.types, this.offset));
      if (request === this.request) {
        this.offset += page.received;
        this.hasMore = page.received > 0 && this.offset < page.total;
        this.setItems(mergeActivity(this.items, page.items));
      }
    } catch {
      if (request === this.request) {
        this.moreFailed = true;
      }
    } finally {
      if (request === this.request) {
        this.loadingMore = false;
      }
      this.complete(event);
      this.cdr.markForCheck();
    }
  }

  public select(filter: ActivityFilter) {
    if (filter.id === this.filter.id) {
      return;
    }
    this.filter = filter;
    this.showStartOfList();
    this.load();
  }

  public showAll() {
    this.select(ACTIVITY_FILTERS[0]);
  }

  public toggle(item: ActivityItem) {
    this.openId = this.openId === item.id ? null : item.id;
    this.cdr.markForCheck();
  }

  public dayLabel(day: ActivityDay): string | null {
    return relativeDay(day.date);
  }

  /** «Miércoles 9 de diciembre» / «Wednesday, December 9»; days of another year show the year too. */
  public dayFormat(day: ActivityDay): string {
    const thisYear = day.date?.getFullYear() === new Date().getFullYear();
    if (this.language.current === 'es') {
      return `EEEE d 'de' MMMM${thisYear ? '' : " 'de' y"}`;
    }
    return `EEEE, MMMM d${thisYear ? '' : ', y'}`;
  }

  public trackByDay(_index: number, day: ActivityDay) {
    return day.key;
  }

  public trackById(_index: number, item: ActivityItem) {
    return item.id;
  }

  public trackByFilter(_index: number, filter: ActivityFilter) {
    return filter.id;
  }

  public scrollToTop() {
    this.content?.scrollToTop(400);
  }

  public changePassword() {
    this.router.navigate(['/settings/change-password']);
  }

  public contactUs() {
    this.router.navigate(['/help']);
  }

  public openChat(item: ActivityItem) {
    this.router.navigate(['/help/chat'], { queryParams: { folio: item.folio } });
  }

  /** False only when the latest request failed (an answer that no longer matters is not a failure). */
  private async loadFirstPage(): Promise<boolean> {
    const request = ++this.request;
    this.loadingMore = false;
    try {
      const page = await firstValueFrom(this.activity.list(this.filter.types, 0));
      if (request === this.request) {
        this.offset = page.received;
        this.hasMore = page.received > 0 && this.offset < page.total;
        this.moreFailed = false;
        this.refreshFailed = false;
        this.setItems(page.items);
        this.state = 'ready';
        this.cdr.markForCheck();
      }
      return true;
    } catch {
      return request !== this.request;
    }
  }

  /** With the list scrolled, the new one starts right under the panel, which does not move. */
  private showStartOfList() {
    const start = this.filtersStart?.nativeElement.getBoundingClientRect().top ?? 0;
    const bar = this.filtersBar?.nativeElement.getBoundingClientRect().top ?? 0;
    // Stuck: the panel is below the place where it would be without sticking.
    if (bar - start > 1) {
      // 2px more, so that it stays stuck (with its solid background).
      this.content?.scrollByPoint(0, start - bar + 2, 0);
    }
  }

  /** Tells when the panel sticks, without work on every scroll frame. */
  private watchFilters() {
    this.unwatchFilters();
    const start = this.filtersStart?.nativeElement;
    const bar = this.filtersBar?.nativeElement;
    if (!start || !bar || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const top = Math.round(parseFloat(getComputedStyle(bar).top) || 0);
    this.stickObserver = new IntersectionObserver(entries => {
      const { isIntersecting, boundingClientRect } = entries[entries.length - 1];
      const stuck = !isIntersecting && boundingClientRect.top <= top;
      if (stuck !== this.filtersStuck) {
        this.filtersStuck = stuck;
        this.cdr.markForCheck();
      }
    }, { rootMargin: `-${top}px 0px 0px 0px` });
    this.stickObserver.observe(start);
  }

  private unwatchFilters() {
    this.stickObserver?.disconnect();
    this.stickObserver = null;
  }

  private setItems(items: ActivityItem[]) {
    this.items = items;
    this.days = groupByDay(items);
    if (!items.some(item => item.id === this.openId)) {
      this.openId = null;
    }
  }

  private complete(event?: Event) {
    (event as CompletableEvent | undefined)?.target?.complete?.();
  }
}
