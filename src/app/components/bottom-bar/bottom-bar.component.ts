/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, HostBinding, HostListener, Input, Output, inject,
  type OnDestroy
} from '@angular/core';
import { Router } from '@angular/router';
import { ModalController } from '@ionic/angular/lazy';

/** 'help': Ayuda, reached from the side menu; it has the bar but no tab of its own (none is highlighted). */
export type BottomBarTab = 'home' | 'search' | 'transfers' | 'notifications' | 'branches' | 'help';

export interface BottomBarItem {
  id: BottomBarTab;
  /** i18n key (English text, translated with the translate pipe). */
  label: string;
  /** Ionicon shown when the tab is NOT the current one; the filled variant is `icon` without "-outline". */
  icon: string;
  /** Route to open; tabs without a url emit an event instead (home → scroll to top, search → open the sheet). */
  url?: string;
}

/**
 * history.state key: Search was tapped on a page outside Home. The Dashboard opens its search sheet once the
 * accounts are loaded (the search needs them), then clears the key so Back does not open it again.
 */
export const BOTTOM_BAR_OPEN_SEARCH_STATE = 'bottomBarOpenSearch';

/** Elements that bring up the on-screen keyboard (Ionic's form controls render a native input inside). */
const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'ION-INPUT', 'ION-TEXTAREA', 'ION-SEARCHBAR']);
const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);

/** True when `el` is a field the person types into (so a keyboard signal is believable). */
export function isEditableElement(el: Element | null): boolean {
  if (!el) {
    return false;
  }
  if ((el as HTMLElement).isContentEditable) {
    return true;
  }
  if (!EDITABLE_TAGS.has(el.tagName)) {
    return false;
  }
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  return el.tagName !== 'INPUT' || !NON_TEXT_INPUTS.has(type);
}

/** Time the bar stays translucent after the scroll stops, so it does not flicker between flicks (X-like). */
export const BOTTOM_BAR_SETTLE_MS = 320;

/**
 * Bottom navigation bar with a floating Transfers button (frosted glass while the page scrolls).
 *
 * Solid surface while the page is still; translucent + blurred while `scrolling` is true, back to solid
 * BOTTOM_BAR_SETTLE_MS after it stops. The page owns the scroll: bind its ion-content scroll events to `scrolling`.
 * The host is `position: fixed`, so the page must leave room at the bottom (see `.dashboard` in dashboard.page.scss).
 * Inside a modal (Movimientos), set `inModal`: the modal closes before another page opens, so it is not left on top.
 * Pages with something pinned to the bottom (Sucursales) lift the floating button with the CSS variable
 * `--bottom-bar-fab-lift` on the host (px above its normal place).
 * The bar has z-index 20 in the page's stacking context: a page whose ion-content uses higher z-indexes
 * (absolute panels, maps) must give its ion-content `isolation: isolate`, or they paint over the bar.
 */
