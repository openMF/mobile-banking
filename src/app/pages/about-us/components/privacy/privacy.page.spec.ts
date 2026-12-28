/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import type { ComponentFixture} from '@angular/core/testing';
import { TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular/lazy';

import { type LegalNotice, LegalTextService } from '@core/legal/legal-text.service';
import { PrivacyPage } from './privacy.page';

describe('PrivacyPage', () => {
  let component: PrivacyPage;
  let fixture: ComponentFixture<PrivacyPage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ PrivacyPage ],
      imports: [IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(PrivacyPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('PrivacyPage: language of the text', () => {
  it('reads the notice again every time it opens, in case the language changed', async () => {
    const notice = (lang: string, title: string): LegalNotice => ({ lang, sections: [{ id: 'legal-1', number: 1, title, html: '' }] });
    const legal = { privacy: jasmine.createSpy().and.returnValues(Promise.resolve(notice('es', 'Datos')), Promise.resolve(notice('en', 'Data')), Promise.resolve(null)) };
    TestBed.configureTestingModule({ providers: [
      { provide: LegalTextService, useValue: legal },
      { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } },
    ] });
    const page = TestBed.runInInjectionContext(() => new PrivacyPage());
    const open = async () => {
      await page.ionViewWillEnter();
      return [page.lang, page.sections[0]?.title, page.unavailable];
    };
    expect(await open()).toEqual(['es', 'Datos', false]);
    expect(await open()).toEqual(['en', 'Data', false]);
    expect(await open()).toEqual([null, undefined, true]);
  });
});
