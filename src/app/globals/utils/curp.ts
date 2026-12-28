/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { type AbstractControl, type ValidationErrors, type ValidatorFn } from '@angular/forms';

/**
 * CURP helpers (RENAPO). The CURP contains the date of birth: positions 5–10 are YYMMDD and the
 * 17th character tells the century (a digit for people born before 2000, a letter from 2000 on).
 */

const CURP_SHAPE = /^[A-ZÑ]{4}\d{6}[HMX][A-ZÑ]{5}[A-Z0-9]\d$/;

/** ISO date (yyyy-mm-dd) of a valid calendar day, or null. */
export function isoDate(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Date of birth (yyyy-mm-dd) written in a CURP, or null when the CURP is incomplete or the date is impossible. */
export function curpBirthDate(curp: string | null | undefined): string | null {
  const c = (curp ?? '').trim().toUpperCase();
  if (!CURP_SHAPE.test(c)) {
    return null;
  }
  const yy = Number(c.slice(4, 6));
  const century = /\d/.test(c[16]) ? 1900 : 2000;
  return isoDate(century + yy, Number(c.slice(6, 8)), Number(c.slice(8, 10)));
}

/** Normalizes a date to yyyy-mm-dd: ISO (with or without time), dd/mm/yyyy, or yymmdd (passport MRZ). */
export function normalizeDate(value: string | null | undefined, today = new Date()): string | null {
  const v = (value ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) {
    return isoDate(+m[1], +m[2], +m[3]);
  }
  m = /^(\d{2})[/.\- ](\d{2})[/.\- ](\d{4})$/.exec(v);
  if (m) {
    return isoDate(+m[3], +m[2], +m[1]);
  }
  m = /^(\d{2})(\d{2})(\d{2})$/.exec(v);
  if (m) {
    // Two-digit year of a birth date: never in the future.
    const yy = +m[1];
    const year = 2000 + yy > today.getFullYear() ? 1900 + yy : 2000 + yy;
    return isoDate(year, +m[2], +m[3]);
  }
  return null;
}

/**
 * Form-group validator: the date of birth must be the one written in the CURP. Sets / clears the
 * `curpDate` error on the date control (keeping its other errors) with the expected date.
 */
export function curpBirthDateValidator(curpName: string, dateName: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const date = group.get(dateName);
    if (!date) {
      return null;
    }
    const expected = curpBirthDate(group.get(curpName)?.value);
    const value = normalizeDate(date.value);
    const { curpDate: _previous, ...others } = date.errors ?? {};
    const mismatch = !!expected && !!value && value !== expected;
    const next = mismatch ? { ...others, curpDate: { expected } } : others;
    const changed = !!date.errors?.curpDate !== mismatch;
    if (changed) {
      date.setErrors(Object.keys(next).length ? next : null);
    }
    return mismatch ? { curpDate: { expected } } : null;
  };
}
