/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { ComponentFixture} from '@angular/core/testing';
import { TestBed, fakeAsync, tick, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular/lazy';

import { OfficesPage, mapLayout } from './offices.page';

describe('OfficesPage', () => {
  let component: OfficesPage;
  let fixture: ComponentFixture<OfficesPage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ OfficesPage ],
      imports: [IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(OfficesPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('OfficesPage.escapeHtml (nombre de sucursal dentro del pin)', () => {
  it('escapa marcado y comillas', () => {
    expect(OfficesPage.escapeHtml('<img src=x onerror="alert(1)">')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(OfficesPage.escapeHtml("Col. O'Higgins & Cía")).toBe('Col. O&#39;Higgins &amp; Cía');
  });

  it('texto normal sin cambios', () => {
    expect(OfficesPage.escapeHtml('Col. Lindavista')).toBe('Col. Lindavista');
  });
});

describe('OfficesPage: map rail and bottom bar (mapLayout)', () => {
  // 800px screen, hero bottom at y=80, bar top at y=720 (64px bar + 16px safe area).
  it('rests the floating button 16px above the panel and the controls 12px above it', () => {
    const l = mapLayout(440, 80, 800, 720);
    expect(l.panelHeight).toBe(360);
    // The bar draws its button 16px above itself (y=704); lifting it 280px puts its bottom at y=424 (panel − 16).
    expect(l.fabLift).toBe(280);
    // 360 panel + 16 gap + 56 button + 12 gap.
    expect(l.controlsBottom).toBe(444);
    expect(l.showZoom).toBeTrue();
    expect(l.showLocate).toBeTrue();
  });

  it('drops the zoom pill first when the visible map is short (large system font)', () => {
    // Map between y=80 and y=300: 220px − 16 − 68 − 12 = 124px of room: locate fits (44), zoom does not (144).
    const l = mapLayout(300, 80, 800, 720);
    expect(l.showLocate).toBeTrue();
    expect(l.showZoom).toBeFalse();
  });

  it('drops every control rather than overlapping the hero', () => {
    const l = mapLayout(180, 80, 800, 720);
    expect(l.showLocate).toBeFalse();
    expect(l.showZoom).toBeFalse();
  });

  it('/help/offices (no bar): no lift, controls right above the panel', () => {
    const l = mapLayout(440, 80, 800, null);
    expect(l.fabLift).toBe(0);
    expect(l.controlsBottom).toBe(376);
    expect(l.showZoom).toBeTrue();
  });
});

describe('OfficesPage: panel and bar state', () => {
  type Internals = {
    barScrolling: boolean; panelCollapsed: boolean; state: string; branches: unknown[];
    setBarScrolling: (m: boolean) => void; pulseBarScrolling: () => void; togglePanel: (c?: boolean) => void;
  };
  const build = (fromMenu: boolean) => {
    const page = Object.create(OfficesPage.prototype) as OfficesPage;
    Object.defineProperty(page, 'fromMenu', { value: fromMenu });
    (page as unknown as { cdr: unknown }).cdr = { markForCheck: () => undefined };
    const p = page as unknown as Internals;
    p.barScrolling = false;
    p.panelCollapsed = false;
    p.state = 'ready';
    p.branches = [{ id: 'a' }];
    return p;
  };

  it('turns the bar translucent while the map moves', () => {
    const page = build(true);
    page.setBarScrolling(true);
    expect(page.barScrolling).toBeTrue();
    page.setBarScrolling(false);
    expect(page.barScrolling).toBeFalse();
  });

  it('a pause in the cards scroll ends the translucent state', fakeAsync(() => {
    const page = build(true);
    page.pulseBarScrolling();
    expect(page.barScrolling).toBeTrue();
    tick(100);
    page.pulseBarScrolling();
    tick(100);
    expect(page.barScrolling).toBeTrue();
    tick(40);
    expect(page.barScrolling).toBeFalse();
  }));

  it('/help/offices has no bar: nothing changes', () => {
    const page = build(false);
    page.setBarScrolling(true);
    expect(page.barScrolling).toBeFalse();
  });

  it('the panel collapses and expands only when it lists branches', fakeAsync(() => {
    const page = build(true);
    page.togglePanel();
    expect(page.panelCollapsed).toBeTrue();
    page.togglePanel();
    expect(page.panelCollapsed).toBeFalse();
    page.state = 'locating';
    page.togglePanel(true);
    expect(page.panelCollapsed).toBeFalse();
    tick(400);
  }));
});
