/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular/lazy';
import { Storage } from '@ionic/storage-angular';
import { firstValueFrom } from 'rxjs';
import { BRAND } from '@core/brand/brand';
import { HelpersService } from '@services/helpers/helpers.service';
import { FaqService } from '@services/faq/faq.service';
import { AnswerBlock, FaqItem, MIN_SEARCH_LENGTH, answerBlocks, normalizeSearch, searchFaqs } from '@services/faq/faq-text';

/** Quiet time after the last key before a search is counted in the statistics. */
export const SEARCH_REPORT_DELAY_MS = 1200;

type LoadState = 'loading' | 'ready' | 'error';

/**
 * Ayuda: frequently asked questions published by the institution (selfservice-plugin `/self/faq`, kept per
 * tenant in m_template), search, «Was this helpful?» and the contact options (chat, call, e-mail).
 * Usage (opened questions, searches and how many results they had, feedback) is reported anonymously so the
 * catalog grows from what people really look for.
 */
@Component({
  selector: 'app-help',
  templateUrl: './help.page.html',
  styleUrls: ['./help.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class HelpPage implements OnInit, OnDestroy {

  @ViewChild(IonContent) content?: IonContent;

  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  public state: LoadState = 'loading';

  public items: FaqItem[] = [];

  /** Questions shown for the current search (all of them when the search is empty). */
  public results: FaqItem[] = [];

  public query = '';

  /** Key of the open question (one at a time keeps the list easy to scan). */
  public openKey: string | null = null;

  /** «Was this helpful?» already answered in this visit, per question key. */
  public feedback: Record<string, 'yes' | 'no'> = {};

  /** The page is scrolling: the bottom bar turns translucent (frosted glass). */
  public barScrolling = false;

  public readonly skeleton = Array.from({ length: 5 });

  private readonly faqService = inject(FaqService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly router = inject(Router);

  private readonly storage = inject(Storage);

  private readonly helpersService = inject(HelpersService);

  private readonly blocksCache = new Map<string, AnswerBlock[]>();

  private readonly viewed = new Set<string>();

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  private lastReported = '';

  ngOnInit() {
    this.load();
  }

  ngOnDestroy() {
    this.clearSearchTimer();
  }

  public get searching(): boolean {
    return normalizeSearch(this.query).length >= MIN_SEARCH_LENGTH;
  }

  public async load() {
    this.state = 'loading';
    this.cdr.markForCheck();
    try {
      this.items = await firstValueFrom(this.faqService.list());
      this.results = searchFaqs(this.items, this.query);
      this.state = 'ready';
    } catch {
      this.state = 'error';
    }
    this.cdr.markForCheck();
  }

  public onSearch(value: string | null | undefined) {
    this.query = value ?? '';
    this.results = searchFaqs(this.items, this.query);
    // A single match opens by itself: the answer is what the person came for.
    this.openKey = this.searching && this.results.length === 1 ? this.results[0].key : null;
    if (this.openKey) {
      this.markViewed(this.openKey);
    }
    this.scheduleSearchReport();
    this.cdr.markForCheck();
  }

  public clearSearch() {
    this.onSearch('');
  }

  public toggle(item: FaqItem) {
    this.openKey = this.openKey === item.key ? null : item.key;
    if (this.openKey) {
      this.markViewed(item.key);
    }
    this.cdr.markForCheck();
  }

  public isOpen(item: FaqItem): boolean {
    return this.openKey === item.key;
  }

  public blocks(item: FaqItem): AnswerBlock[] {
    let blocks = this.blocksCache.get(item.key);
    if (!blocks) {
      blocks = answerBlocks(item.answer);
      this.blocksCache.set(item.key, blocks);
    }
    return blocks;
  }

  public rate(item: FaqItem, helpful: boolean) {
    if (this.feedback[item.key]) {
      return;
    }
    this.feedback = { ...this.feedback, [item.key]: helpful ? 'yes' : 'no' };
    this.faqService.track({ type: helpful ? 'HELPFUL' : 'NOT_HELPFUL', key: item.key });
    this.cdr.markForCheck();
  }

  public trackByKey(_index: number, item: FaqItem) {
    return item.key;
  }

  public scrollToTop() {
    this.content?.scrollToTop(400);
  }

  /** An AI assistant answers first and hands over to a person. */
  public openChat() {
    this.router.navigate(['/help/chat']);
  }

  public async callToOffice() {
    const globals = await this.storage.get('globals');
    const phone = globals?.officePhoneNumber?.description;
    if (!phone) {
      await this.helpersService.showErrorMessage();
      return;
    }
    window.location.href = `tel:${String(phone).replace(/[^\d+]/g, '')}`;
  }

  /** Choose the area, write and get a folio. */
  public writeToSupport() {
    this.router.navigate(['/help/contact']);
  }

  private markViewed(key: string) {
    // One view per question and visit: reopening it is not a new need.
    if (this.viewed.has(key)) {
      return;
    }
    this.viewed.add(key);
    this.faqService.track({ type: 'VIEW', key });
  }

  /** Counts the search once the person stops typing, once per different phrase. */
  private scheduleSearchReport() {
    this.clearSearchTimer();
    const phrase = normalizeSearch(this.query);
    if (phrase.length < MIN_SEARCH_LENGTH + 1 || phrase === this.lastReported || this.state !== 'ready') {
      return;
    }
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      this.lastReported = phrase;
      this.faqService.track({ type: 'SEARCH', query: this.query, resultCount: this.results.length });
    }, SEARCH_REPORT_DELAY_MS);
  }

  private clearSearchTimer() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
  }
}
