/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, NgZone, OnInit, ViewChild, inject
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular/lazy';
import { BRAND } from '@core/brand/brand';
import { type LegalTerms, LegalTextService } from '@core/legal/legal-text.service';
import { TermsConsentService } from '@services/terms/terms-consent.service';

/** Where «Aceptar» / «Cancelar» may return to (only registration screens; anything else falls back). */
const SAFE_BACK = /^\/registration(\/[\w-]+)*$/;
const DEFAULT_BACK = '/registration';

/**
 * Terms and Conditions (registration). «Aceptar» is enabled only after the user scrolls to the end of the
 * document; reaching the end is also what enables the checkbox in registration step 2 (TermsConsentService).
 */
@Component({
  selector: 'app-information-text',
  templateUrl: './information-text.page.html',
  // Same hero + sheet system as registration (tab1.page.scss) plus the document layout.
  styleUrls: ['../registration/components/tab1/tab1.page.scss', './information-text.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class InformationTextPage implements OnInit {
  /** Active institution: logo in the hero. */
  public readonly brand = BRAND;

  /** The institution's terms, with the number of clauses and the approximate reading time shown in the hero. */
  public document: LegalTerms | null = null;

  /** The institution has not provided its terms: there is nothing to read, so nothing can be accepted. */
  public unavailable = false;

  public backUrl = DEFAULT_BACK;

  /** 0–100, furthest point of the document reached. */
  public progress = 0;

  /** True once the end of the document has been reached (now or earlier in this session). */
  public readComplete = false;

  @ViewChild(IonContent, { static: true }) content?: IonContent;

  @ViewChild('endMarker', { static: true }) endMarker?: ElementRef<HTMLElement>;

  private scrollEl?: HTMLElement;

  private observer?: IntersectionObserver;

  private loading: Promise<void> = Promise.resolve();

  private readonly activatedRoute = inject(ActivatedRoute);

  private readonly navCtrl = inject(NavController);

  private readonly terms = inject(TermsConsentService);

  private readonly legal = inject(LegalTextService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly zone = inject(NgZone);

  ngOnInit() {
    const { backUrl } = this.activatedRoute.snapshot.queryParams;
    this.backUrl = typeof backUrl === 'string' && SAFE_BACK.test(backUrl) ? backUrl : DEFAULT_BACK;
    this.readComplete = this.terms.isRead;
    this.progress = this.readComplete ? 100 : 0;
  }

  /** Every time, and not once: Ionic keeps the page, and the language can change in Settings meanwhile. */
  ionViewWillEnter() {
    this.loading = this.loadDocument();
  }

  async ionViewDidEnter() {
    if (!this.content || !this.endMarker) {
      return;
    }
    // Without the text the end mark is already on screen: measuring has to wait for it.
    await this.loading;
    if (!this.document) {
      return;
    }
    this.scrollEl = await this.content.getScrollElement();
    // The end of the document counts as read when its last line is fully visible.
    if (typeof IntersectionObserver !== 'undefined') {
      this.observer?.disconnect();
      this.observer = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting)) {
          this.zone.run(() => this.markRead());
        }
      }, { root: this.scrollEl, threshold: 1 });
      this.observer.observe(this.endMarker.nativeElement);
    }
    // Measure once the page is laid out (on slower WebViews the first frame can still report no height).
    requestAnimationFrame(() => requestAnimationFrame(() => this.updateProgress()));
  }

  ionViewWillLeave() {
    this.observer?.disconnect();
    this.observer = undefined;
  }

  onScroll(): void {
    this.updateProgress();
  }

  accept(): void {
    if (!this.readComplete || !this.terms.accept()) {
      return;
    }
    this.navCtrl.navigateBack(this.backUrl, { queryParams: { accept: true } });
  }

  cancel(): void {
    this.terms.decline();
    this.navCtrl.navigateBack(this.backUrl);
  }

  private async loadDocument(): Promise<void> {
    this.document = await this.legal.terms();
    this.unavailable = !this.document;
    if (this.unavailable) {
      this.readComplete = false;
      this.progress = 0;
    }
    this.cdr.markForCheck();
  }

  private updateProgress(): void {
    const el = this.scrollEl;
    if (!el || !this.document) {
      return;
    }
    // Not laid out yet: an unmeasured page must never count as read.
    if (el.clientHeight <= 0 || el.scrollHeight <= 0) {
      return;
    }
    const max = el.scrollHeight - el.clientHeight;
    const pct = max <= 0 ? 100 : Math.min(100, Math.round((el.scrollTop / max) * 100));
    // The bar shows the furthest point reached, so scrolling back up does not "un-read" the text.
    if (pct > this.progress) {
      this.progress = pct;
      this.cdr.markForCheck();
    }
    // Fallback where IntersectionObserver is missing, and short screens where everything fits.
    if (max <= 2 || el.scrollTop >= max - 2) {
      this.markRead();
    }
  }

  private markRead(): void {
    if (this.readComplete || !this.document) {
      return;
    }
    this.readComplete = true;
    this.progress = 100;
    this.terms.markRead();
    this.cdr.markForCheck();
  }
}
