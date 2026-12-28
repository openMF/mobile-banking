/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { BRAND } from '@core/brand/brand';
import * as CustomValidators from '@globals/custom.validator';
import { NEW_PASSWORD_NOT_ALLOWED, PASSWORD_POLICY_MAX_LENGTH } from '@globals/constants/validation.constants';
import { ClientsService } from '@services/clients/clients.service';
import { ValidateCompanyRfc, type CompanyStep1, type CompanyType } from '@services/registration/company-enrollment';
import { REGISTRATION_KEY } from '@services/registration/enrollment-flow.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';

/**
 * «Empresas», step 1 of 2: company name, type, RFC, e-mail and password (global policy). The username is the
 * representative's mobile number (step 2).
 * Kept in the secure store for step 2, like the people registration.
 */
@Component({
  selector: 'app-company-step1',
  templateUrl: './company-step1.page.html',
  // Same hero + sheet system as the people registration.
  styleUrls: ['../tab1/tab1.page.scss', './company-step1.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CompanyStep1Page implements OnInit, OnDestroy {
  readonly brand = BRAND;

  readonly PASSWORD_MAX_LENGTH = PASSWORD_POLICY_MAX_LENGTH;

  readonly form: UntypedFormGroup;

  companyTypes: CompanyType[] = [];

  typesState: 'loading' | 'ready' | 'error' = 'loading';

  private readonly router = inject(Router);

  private readonly secureStore = inject(SecureStoreService);

  private readonly clients = inject(ClientsService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly subs: Subscription[] = [];

  constructor() {
    const fb = inject(UntypedFormBuilder);
    this.form = fb.group({
      companyName: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(150)]],
      companyTypeId: [null, [Validators.required]],
      rfc: ['', [Validators.required, ValidateCompanyRfc]],
      email: ['', [Validators.required, CustomValidators.ValidateEmail]],
      password: ['', [Validators.required, CustomValidators.ValidatePasswordPolicy]],
      confirmPassword: ['', [Validators.required]],
    }, { validator: CustomValidators.ValidateMatch('password', 'confirmPassword') });

    this.subs.push(
      this.clean('companyName', /[^0-9A-Za-zÑñÁÉÍÓÚÜáéíóúü&.,\- ]/g, true),
      this.clean('rfc', /[^0-9A-Za-zÑñ&]/g, true),
      this.clean('password', NEW_PASSWORD_NOT_ALLOWED),
      this.clean('confirmPassword', NEW_PASSWORD_NOT_ALLOWED),
    );
  }

  ngOnInit(): void {
    this.loadCompanyTypes();
    // Coming back from step 2: show what was typed («Registrarme» clears it for a new registration).
    this.secureStore.get<CompanyStep1>(REGISTRATION_KEY).then(data => {
      if (data?.legalForm === 'company') {
        this.form.patchValue({ ...data, confirmPassword: data.password });
        this.dropUnknownType();
      }
    }).catch(() => undefined);
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  get passwordValue(): string {
    return this.form.get('password')?.value || '';
  }

  /** Company types of the institution. Without them the company cannot be registered, so the person can retry. */
  async loadCompanyTypes(): Promise<void> {
    this.typesState = 'loading';
    try {
      this.companyTypes = await firstValueFrom(this.clients.getCompanyTypes()) ?? [];
      this.typesState = this.companyTypes.length ? 'ready' : 'error';
      this.dropUnknownType();
    } catch {
      this.typesState = 'error';
    }
    this.cdr.markForCheck();
  }

  /** A type kept from before that the institution no longer offers has to be chosen again. */
  private dropUnknownType(): void {
    const control = this.form.get('companyTypeId');
    if (this.typesState === 'ready' && control.value !== null && !this.companyTypes.some(t => t.id === control.value)) {
      control.setValue(null);
    }
  }

  async next(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { companyName, companyTypeId, rfc, email, password } = this.form.value;
    const step: CompanyStep1 = { companyName, companyTypeId, rfc, email, password, legalForm: 'company' };
    await this.secureStore.set(REGISTRATION_KEY, step);
    await this.router.navigateByUrl('/registration/company/step2');
  }

  /** Removes characters that are not allowed while typing (one subscription per field). */
  private clean(key: string, notAllowed: RegExp, uppercase = false): Subscription {
    const control = this.form.get(key);
    return control.valueChanges.subscribe(value => {
      let text = String(value ?? '').replace(notAllowed, '');
      if (uppercase) {
        text = text.toUpperCase();
      }
      if (text !== (value ?? '')) {
        control.setValue(text, { emitEvent: false });
      }
    });
  }
}
