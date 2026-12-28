/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ModalController } from '@ionic/angular/lazy';

import { BOTTOM_BAR_OPEN_SEARCH_STATE, BOTTOM_BAR_SETTLE_MS, BottomBarComponent, isEditableElement } from './bottom-bar.component';

describe('BottomBarComponent', () => {
  let router: jasmine.SpyObj<{ navigate: (commands: any[], extras?: object) => Promise<boolean> }>;
  let cdr: jasmine.SpyObj<{ markForCheck: () => void }>;
  let modal: jasmine.SpyObj<{ dismiss: (data?: unknown, role?: string) => Promise<boolean> }>;
  let bar: BottomBarComponent;

  beforeEach(() => {
    router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.resolveTo(true);
    cdr = jasmine.createSpyObj('ChangeDetectorRef', ['markForCheck']);
    modal = jasmine.createSpyObj('ModalController', ['dismiss']);
    modal.dismiss.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: ChangeDetectorRef, useValue: cdr },
        { provide: ModalController, useValue: modal }
      ]
    });
    bar = TestBed.runInInjectionContext(() => new BottomBarComponent());
  });

  afterEach(() => bar.ngOnDestroy());

  it('has Home, Search, Transfers (in the middle), Activity and Offices, in that order', () => {
    expect(bar.items.map(i => i.id)).toEqual(['home', 'search', 'transfers', 'notifications', 'branches']);
    expect(bar.items[Math.floor(bar.items.length / 2)].id).toBe('transfers');
  });

  it('is solid while the page is still', () => {
    expect(bar.glass).toBeFalse();
  });

  it('turns translucent as soon as the page scrolls and solid again after it settles', fakeAsync(() => {
    bar.scrolling = true;
    expect(bar.glass).toBeTrue();

    bar.scrolling = false;
    tick(BOTTOM_BAR_SETTLE_MS - 1);
    expect(bar.glass).toBeTrue();
    tick(1);
    expect(bar.glass).toBeFalse();
    expect(cdr.markForCheck).toHaveBeenCalled();
  }));

  it('stays translucent when a new scroll starts before it settles (no flicker between flicks)', fakeAsync(() => {
    bar.scrolling = true;
    bar.scrolling = false;
    tick(BOTTOM_BAR_SETTLE_MS / 2);
    bar.scrolling = true;
    tick(BOTTOM_BAR_SETTLE_MS * 2);
    expect(bar.glass).toBeTrue();
  }));

  it('uses the filled icon only for the current tab', () => {
    bar.active = 'home';
    expect(bar.iconOf(bar.items[0])).toBe('home');
    expect(bar.iconOf(bar.items[1])).toBe('search-outline');
  });

  it('active Home asks the page to scroll to the top instead of navigating', () => {
    const home = jasmine.createSpy('home');
    bar.homeTap.subscribe(home);
    bar.active = 'home';
    bar.select(bar.items[0]);
    expect(home).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('Search asks the page to open its search sheet', () => {
    const search = jasmine.createSpy('search');
    bar.searchTap.subscribe(search);
    bar.select(bar.items[1]);
    expect(search).toHaveBeenCalled();
  });

  it('Search on a page outside Home goes to Home and asks it to open the search', async () => {
    const search = jasmine.createSpy('search');
    bar.searchTap.subscribe(search);
    bar.active = 'branches';
    bar.select(bar.items[1]);
    await Promise.resolve();
    expect(search).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard'], { state: { [BOTTOM_BAR_OPEN_SEARCH_STATE]: true } });
  });

  it('on the search sheet, Search asks it to focus the field (no navigation)', () => {
    const search = jasmine.createSpy('search');
    bar.searchTap.subscribe(search);
    bar.active = 'search';
    bar.select(bar.items[1]);
    expect(search).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('on the search sheet, Home closes the sheet and shows Home', async () => {
    bar.active = 'search';
    bar.inModal = true;
    bar.select(bar.items[0]);
    await Promise.resolve();
    await Promise.resolve();
    expect(modal.dismiss).toHaveBeenCalledWith(undefined, 'navigate');
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('steps aside while the keyboard is open for a focused text field', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    bar.onKeyboardShow();
    expect(bar.keyboardOpen).toBeTrue();
    bar.onKeyboardHide();
    expect(bar.keyboardOpen).toBeFalse();
    input.remove();
  });

  it('stays visible on a keyboard signal with no text field focused (Home bar hidden)', () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    bar.onKeyboardShow();
    expect(bar.keyboardOpen).toBeFalse();
  });

  it('comes back when the field loses the focus, even if the «keyboard hidden» signal never arrives', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    bar.onKeyboardShow();
    expect(bar.keyboardOpen).toBeTrue();
    input.blur();
    bar.syncKeyboard();
    expect(bar.keyboardOpen).toBeFalse();
    input.remove();
  });

  it('recognises the fields that bring up the keyboard', () => {
    const el = (tag: string, type?: string) => {
      const e = document.createElement(tag);
      if (type) {
        e.setAttribute('type', type);
      }
      return e;
    };
    expect(isEditableElement(el('input'))).toBeTrue();
    expect(isEditableElement(el('input', 'search'))).toBeTrue();
    expect(isEditableElement(el('input', 'checkbox'))).toBeFalse();
    expect(isEditableElement(el('textarea'))).toBeTrue();
    expect(isEditableElement(el('ion-searchbar'))).toBeTrue();
    expect(isEditableElement(el('button'))).toBeFalse();
    expect(isEditableElement(null)).toBeFalse();
  });

  it('Transferir page: tapping Transferir again asks the page to go back to the top (no navigation)', () => {
    const tapped = jasmine.createSpy('activeTabTap');
    bar.activeTabTap.subscribe(tapped);
    bar.active = 'transfers';
    bar.select(bar.items[2]);
    expect(tapped).toHaveBeenCalledWith('transfers');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('the current tab (Offices on Sucursales) does not navigate again', () => {
    bar.active = 'branches';
    bar.select(bar.items[4]);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('Transfers, Activity and Offices open their pages', async () => {
    bar.select(bar.items[2]);
    bar.select(bar.items[3]);
    bar.select(bar.items[4]);
    await Promise.resolve();
    expect(router.navigate.calls.allArgs()).toEqual([[['/transfers']], [['/notifications']], [['/branches']]]);
    expect(modal.dismiss).not.toHaveBeenCalled();
  });

  it('the floating button opens Transfers', async () => {
    await bar.openTransfers();
    expect(router.navigate).toHaveBeenCalledWith(['/transfers']);
  });

  it('inside a modal, closes the modal first and then opens the page', async () => {
    bar.inModal = true;
    await bar.openTransfers();
    expect(modal.dismiss).toHaveBeenCalledWith(undefined, 'navigate');
    expect(modal.dismiss).toHaveBeenCalledBefore(router.navigate);
    expect(router.navigate).toHaveBeenCalledWith(['/transfers']);
  });

  it('inside a modal, still navigates if the modal was already closing', async () => {
    bar.inModal = true;
    modal.dismiss.and.rejectWith(new Error('overlay does not exist'));
    await bar.openTransfers();
    expect(router.navigate).toHaveBeenCalledWith(['/transfers']);
  });
});
