/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Fineract returns dates as arrays: [yyyy, m, d] or [yyyy, m, d, hh, mm, ss],
 * with a 1-based month. Angular's date pipe can't read those, so convert first.
 */
export function fineractDateToDate(value: number[] | string | null | undefined): Date | null {
  if (Array.isArray(value)) {
    if (value.length < 3) {
      return null;
    }
    const [year, month, day, hours = 0, minutes = 0, seconds = 0] = value;
    return new Date(year, month - 1, day, hours, minutes, seconds);
  }
  if (typeof value === 'string' && value) {
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}
