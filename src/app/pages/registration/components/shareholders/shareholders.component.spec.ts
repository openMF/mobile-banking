/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NO_ERRORS_SCHEMA } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { CompanyOwnershipService } from '@services/registration/company-ownership.service';
import { ShareholdersComponent } from './shareholders.component';

describe('ShareholdersComponent', () => {
  let fixture: ComponentFixture<ShareholdersComponent>;
  let component: ShareholdersComponent;
  let ownership: CompanyOwnershipService;

  const fill = (percentage: string, email: string) =>
    component.form.patchValue({ fullName: 'ana prueba', percentage, phone: '55 0000 0001', email });

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [ShareholdersComponent],
      imports: [CommonModule, ReactiveFormsModule, TranslateModule.forRoot()],
      // The fields are Ionic elements: their values are covered through the form.
      schemas: [NO_ERRORS_SCHEMA],
    }).overrideComponent(ShareholdersComponent, { set: { template: '' } });
    ownership = TestBed.inject(CompanyOwnershipService);
    fixture = TestBed.createComponent(ShareholdersComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('adds a shareholder and cleans what is typed', () => {
    component.add();
    expect(ownership.complete).toBeFalse();
    fill('60,5', 'ANA@example.org');
    component.save();
    expect(ownership.list).toEqual([{ fullName: 'ANA PRUEBA', percentage: 60.5, phone: '5500000001', email: 'ana@example.org' }]);
    expect(component.editing).toBeFalse();
    expect(component.isFull).withContext('39.5 % is left').toBeFalse();
  });

  it('a pasted number keeps its 10 digits', () => {
    component.add();
    component.form.get('phone').setValue('+52 55 0000 0001');
    expect(component.form.get('phone').value).toBe('5500000001');
  });

  it('does not save what is wrong', () => {
    component.add();
    component.save();
    expect(component.form.get('email').dirty).withContext('its message shows').toBeTrue();
    fill('10', 'ana@example.org');
    component.save();
    expect(ownership.list.length).toBe(0);
    expect(component.form.get('percentage').errors).toEqual({ share: true });
  });

  it('more than 100 % or a repeated e-mail is explained', () => {
    ownership.save({ fullName: 'LUIS PRUEBA', percentage: 60, phone: '5500000002', email: 'luis@example.org' });
    component.add();
    fill('41', 'ana@example.org');
    component.save();
    expect(component.conflict).toBe('share');
    fill('40', 'luis@example.org');
    expect(component.conflict).toBeNull();
    component.save();
    expect(component.conflict).toBe('email');
    component.cancel();
    expect(ownership.complete).toBeTrue();
  });

  it('comes back with the form as it was', () => {
    component.add();
    fill('30', 'ana@example.org');
    fixture.destroy();
    const again = TestBed.createComponent(ShareholdersComponent);
    again.detectChanges();
    expect(again.componentInstance.editing).toBeTrue();
    expect(again.componentInstance.form.get('percentage').value).toBe('30');
  });
});
