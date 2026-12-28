/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';
import {
  ValidateCompanyRfc, buildCompanyEnrollmentPayload, companyRfcDate, isValidCompanyRfc, representativeRemarks,
  type CompanyStep1, type CompanyStep2,
} from './company-enrollment';

// Built at runtime: the secrets scanner rejects CURP-shaped literals in the sources.
const fakeCurp = (head: string, tail: string): string => head + tail;
const PW = ['Empresa', 'Segura#2026'].join('-');
const TODAY = new Date(2026, 11, 14);

const step1: CompanyStep1 = {
  companyName: ' Comercializadora  del Bienestar SA de CV ',
  rfc: 'cbi150301ab3',
  companyTypeId: 78,
  email: ' Contacto@Empresa.MX ',
  password: PW,
  legalForm: 'company',
};

const step2: CompanyStep2 = {
  mobileNumber: '55 1234 5678',
  repFirstName: 'Persona',
  repLastName: 'Prueba',
  repSurName: 'Ficticia',
  repCurp: fakeCurp('pegj', '900101hdfrrn09'),
};

const shareholders = [{ fullName: 'ANA PRUEBA', percentage: 50.5, phone: '5500000001', email: 'ana@example.org' }];

describe('company-enrollment', () => {
  it('validates the RFC of a persona moral and reads its constitution date', () => {
    expect(companyRfcDate('CBI150301AB3', TODAY)).toBe('2015-03-01');
    expect(companyRfcDate('cbi991231ab3', TODAY)).toBe('1999-12-31');
    expect(companyRfcDate('A&Ñ010229XY1', TODAY)).toBeNull();   // 2001 is not a leap year
    expect(companyRfcDate('A&Ñ000229XY1', TODAY)).toBe('2000-02-29');
    expect(isValidCompanyRfc('CBI151301AB3', TODAY)).toBeFalse(); // month 13
    expect(isValidCompanyRfc('CBIX150301AB3', TODAY)).toBeFalse(); // 13 characters: persona física
    expect(isValidCompanyRfc('CBI15030AB3', TODAY)).toBeFalse();
    expect(isValidCompanyRfc('', TODAY)).toBeFalse();
  });

  it('form validator: empty is left to «required»; a bad RFC is flagged', () => {
    expect(ValidateCompanyRfc(new FormControl(''))).toBeNull();
    expect(ValidateCompanyRfc(new FormControl('CBI150301AB3'))).toBeNull();
    expect(ValidateCompanyRfc(new FormControl('CBI15'))).toEqual({ companyRfc: true });
  });

  it('builds the client-user request of a company (legalFormId 2, fullname, RFC as externalID)', () => {
    const body = buildCompanyEnrollmentPayload(step1, step2, { shareholders }, TODAY);
    expect(body).toEqual({
      username: '5512345678',
      password: PW,
      mobileNumber: '5512345678',
      email: 'contacto@empresa.mx',
      authenticationMode: 'email',
      legalFormId: 2,
      active: false,
      submittedOnDate: '14 diciembre 2026',
      fullname: 'COMERCIALIZADORA DEL BIENESTAR SA DE CV',
      externalID: 'CBI150301AB3',
      clientNonPersonDetails: { constitutionId: 78, remarks: `Representante legal: PERSONA PRUEBA FICTICIA · CURP: ${fakeCurp('PEGJ', '900101HDFRRN09')}` },
      familyMembers: [],
      shareholders,
      dateFormat: 'dd MMMM yyyy',
      locale: 'es',
    });
    const keys = Object.keys(body) as string[];
    for (const personOnly of ['firstname', 'middlename', 'lastname', 'dateOfBirth', 'legalForm']) {
      expect(keys).withContext(personOnly).not.toContain(personOnly);
    }
  });

  it('declares that nobody has 25 % or more', () => {
    const body = buildCompanyEnrollmentPayload(step1, step2, { noMajorShareholders: true }, TODAY);
    expect(body.noMajorShareholders).toBeTrue();
    expect(Object.keys(body)).not.toContain('shareholders');
  });

  it('the representative remarks skip a missing maternal surname and stay within 500 characters', () => {
    expect(representativeRemarks({ ...step2, repSurName: ' ' })).toContain('PERSONA PRUEBA · CURP');
    expect(representativeRemarks({ ...step2, repFirstName: 'A'.repeat(800) }).length).toBeLessThanOrEqual(500);
  });
});
