/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform } from '@angular/core';
import { formatDate } from '@angular/common';
import { LanguageService } from '@services/language/language.service';

/**
 * Like Angular's `date` pipe, but in the language currently selected in the app
 * (es-MX or en-US), so dates switch with the rest of the text.
 * Usage: {{ someDate | ldate: 'd MMM y' }}
 */
@Pipe({
  name: 'ldate',
  pure: false,
  standalone: false
})
export class LocalizedDatePipe implements PipeTransform {

  private lastKey = '';

  private lastValue: string | null = null;

  constructor(private languageService: LanguageService) {}

  transform(value: Date | string | number | null | undefined, format = 'mediumDate'): string | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    const locale = this.languageService.dateLocale;
    const time = value instanceof Date ? value.getTime() : value;
    const key = `${time}|${format}|${locale}`;
    // Impure pipe: only re-format when the date, format or language actually changed.
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.lastValue = formatDate(value, format, locale);
    }
    return this.lastValue;
  }
}
