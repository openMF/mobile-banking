/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { ComponentFixture} from '@angular/core/testing';
import { TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular/lazy';

import { MenuComponent } from './menu.component';

describe('MenuComponent', () => {
  let component: MenuComponent;
  let fixture: ComponentFixture<MenuComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ MenuComponent ],
      imports: [IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(MenuComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('MenuComponent: items', () => {
  const build = () => new MenuComponent({} as any, {} as any, {} as any, { events: { pipe: () => ({ subscribe: () => ({ unsubscribe: () => undefined }) }) }, url: '/' } as any, {} as any, { markForCheck: () => undefined } as any);

  it('the side menu has no "Compartir" (Share) item (removed 12-dic-2026)', () => {
    const items = build().groups.flatMap(g => g.items);
    expect(items.map(i => i.title)).not.toContain('Share');
    expect(items.some(i => !i.url)).toBeFalse();
  });

  it('keeps the remaining entries in order', () => {
    const titles = build().groups.flatMap(g => g.items.map(i => i.title));
    expect(titles).toEqual(['Home', 'Transfers', 'Settings', 'Offices', 'About Us', 'Help']);
  });
});
