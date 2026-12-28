/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';
import {
  ValidateFullName, ValidateShare, canAddShareholder, cleanShareholder, parseShare, shareLeft, shareholderConflict,
  type Shareholder,
} from './company-ownership';
import { CompanyOwnershipService } from './company-ownership.service';

const person = (percentage: number, email = 'ana@example.org'): Shareholder =>
  ({ fullName: 'ANA PRUEBA', percentage, phone: '5500000001', email });

describe('company-ownership', () => {
  it('reads a share with up to two decimals', () => {
    expect(parseShare('25')).toBe(25);
    expect(parseShare(' 33,33 ')).toBe(33.33);
    for (const wrong of ['', '33.333', '-30', '1e2', 'abc', '1000']) {
      expect(parseShare(wrong)).withContext(wrong).toBeNull();
    }
  });

  it('accepts from 25 to 100 %', () => {
    for (const ok of ['', '25', '25.00', '100']) {
      expect(ValidateShare(new FormControl(ok))).withContext(ok).toBeNull();
    }
    for (const wrong of ['24.99', '100.01', '0', 'x']) {
      expect(ValidateShare(new FormControl(wrong))).withContext(wrong).toEqual({ share: true });
    }
  });

  it('asks for a first and a last name', () => {
    expect(ValidateFullName(new FormControl('MARÍA JOSÉ O\'HARA-PRUEBA'))).toBeNull();
    expect(ValidateFullName(new FormControl('MARIA'))).toEqual({ fullName: true });
    expect(ValidateFullName(new FormControl('MARIA 2'))).toEqual({ fullName: true });
  });

  it('cleans what was typed', () => {
    expect(cleanShareholder({ fullName: ' Ana  Prueba ', percentage: '50.5', phone: '55 0000 0001', email: ' ANA@Example.org ' }))
      .toEqual({ fullName: 'ANA PRUEBA', percentage: 50.5, phone: '5500000001', email: 'ana@example.org' });
  });

  it('thirds add up to 100 and leave room for nobody else', () => {
    const list = [person(33.33, 'a@example.org'), person(33.33, 'b@example.org')];
    expect(shareLeft(list)).toBe(33.34);
    expect(shareholderConflict(list, person(33.34, 'c@example.org'))).toBeNull();
    expect(shareholderConflict(list, person(33.35, 'c@example.org'))).toBe('share');
    expect(canAddShareholder(list)).toBeTrue();
    expect(canAddShareholder([...list, person(33.34, 'c@example.org')])).toBeFalse();
    expect(canAddShareholder([person(80)])).toBeFalse();
  });

  it('each person has their own e-mail, and editing one does not collide with itself', () => {
    expect(shareholderConflict([person(50)], person(30))).toBe('email');
    expect(shareholderConflict([person(50)], person(100), 0)).toBeNull();
  });
});

describe('CompanyOwnershipService', () => {
  let service: CompanyOwnershipService;

  beforeEach(() => {
    service = new CompanyOwnershipService();
  });

  it('nothing is assumed: it is complete with a shareholder or with the declaration', () => {
    expect(service.complete).toBeFalse();
    service.none = true;
    expect(service.complete).toBeTrue();
    expect(service.payload()).toEqual({ noMajorShareholders: true });
    service.save(person(50));
    expect(service.none).toBeFalse();
    expect(service.payload()).toEqual({ shareholders: [person(50)] });
    service.none = true;
    expect(service.none).withContext('there is a shareholder').toBeFalse();
  });

  it('a person half captured stops the registration', () => {
    service.save(person(50));
    service.draft = { index: -1, value: { fullName: 'LUIS' } };
    expect(service.complete).toBeFalse();
    service.save(person(30, 'luis@example.org'));
    expect(service.complete).toBeTrue();
  });

  it('edits, removes and forgets', () => {
    service.save(person(50));
    service.save(person(60), 0);
    expect(service.list).toEqual([person(60)]);
    service.remove(0);
    expect(service.complete).toBeFalse();
    service.none = true;
    service.reset();
    expect(service.complete).toBeFalse();
  });
});
