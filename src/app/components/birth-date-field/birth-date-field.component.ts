/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, inject } from '@angular/core';
import { type ControlValueAccessor, NgControl } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { normalizeDate } from '@globals/utils/curp';

/**
 * Date of birth field: shows the date in words and opens a bottom sheet with a day / month / year
 * wheel (ion-datetime) in the app's style, instead of the system calendar. When the CURP is known its
 * date is offered with one tap, and a different date is flagged (the CURP contains the date of birth).
 * Value: yyyy-mm-dd (same as the former <input type="date">).
 */
@Component({
  selector: 'app-birth-date-field',
  templateUrl: './birth-date-field.component.html',
  styleUrls: ['./birth-date-field.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class BirthDateFieldComponent implements ControlValueAccessor {
  @Input() label = 'Birthdate';

  /** Date written in the CURP (yyyy-mm-dd), when the CURP is complete. */
  @Input() expected: string | null = null;

  @Input() min = '1900-01-01';

  @Input() max = new Date().toISOString().slice(0, 10);

  value: string | null = null;

  /** Date being chosen in the sheet. */
  draft = '';

  isOpen = false;

  disabled = false;

  private readonly control = inject(NgControl, { self: true, optional: true });

  private readonly translate = inject(TranslateService);

  private readonly cdr = inject(ChangeDetectorRef);

  private onChange: (v: string | null) => void = () => undefined;

  private onTouched: () => void = () => undefined;

  constructor() {
    if (this.control) {
      this.control.valueAccessor = this;
    }
  }

  get mismatch(): boolean {
    return !!this.expected && !!this.value && this.value !== this.expected;
  }

  get matchesCurp(): boolean {
    return !!this.expected && this.value === this.expected;
  }

  get showRequired(): boolean {
    const c = this.control?.control;
    return !!c && (c.touched || c.dirty) && !!c.errors?.required;
  }

  /** «22 de marzo de 1981» in the app's language. */
  long(iso: string | null): string {
    if (!iso) {
      return '';
    }
    const [y, m, d] = iso.split('-').map(Number);
    const locale = (this.translate.currentLang || this.translate.defaultLang || 'es') === 'en' ? 'en-US' : 'es-MX';
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d)));
  }

  /** Age in full years on today's date. */
  age(iso: string | null): number | null {
    if (!iso) {
      return null;
    }
    const [y, m, d] = iso.split('-').map(Number);
    const now = new Date();
    let a = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) {
      a--;
    }
    return a >= 0 ? a : null;
  }

  open(): void {
    if (this.disabled) {
      return;
    }
    this.draft = this.value ?? this.expected ?? '1990-01-01';
    this.isOpen = true;
    this.cdr.markForCheck();
  }

  pick(event: Event): void {
    const v = (event as CustomEvent<{ value?: string | string[] | null }>).detail?.value;
    const iso = normalizeDate(Array.isArray(v) ? v[0] : v);
    if (iso) {
      this.draft = iso;
    }
  }

  useCurpDate(): void {
    if (this.expected) {
      this.draft = this.expected;
    }
  }

  /** Applies the CURP date directly from the field (mismatch message). */
  fixFromCurp(): void {
    if (this.expected) {
      this.set(this.expected);
    }
  }

  confirm(): void {
    this.set(this.draft);
    this.isOpen = false;
  }

  cancel(): void {
    this.isOpen = false;
    this.onTouched();
  }

  dismissed(): void {
    this.isOpen = false;
    this.onTouched();
    this.cdr.markForCheck();
  }

  writeValue(value: string | null): void {
    this.value = normalizeDate(value);
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (v: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled = disabled;
    this.cdr.markForCheck();
  }

  private set(iso: string | null): void {
    this.value = iso;
    this.onChange(iso);
    this.onTouched();
    this.control?.control?.markAsDirty();
    this.cdr.markForCheck();
  }
}
