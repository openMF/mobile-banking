/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import type { ComponentFixture} from '@angular/core/testing';
import { TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular/lazy';
import { TranslateModule } from '@ngx-translate/core';

import { BRAND } from '@core/brand/brand';
import type { BrandConfig } from '@core/brand/brand-config';
import { AboutUsPage } from './about-us.page';

describe('AboutUsPage', () => {
  let component: AboutUsPage;
  let fixture: ComponentFixture<AboutUsPage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ AboutUsPage ],
      imports: [IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(AboutUsPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('AboutUsPage: line under the copyright', () => {
  const lineFor = (legalNote?: string) => {
    TestBed.configureTestingModule({
      declarations: [ AboutUsPage ],
      imports: [CommonModule, IonicModule.forRoot(), TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA]
    });
    const fixture = TestBed.createComponent(AboutUsPage);
    (fixture.componentInstance as { brand: BrandConfig }).brand = { ...BRAND, legalNote };
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('.legal__note')?.textContent ?? null;
  };

  it('is shown when the brand defines it', () => {
    expect(lineFor('Gobierno de ejemplo')).toBe('Gobierno de ejemplo');
  });

  it('is not shown when the brand does not', () => {
    expect(lineFor()).toBeNull();
  });
});
