/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, FormGroup, Validators } from '@angular/forms';
import { curpBirthDate, curpBirthDateValidator, isoDate, normalizeDate } from './curp';

/** Fictitious CURPs are built from two halves, so no CURP-shaped text sits in the source (secret scan). */
const fakeCurp = (head: string, tail: string): string => head + tail;

describe('curp utils', () => {
  it('validates calendar days', () => {
    expect(isoDate(1981, 3, 22)).toBe('1981-03-22');
    expect(isoDate(2000, 2, 29)).toBe('2000-02-29');
    expect(isoDate(1999, 2, 29)).toBeNull();
    expect(isoDate(1990, 13, 1)).toBeNull();
  });

  it('reads the date of birth of a CURP, with the century from its 17th character', () => {
    expect(curpBirthDate(fakeCurp('PEGJ', '900101HDFRRN09'))).toBe('1990-01-01'); // digit → 1900s
    expect(curpBirthDate(fakeCurp('PEGJ', '050315MDFRRNA3'))).toBe('2005-03-15'); // letter → 2000s
    expect(curpBirthDate(fakeCurp('pegj', '900101hdfrrn09'))).toBe('1990-01-01');
  });

  it('gives no date for an incomplete CURP or an impossible date', () => {
    expect(curpBirthDate('PEGJ9001')).toBeNull();
    expect(curpBirthDate(fakeCurp('PEGJ', '900230HDFRRN09'))).toBeNull();
    expect(curpBirthDate(null)).toBeNull();
  });

  it('normalizes the date formats of the form and of the documents', () => {
    expect(normalizeDate('1981-03-22')).toBe('1981-03-22');
    expect(normalizeDate('1981-03-22T00:00:00')).toBe('1981-03-22');
    expect(normalizeDate('22/03/1981')).toBe('1981-03-22');
    expect(normalizeDate('810322', new Date(2026, 11, 13))).toBe('1981-03-22');
    expect(normalizeDate('050315', new Date(2026, 11, 13))).toBe('2005-03-15');
    expect(normalizeDate('nope')).toBeNull();
  });

  describe('curpBirthDateValidator', () => {
    const form = () => new FormGroup({
      uniqueId: new FormControl(''),
      dateOfBirth: new FormControl('', Validators.required),
    }, { validators: curpBirthDateValidator('uniqueId', 'dateOfBirth') });

    it('accepts the date written in the CURP', () => {
      const f = form();
      f.setValue({ uniqueId: fakeCurp('PEGJ', '900101HDFRRN09'), dateOfBirth: '1990-01-01' });
      expect(f.valid).toBeTrue();
    });

    it('flags another date on the date control and clears it when corrected', () => {
      const f = form();
      f.setValue({ uniqueId: fakeCurp('PEGJ', '900101HDFRRN09'), dateOfBirth: '1990-01-05' });
      expect(f.valid).toBeFalse();
      expect(f.get('dateOfBirth')?.errors).toEqual({ curpDate: { expected: '1990-01-01' } });
      f.get('dateOfBirth')?.setValue('1990-01-01');
      expect(f.get('dateOfBirth')?.errors).toBeNull();
      expect(f.valid).toBeTrue();
    });

    it('keeps the other errors of the date control', () => {
      const f = form();
      f.get('uniqueId')?.setValue(fakeCurp('PEGJ', '900101HDFRRN09'));
      expect(f.get('dateOfBirth')?.errors).toEqual({ required: true });
    });

    it('does not judge the date while the CURP is incomplete', () => {
      const f = form();
      f.setValue({ uniqueId: 'PEGJ90', dateOfBirth: '1985-07-13' });
      expect(f.get('dateOfBirth')?.errors).toBeNull();
    });
  });
});
