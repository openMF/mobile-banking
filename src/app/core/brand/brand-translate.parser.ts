/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { TranslateDefaultParser } from '@ngx-translate/core';
import { brandTranslateParams } from './brand';

/**
 * ngx-translate parser that makes the institution's names available to EVERY translation, so texts in
 * es.json/en.json say "{{institutionShort}}" instead of a hard-coded name. Parameters passed by the
 * template win over these.
 */
@Injectable({ providedIn: 'root' })
export class BrandTranslateParser extends TranslateDefaultParser {
  private readonly brandParams = brandTranslateParams();

  override interpolate(expr: string | Function, params?: Record<string, unknown>): string {
    return super.interpolate(expr, { ...this.brandParams, ...(params || {}) });
  }
}
