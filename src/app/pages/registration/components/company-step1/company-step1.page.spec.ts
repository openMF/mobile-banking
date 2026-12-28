/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { ClientsService } from '@services/clients/clients.service';
import { REGISTRATION_KEY } from '@services/registration/enrollment-flow.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { CompanyStep1Page } from './company-step1.page';

const TYPES = [{ id: 78, name: 'SOCIEDAD ANONIMA', position: 0 }, { id: 79, name: 'SOCIEDAD CIVIL', position: 0 }];
const PW = ['Xk9#mVq2', 'sLp7w'].join('!');
const FILLED = { companyName: 'COMERCIAL PRUEBA', rfc: 'CBI150301AB3', email: 'a@b.mx', password: PW, confirmPassword: PW };

describe('CompanyStep1Page: company type', () => {
  let clients: jasmine.SpyObj<ClientsService>;
  let store: jasmine.SpyObj<SecureStoreService>;
  let router: jasmine.SpyObj<Router>;

  const open = async (saved: unknown = null) => {
    store.get.and.resolveTo(saved as never);
    const fixture = TestBed.createComponent(CompanyStep1Page);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { page: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, fixture };
  };

  beforeEach(() => {
    clients = jasmine.createSpyObj('ClientsService', ['getCompanyTypes']);
    clients.getCompanyTypes.and.returnValue(of(TYPES));
    store = jasmine.createSpyObj('SecureStoreService', ['get', 'set']);
    store.set.and.resolveTo();
    router = jasmine.createSpyObj('Router', ['navigateByUrl']);
    router.navigateByUrl.and.resolveTo(true);
    TestBed.configureTestingModule({
      declarations: [CompanyStep1Page],
      imports: [ReactiveFormsModule, TranslateModule.forRoot()],
      providers: [
        { provide: ClientsService, useValue: clients },
        { provide: SecureStoreService, useValue: store },
        { provide: Router, useValue: router },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    // The Ionic value accessors are not loaded here: the type is set through the form.
    TestBed.overrideComponent(CompanyStep1Page, { set: { template: `
      <button *ngIf="typesState === 'error'" (click)="loadCompanyTypes()"></button>` } });
  });

  it('is required, and goes to step 2 with the company', async () => {
    const { page } = await open();
    page.form.patchValue(FILLED);
    expect(page.form.valid).toBeFalse();
    page.form.patchValue({ companyTypeId: 79 });
    expect(page.form.valid).toBeTrue();
    await page.next();
    expect(store.set).toHaveBeenCalledWith(REGISTRATION_KEY, jasmine.objectContaining({ companyTypeId: 79, legalForm: 'company' }));
    expect(router.navigateByUrl).toHaveBeenCalledWith('/registration/company/step2');
  });

  it('offers to try again when the list fails, and recovers', async () => {
    clients.getCompanyTypes.and.returnValue(throwError(() => ({ status: 0 })));
    const { page, el, fixture } = await open();
    expect(page.typesState).toBe('error');
    clients.getCompanyTypes.and.returnValue(of(TYPES));
    el.querySelector('button').click();
    await fixture.whenStable();
    expect(page.typesState).toBe('ready');
    expect(page.companyTypes).toEqual(TYPES);
  });

  it('an empty list is an error too: Fineract needs a type', async () => {
    clients.getCompanyTypes.and.returnValue(of([]));
    expect((await open()).page.typesState).toBe('error');
  });

  it('keeps the saved type, unless the institution no longer offers it', async () => {
    const saved = { ...FILLED, legalForm: 'company' };
    expect((await open({ ...saved, companyTypeId: 78 })).page.form.value.companyTypeId).toBe(78);
    expect((await open({ ...saved, companyTypeId: 5 })).page.form.value.companyTypeId).toBeNull();
  });
});
