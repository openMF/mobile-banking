/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BRAND, type BrandConfig, brandTranslateParams, isOwnInstitutionAccountNumber, isOwnInstitutionClabe } from './brand';
import { BrandTranslateParser } from './brand-translate.parser';

const OTHER: BrandConfig = {
  ...BRAND,
  id: 'otra',
  name: 'Caja Otra',
  shortName: 'Otra',
  institution: { speiClabePrefix: '999', accountNumberLengths: [10] },
};

describe('core/brand', () => {
  it('the active brand is complete enough for the screens', () => {
    expect(BRAND.name).toBeTruthy();
    expect(BRAND.shortName).toBeTruthy();
    expect(BRAND.logos.onDark).toMatch(/^\/assets\/brand\//);
    expect(BRAND.cards.savings).toMatch(/^\/assets\/brand\/.+\.png$/);
    expect(BRAND.cards.loan).toMatch(/^\/assets\/brand\/.+\.png$/);
    expect(BRAND.institution.speiClabePrefix).toMatch(/^\d{3}$/);
    expect(BRAND.institution.accountNumberLengths.length).toBeGreaterThan(0);
  });

  it('isOwnInstitutionClabe compares the first three digits with the brand prefix', () => {
    const prefix = BRAND.institution.speiClabePrefix;
    expect(isOwnInstitutionClabe(`${prefix}180001234567890`)).toBeTrue();
    expect(isOwnInstitutionClabe('012180001234567890')).toBe(prefix === '012');
    expect(isOwnInstitutionClabe('999180001234567890', OTHER)).toBeTrue();
    expect(isOwnInstitutionClabe(`${prefix}180001234567890`, OTHER)).toBe(prefix === '999');
    expect(isOwnInstitutionClabe(null as unknown as string)).toBeFalse();
  });

  it('isOwnInstitutionAccountNumber follows the brand account lengths (SPEI otherwise)', () => {
    for (const len of BRAND.institution.accountNumberLengths) {
      expect(isOwnInstitutionAccountNumber('1'.repeat(len))).toBeTrue();
    }
    expect(isOwnInstitutionAccountNumber('1'.repeat(18))).toBeFalse();
    expect(isOwnInstitutionAccountNumber('1234567890', OTHER)).toBeTrue();
    expect(isOwnInstitutionAccountNumber('123456789', OTHER)).toBeFalse();
    expect(isOwnInstitutionAccountNumber('')).toBeFalse();
  });

  it('brandTranslateParams exposes the names translations can use', () => {
    expect(brandTranslateParams(OTHER)).toEqual({ institution: 'Caja Otra', institutionShort: 'Otra', appName: BRAND.native.appName });
  });
});

describe('BrandTranslateParser', () => {
  const parser = new BrandTranslateParser();

  it('fills {{institution}} and {{institutionShort}} without the template passing them', () => {
    expect(parser.interpolate('Beneficiario {{institutionShort}}')).toBe(`Beneficiario ${BRAND.shortName}`);
    expect(parser.interpolate('Banca Móvil - {{institution}}', {})).toBe(`Banca Móvil - ${BRAND.name}`);
  });

  it('keeps the parameters passed by the template, and they win over the brand ones', () => {
    expect(parser.interpolate('{{count}} sucursales de {{institutionShort}}', { count: 3 })).toBe(`3 sucursales de ${BRAND.shortName}`);
    expect(parser.interpolate('{{institution}}', { institution: 'X' })).toBe('X');
  });

  it('leaves texts without parameters untouched', () => {
    expect(parser.interpolate('Hola')).toBe('Hola');
  });
});
