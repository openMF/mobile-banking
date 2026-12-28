/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import * as CustomValidators from '@globals/custom.validator';
import {
  MAX_SHAREHOLDERS, ValidateFullName, ValidateShare, canAddShareholder, cleanShareholder, shareLeft, shareholderConflict,
  type Shareholder,
} from '@services/registration/company-ownership';
import { CompanyOwnershipService } from '@services/registration/company-ownership.service';

/**
 * Shareholders with 25 % or more (step 2 of «Empresas»): a list, one form at a time, and the explicit
 * declaration that there is none. The plugin e-mails each one once the account is active.
 */
@Component({
  selector: 'app-shareholders',
  templateUrl: './shareholders.component.html',
  styleUrls: ['./shareholders.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class ShareholdersComponent implements OnInit, OnDestroy {
  readonly ownership = inject(CompanyOwnershipService);

  readonly form: UntypedFormGroup;

  /** Why the person does not fit with the others. */
  conflict: 'share' | 'email' | null = null;

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly subs: Subscription[] = [];

  constructor() {
    this.form = inject(UntypedFormBuilder).group({
      fullName: ['', [Validators.required, ValidateFullName]],
      percentage: ['', [Validators.required, ValidateShare]],
      phone: ['', [Validators.required, CustomValidators.ValidatePhoneNumber]],
      email: ['', [Validators.required, CustomValidators.ValidateEmail]],
    });
  }

  get editing(): boolean {
    return !!this.ownership.draft;
  }

  get isNew(): boolean {
    return (this.ownership.draft?.index ?? -1) < 0;
  }

  get canAdd(): boolean {
    return !this.editing && !this.ownership.none && canAddShareholder(this.ownership.list);
  }

  get isFull(): boolean {
    return !this.editing && this.ownership.list.length > 0 && !canAddShareholder(this.ownership.list);
  }

  get left(): number {
    return shareLeft(this.ownership.list, this.ownership.draft?.index);
  }

  get reachedMax(): boolean {
    return this.ownership.list.length >= MAX_SHAREHOLDERS;
  }

  ngOnInit(): void {
    // Back from the terms or from step 1 with the form open.
    if (this.ownership.draft) {
      this.form.patchValue(this.ownership.draft.value);
    }
    this.subs.push(
      this.clean('fullName', text => text.replace(/[^\p{L}\p{M}.'\- ]/gu, '').toUpperCase()),
      this.clean('percentage', text => text.replace(/,/g, '.').replace(/[^\d.]/g, '')),
      this.clean('phone', text => text.replace(/\D/g, '').replace(/^52(?=\d{10})/, '').slice(0, 10)),
      this.clean('email', text => text.replace(/\s/g, '').toLowerCase()),
      this.form.valueChanges.subscribe(() => {
        this.conflict = null;
        if (this.ownership.draft) {
          this.ownership.draft = { ...this.ownership.draft, value: this.form.getRawValue() };
        }
      }),
    );
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  setNone(value: boolean): void {
    this.ownership.none = value;
  }

  add(): void {
    this.open(-1, { fullName: '', percentage: '', phone: '', email: '' });
  }

  edit(index: number): void {
    const person = this.ownership.list[index];
    this.open(index, { ...person, percentage: String(person.percentage) });
  }

  cancel(): void {
    this.ownership.draft = null;
    this.conflict = null;
  }

  save(): void {
    const { draft } = this.ownership;
    if (!draft) {
      return;
    }
    // The messages of the fields only show once they are dirty.
    Object.values(this.form.controls).forEach(control => { control.markAsTouched(); control.markAsDirty(); });
    if (this.form.invalid) {
      return;
    }
    const person = cleanShareholder(this.form.getRawValue());
    this.conflict = shareholderConflict(this.ownership.list, person, draft.index);
    if (!this.conflict) {
      this.ownership.save(person, draft.index);
    }
  }

  remove(index: number): void {
    this.ownership.remove(index);
  }

  trackByEmail(_index: number, person: Shareholder): string {
    return person.email;
  }

  private open(index: number, value: Record<string, unknown>): void {
    this.conflict = null;
    this.form.reset(value);
    this.ownership.draft = { index, value };
    this.cdr.markForCheck();
    setTimeout(() => {
      const first = this.host.nativeElement.querySelector<HTMLIonInputElement>('ion-input');
      first?.setFocus?.();
    }, 60);
  }

  private clean(key: string, change: (text: string) => string): Subscription {
    const control = this.form.get(key);
    return control.valueChanges.subscribe(value => {
      const text = change(String(value ?? ''));
      if (text !== String(value ?? '')) {
        control.setValue(text);
      }
    });
  }
}
