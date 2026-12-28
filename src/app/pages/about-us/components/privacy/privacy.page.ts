/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, ChangeDetectionStrategy, ChangeDetectorRef, ViewChild, inject } from '@angular/core';
import { IonContent } from '@ionic/angular/lazy';
import { BRAND } from '@core/brand/brand';
import { type LegalSection, LegalTextService } from '@core/legal/legal-text.service';

@Component({
    selector: 'app-privacy',
    templateUrl: './privacy.page.html',
    styleUrls: ['./privacy.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class PrivacyPage {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  @ViewChild(IonContent) content: IonContent;

  /** Parts of the institution's privacy notice, for the text and its contents list. */
  public sections: LegalSection[] = [];

  /** Language of the text, for screen readers and hyphenation. */
  public lang: string | null = null;

  /** The institution has not provided its privacy notice. */
  public unavailable = false;

  /** Reading progress 0–1 for the bar at the top. */
  public progress = 0;

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly legal = inject(LegalTextService);

  /** Every time, and not once: Ionic keeps the page, and the language can change in Settings meanwhile. */
  async ionViewWillEnter() {
    const notice = await this.legal.privacy();
    this.sections = notice?.sections ?? [];
    this.lang = notice?.lang ?? null;
    this.unavailable = !notice;
    this.cdr.markForCheck();
  }

  async onScroll(event: any) {
    const el = await this.content.getScrollElement();
    const max = el.scrollHeight - el.clientHeight;
    const next = max > 0 ? Math.min(1, Math.max(0, event.detail.scrollTop / max)) : 0;
    if (Math.abs(next - this.progress) > 0.005) {
      this.progress = next;
      this.cdr.markForCheck();
    }
  }

  async jumpTo(id: string) {
    const target = document.getElementById(id);
    if (!target) {
      return;
    }
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    await this.content.scrollToPoint(0, Math.max(0, target.offsetTop - 16), reduce ? 0 : 500);
    // Move focus to the section for keyboard and screen-reader users.
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  toTop() {
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.content.scrollToTop(reduce ? 0 : 500);
  }
}
