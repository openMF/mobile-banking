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

import { MovementsPage, MOVEMENTS_ROLE_SEARCH } from './movements.page';

describe('MovementsPage', () => {
  let component: MovementsPage;
  let fixture: ComponentFixture<MovementsPage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ MovementsPage ],
      imports: [IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(MovementsPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('MovementsPage: bottom bar', () => {
  it('Search closes Movimientos with the role the Dashboard uses to open its search', () => {
    const page = Object.create(MovementsPage.prototype) as MovementsPage;
    const modal = jasmine.createSpyObj('ModalController', ['dismiss']);
    (page as unknown as { modalController: unknown }).modalController = modal;
    page.openSearch();
    expect(modal.dismiss).toHaveBeenCalledWith(null, MOVEMENTS_ROLE_SEARCH);
  });
});
