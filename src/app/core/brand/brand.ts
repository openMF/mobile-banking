/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { InjectionToken } from '@angular/core';
import { BRAND as ACTIVE_BRAND } from '@brand';
import type { BrandConfig } from './brand-config';

export type { BrandConfig } from './brand-config';

/**
 * The active institution (brands/<id>/brand.ts, selected by `npm run brand:use -- <id>`).
 * Components expose it to their templates with `readonly brand = BRAND;`.
 */
export const BRAND: BrandConfig = ACTIVE_BRAND;

/** Same value for constructor injection, so a test can provide another brand. */
export const BRAND_CONFIG = new InjectionToken<BrandConfig>('BRAND_CONFIG', {
  providedIn: 'root',
  factory: () => BRAND,
});

/** Parameters every translation can use: "Beneficiario {{institutionShort}}". */
export function brandTranslateParams(brand: BrandConfig = BRAND): Record<string, string> {
  return {
    institution: brand.name,
    institutionShort: brand.shortName,
    appName: brand.native.appName,
  };
}

/** True when the CLABE belongs to the institution itself (internal transfer, not SPEI). */
export function isOwnInstitutionClabe(clabe: string, brand: BrandConfig = BRAND): boolean {
  return String(clabe || '').substring(0, 3) === brand.institution.speiClabePrefix;
}

/** True when the number has the length of one of the institution's own account numbers. */
export function isOwnInstitutionAccountNumber(accountNumber: string, brand: BrandConfig = BRAND): boolean {
  return brand.institution.accountNumberLengths.includes(String(accountNumber || '').length);
}