@Component({
  selector: 'app-bottom-bar',
  templateUrl: './bottom-bar.component.html',
  styleUrls: ['./bottom-bar.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class BottomBarComponent implements OnDestroy {
  /** Tab of the current page (gets the filled icon, the indicator and aria-current="page"). */
  @Input() active: BottomBarTab = 'home';

  /** Show the floating Transfers button above the bar. */
  @Input() showFab = true;

  /** The bar lives in a modal: close it (role 'navigate') before opening Transfers, Activity or Offices. */
  @Input() inModal = false;

  /** Tapping the active Home tab (the page scrolls back to the top). */
  @Output() homeTap = new EventEmitter<void>();

  /**
   * Tapping Search where the search lives: on Home or a Home sheet (`active === 'home'`) the page opens its search
   * sheet; on the search sheet itself (`active === 'search'`) it goes back to the top and focuses the field.
   */
  @Output() searchTap = new EventEmitter<void>();

  /** Tapping the tab of the current page (Transferir, Actividad, Sucursales): the page goes back to its top. */
  @Output() activeTabTap = new EventEmitter<BottomBarTab>();

  /** Translucent (frosted glass) state, applied to the host so bar and floating button change together. */
  @HostBinding('class.is-glass') public glass = false;

  /**
   * The on-screen keyboard is open: the bar steps aside (like ion-tab-bar) instead of riding on top of the
   * keyboard and covering what the person is typing or reading (the search results).
   * Only while a text field has the focus: without the Capacitor Keyboard plugin, Ionic guesses the keyboard from
   * window resizes and can signal it with no keyboard at all (start-up, sign-in) — that hid Home's bar.
   */
  @HostBinding('class.is-keyboard-open') public keyboardOpen = false;

  /** Last keyboard signal from Capacitor / Ionic (not trusted alone: see keyboardOpen). */
  private keyboardSignaled = false;

  private focusTimer: ReturnType<typeof setTimeout> | null = null;

  public readonly items: BottomBarItem[] = [
    { id: 'home', label: 'Home', icon: 'home-outline' },
    { id: 'search', label: 'Search', icon: 'search-outline' },
    { id: 'transfers', label: 'Transfer', icon: 'swap-horizontal-outline', url: '/transfers' },
    { id: 'notifications', label: 'Activity', icon: 'time-outline', url: '/notifications' },
    { id: 'branches', label: 'Offices', icon: 'location-outline', url: '/branches' }
  ];

  private readonly router = inject(Router);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly modalController = inject(ModalController);

  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  /** True while the page scrolls. Turning it off waits BOTTOM_BAR_SETTLE_MS before the bar is solid again. */
  @Input()
  set scrolling(value: boolean) {
    this.clearSettle();
    if (value) {
      this.glass = true;
      return;
    }
    if (!this.glass) {
      return;
    }
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.glass = false;
      // Zoneless app: the class change happens outside any template event.
      this.cdr.markForCheck();
    }, BOTTOM_BAR_SETTLE_MS);
  }

  ngOnDestroy() {
    this.clearSettle();
    if (this.focusTimer) {
      clearTimeout(this.focusTimer);
    }
  }

  /** Capacitor Keyboard plugin (keyboardWill*) or Ionic's own keyboard detection (ionKeyboardDid*). */
  @HostListener('window:keyboardWillShow')
  @HostListener('window:ionKeyboardDidShow')
  public onKeyboardShow() {
    this.keyboardSignaled = true;
    this.syncKeyboard();
  }

  @HostListener('window:keyboardWillHide')
  @HostListener('window:ionKeyboardDidHide')
  public onKeyboardHide() {
    this.keyboardSignaled = false;
    this.syncKeyboard();
  }

  /** A field gained or lost the focus: re-check (on focusout the new activeElement is only known a tick later). */
  @HostListener('document:focusin')
  @HostListener('document:focusout')
  public onFocusChange() {
    if (this.focusTimer) {
      clearTimeout(this.focusTimer);
    }
    this.focusTimer = setTimeout(() => {
      this.focusTimer = null;
      this.syncKeyboard();
    }, 0);
  }

  /** Hidden only when the keyboard was signalled AND a text field has the focus; otherwise always visible. */
  public syncKeyboard(active: Element | null = typeof document !== 'undefined' ? document.activeElement : null) {
    this.setKeyboardOpen(this.keyboardSignaled && isEditableElement(active));
  }

  public isActive(item: BottomBarItem): boolean {
    return item.id === this.active;
  }

  /** Filled icon for the current tab, outline for the rest (same convention as iOS / Material 3). */
  public iconOf(item: BottomBarItem): string {
    return this.isActive(item) ? item.icon.replace(/-outline$/, '') : item.icon;
  }

  public select(item: BottomBarItem) {
    if (item.id === 'home') {
      if (this.isActive(item)) {
        this.homeTap.emit();
      } else {
        // From a sheet (search) the sheet closes first, then Home is on screen.
        this.go('/dashboard');
      }
      return;
    }
    if (item.id === 'search') {
      if (this.active === 'home' || this.active === 'search') {
        this.searchTap.emit();
      } else {
        // Another page (Sucursales…): the search lives on Home, which has the accounts.
        this.go('/dashboard', { [BOTTOM_BAR_OPEN_SEARCH_STATE]: true });
      }
      return;
    }
    if (this.isActive(item)) {
      this.activeTabTap.emit(item.id);
    } else if (item.url) {
      this.go(item.url);
    }
  }

  public openTransfers() {
    return this.go('/transfers');
  }

  public trackById(_index: number, item: BottomBarItem) {
    return item.id;
  }

  private async go(url: string, state?: Record<string, unknown>) {
    if (this.inModal) {
      // A modal that is already closing (double tap) rejects: the navigation still goes ahead.
      await this.modalController.dismiss(undefined, 'navigate').catch(() => undefined);
    }
    return state ? this.router.navigate([url], { state }) : this.router.navigate([url]);
  }

  private setKeyboardOpen(open: boolean) {
    if (this.keyboardOpen === open) {
      return;
    }
    this.keyboardOpen = open;
    // Window events run outside template events (zoneless app).
    this.cdr.markForCheck();
  }

  private clearSettle() {
    if (this.settleTimer) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
  }
}
