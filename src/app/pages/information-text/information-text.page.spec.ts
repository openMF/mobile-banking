/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { ComponentFixture} from '@angular/core/testing';
import { TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule, NavController } from '@ionic/angular/lazy';
import { ChangeDetectorRef } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { InformationTextPage } from './information-text.page';
import { LegalTextService, type LegalTerms } from '@core/legal/legal-text.service';
import { TermsConsentService } from '@services/terms/terms-consent.service';

describe('InformationTextPage', () => {
  let component: InformationTextPage;
  let fixture: ComponentFixture<InformationTextPage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ InformationTextPage ],
      imports: [IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(InformationTextPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('InformationTextPage: read to the end before accepting', () => {
  const DOCUMENT: LegalTerms = { lang: 'es', html: '<ol><li><p>Uno</p></li></ol>', clauses: 1, readingMinutes: 1 };

  const build = (backUrl?: string, terms = new TermsConsentService(), document: LegalTerms | null = DOCUMENT) => {
    const nav = jasmine.createSpyObj('NavController', ['navigateBack']);
    const route = { snapshot: { queryParams: backUrl === undefined ? {} : { backUrl } } };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: route },
        { provide: NavController, useValue: nav },
        { provide: TermsConsentService, useValue: terms },
        { provide: LegalTextService, useValue: { terms: () => Promise.resolve(document) } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } },
      ],
    });
    const page = TestBed.runInInjectionContext(() => new InformationTextPage());
    page.ngOnInit();
    page.ionViewWillEnter();
    page.document = document;
    return { page, nav, terms };
  };

  const scrollTo = (page: InformationTextPage, top: number, height = 3000, client = 800) => {
    (page as any).scrollEl = { scrollTop: top, scrollHeight: height, clientHeight: client };
    page.onScroll();
  };

  it('«Aceptar» does nothing until the end of the document is reached', () => {
    const { page, nav, terms } = build('/registration/client/tab2');
    scrollTo(page, 1000);
    expect(page.progress).toBe(45);
    expect(page.readComplete).toBeFalse();
    page.accept();
    expect(nav.navigateBack).not.toHaveBeenCalled();
    expect(terms.isRead).toBeFalse();
  });

  it('reaching the end marks the terms as read and enables «Aceptar»', () => {
    const { page, nav, terms } = build('/registration/client/tab4');
    scrollTo(page, 2200);
    expect(page.readComplete).toBeTrue();
    expect(page.progress).toBe(100);
    expect(terms.isRead).toBeTrue();
    page.accept();
    expect(nav.navigateBack).toHaveBeenCalledWith('/registration/client/tab4', { queryParams: { accept: true } });
    expect(terms.takeDecision()).toBe('accepted');
  });

  it('a page that is not laid out yet (no height) is never counted as read', () => {
    const { page, terms } = build('/registration/client/tab2');
    scrollTo(page, 0, 0, 0);
    expect(page.readComplete).toBeFalse();
    expect(page.progress).toBe(0);
    expect(terms.isRead).toBeFalse();
  });

  it('a new registration (terms reset) has to read the document again', () => {
    const terms = new TermsConsentService();
    const first = build('/registration/client/tab2', terms).page;
    scrollTo(first, 2200);
    expect(terms.isRead).toBeTrue();
    // Same registration: reopening keeps it read.
    expect(build('/registration/client/tab2', terms).page.readComplete).toBeTrue();
    // The registration landing page resets the consent when a new registration starts.
    terms.reset();
    const again = build('/registration/client/tab2', terms).page;
    expect(again.readComplete).toBeFalse();
    expect(again.progress).toBe(0);
  });

  it('progress shows the furthest point reached (scrolling back up does not lower it)', () => {
    const { page } = build('/registration/client/tab2');
    scrollTo(page, 1100);
    scrollTo(page, 200);
    expect(page.progress).toBe(50);
  });

  it('opens already read when the document was read earlier in the session', () => {
    const terms = new TermsConsentService();
    terms.markRead();
    const { page } = build('/registration/client/tab2', terms);
    expect(page.readComplete).toBeTrue();
  });

  it('nothing counts as read before the text arrives', () => {
    const { page, terms } = build('/registration/client/tab2');
    page.document = null;
    scrollTo(page, 2200);
    expect(page.readComplete).toBeFalse();
    expect(terms.isRead).toBeFalse();
  });

  it('without the institution\'s terms there is nothing to accept', async () => {
    const { page, nav, terms } = build('/registration/client/tab2', new TermsConsentService(), null);
    await (page as any).loading;
    expect(page.unavailable).toBeTrue();
    scrollTo(page, 2200);
    page.accept();
    expect(terms.isRead).toBeFalse();
    expect(nav.navigateBack).not.toHaveBeenCalled();
  });

  it('«Cancelar» returns without accepting', () => {
    const { page, nav, terms } = build('/registration/client/tab2');
    page.cancel();
    expect(nav.navigateBack).toHaveBeenCalledWith('/registration/client/tab2');
    expect(terms.takeDecision()).toBe('declined');
  });

  it('only returns to registration screens', () => {
    expect(build('https://example.com').page.backUrl).toBe('/registration');
    expect(build('/dashboard').page.backUrl).toBe('/registration');
    expect(build().page.backUrl).toBe('/registration');
    expect(build('/registration/client/tab2').page.backUrl).toBe('/registration/client/tab2');
  });

  it('reads the text again every time it opens, in case the language changed', async () => {
    const { page } = build();
    const legal = TestBed.inject(LegalTextService);
    const english: LegalTerms = { ...DOCUMENT, lang: 'en', html: '<ol><li><p>One</p></li></ol>' };
    spyOn(legal, 'terms').and.resolveTo(english);
    page.ionViewWillEnter();
    await (page as any).loading;
    expect(page.document).toEqual(english);
  });
});
