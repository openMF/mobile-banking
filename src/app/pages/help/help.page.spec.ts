/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Storage } from '@ionic/storage-angular';
import { of, throwError } from 'rxjs';
import { HelpersService } from '@services/helpers/helpers.service';
import { FaqService } from '@services/faq/faq.service';
import type { FaqItem } from '@services/faq/faq-text';
import { HelpPage, SEARCH_REPORT_DELAY_MS } from './help.page';

describe('HelpPage', () => {
  const items: FaqItem[] = [
    { key: 'MOBILE_1', number: 1, question: '¿Cómo descargo la app?', answer: 'Desde Google Play.' },
    { key: 'MOBILE_2', number: 2, question: '¿Puedo pagar con código QR?', answer: 'Sí:\n• Código QR\n• CLABE' },
    { key: 'MOBILE_3', number: 3, question: '¿Es seguro?', answer: 'Usamos verificación en dos pasos.' }
  ];

  let faq: jasmine.SpyObj<FaqService>;
  let storage: jasmine.SpyObj<Storage>;
  let helpers: jasmine.SpyObj<HelpersService>;
  let router: jasmine.SpyObj<Router>;

  /** The page with an empty template (logic only); ngOnInit is not run, each test calls load(). */
  function create(): HelpPage {
    return TestBed.createComponent(HelpPage).componentInstance;
  }

  beforeEach(() => {
    faq = jasmine.createSpyObj('FaqService', ['list', 'track']);
    faq.list.and.returnValue(of(items));
    storage = jasmine.createSpyObj('Storage', ['get']);
    helpers = jasmine.createSpyObj('HelpersService', ['showErrorMessage']);
    helpers.showErrorMessage.and.returnValue(Promise.resolve());
    router = jasmine.createSpyObj('Router', ['navigate']);
    TestBed.configureTestingModule({
      declarations: [HelpPage],
      providers: [
        { provide: FaqService, useValue: faq },
        { provide: Router, useValue: router },
        { provide: Storage, useValue: storage },
        { provide: HelpersService, useValue: helpers }
      ]
    }).overrideComponent(HelpPage, { set: { template: '', styleUrls: [] } });
  });

  it('loads the questions published by the institution', async () => {
    const page = create();
    await page.load();
    expect(page.state).toBe('ready');
    expect(page.results.length).toBe(3);
  });

  it('shows the error state (session kept) when the questions cannot be loaded, and retries', async () => {
    faq.list.and.returnValue(throwError(() => ({ status: 500 })));
    const page = create();
    await page.load();
    expect(page.state).toBe('error');
    faq.list.and.returnValue(of(items));
    await page.load();
    expect(page.state).toBe('ready');
  });

  it('filters while typing and opens the only match', async () => {
    const page = create();
    await page.load();
    page.onSearch('codigo qr');
    expect(page.searching).toBeTrue();
    expect(page.results.map(i => i.key)).toEqual(['MOBILE_2']);
    expect(page.openKey).toBe('MOBILE_2');
    expect(faq.track).toHaveBeenCalledWith({ type: 'VIEW', key: 'MOBILE_2' });
    page.clearSearch();
    expect(page.results.length).toBe(3);
    expect(page.openKey).toBeNull();
  });

  it('counts a view once per question and visit', async () => {
    const page = create();
    await page.load();
    page.toggle(items[0]);
    page.toggle(items[0]);
    page.toggle(items[0]);
    expect(faq.track.calls.allArgs()).toEqual([[{ type: 'VIEW', key: 'MOBILE_1' }]]);
    expect(page.isOpen(items[0])).toBeTrue();
  });

  it('keeps one question open at a time', async () => {
    const page = create();
    await page.load();
    page.toggle(items[0]);
    page.toggle(items[1]);
    expect(page.isOpen(items[0])).toBeFalse();
    expect(page.isOpen(items[1])).toBeTrue();
  });

  it('splits answers into paragraphs and lists', async () => {
    const page = create();
    await page.load();
    expect(page.blocks(items[1])).toEqual([
      { kind: 'p', text: 'Sí:' },
      { kind: 'ul', items: ['Código QR', 'CLABE'] }
    ]);
  });

  it('records «Was this helpful?» only once per question', async () => {
    const page = create();
    await page.load();
    page.rate(items[2], false);
    page.rate(items[2], true);
    expect(page.feedback.MOBILE_3).toBe('no');
    expect(faq.track.calls.allArgs()).toEqual([[{ type: 'NOT_HELPFUL', key: 'MOBILE_3' }]]);
  });

  it('reports a search when the person stops typing, once per phrase, with its number of results', fakeAsync(() => {
    const page = create();
    page.load();
    flushMicrotasks();
    page.onSearch('cre');
    tick(500);
    page.onSearch('credito');
    tick(SEARCH_REPORT_DELAY_MS);
    expect(faq.track).toHaveBeenCalledOnceWith({ type: 'SEARCH', query: 'credito', resultCount: 0 });
    page.onSearch('crédito');
    tick(SEARCH_REPORT_DELAY_MS);
    expect(faq.track).toHaveBeenCalledTimes(1);
    page.ngOnDestroy();
  }));

  it('does not report searches of two letters or less', fakeAsync(() => {
    const page = create();
    page.load();
    flushMicrotasks();
    page.onSearch('qr');
    tick(SEARCH_REPORT_DELAY_MS);
    expect(faq.track.calls.allArgs().filter(a => a[0].type === 'SEARCH')).toEqual([]);
  }));

  it('opens «Escríbenos»', () => {
    create().writeToSupport();
    expect(router.navigate).toHaveBeenCalledWith(['/help/contact']);
  });

  it('opens the chat and warns when there is no phone to call', async () => {
    const page = create();
    page.openChat();
    expect(router.navigate).toHaveBeenCalledWith(['/help/chat']);
    storage.get.and.returnValue(Promise.resolve(null));
    await page.callToOffice();
    expect(helpers.showErrorMessage).toHaveBeenCalled();
  });
});
