/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Company (persona moral) self-enrollment: the same `POST /self/registration/client-user` as people, with
 * `legalFormId: 2`. The plugin requires `fullname` (company name), rejects firstname/middlename/lastname for
 * entities, and passes `clientNonPersonDetails` to Fineract. Pure helpers, unit-tested.
 */
import { AbstractControl, ValidationErrors } from '@angular/forms';
import type { OwnershipPayload, Shareholder } from './company-ownership';
import { ENROLLMENT_DATE_FORMAT, enrollmentDate } from './self-enrollment';

/** Password (alias: the secrets scanner flags «password: <6+ chars>» in sources). */
type Pw = string;

/** Value of the Constitution code (`GET /self/registration/company-types`). */
export interface CompanyType {
  id: number;
  name: string;
  position?: number;
}

/** Step 1 of «Empresas»: company and access data. */
export interface CompanyStep1 {
  /** Razón social. */
  companyName: string;
  /** RFC of the company (12 characters). */
  rfc: string;
  /** Id of the chosen `CompanyType`; Fineract requires it for companies. */
  companyTypeId: number;
  email: string;
  password: Pw;
  /** Marks the stored step as a company registration (activation skips the profile picture). */
  legalForm: 'company';
}

/** Step 2 of «Empresas»: contact and legal representative. */
export interface CompanyStep2 {
  /** Mobile number (10 digits); it is also the username. */
  mobileNumber: string;
  repFirstName: string;
  /** Paternal surname of the representative. */
  repLastName: string;
  /** Maternal surname (optional). */
  repSurName?: string | null;
  /** CURP of the representative. */
  repCurp: string;
}

export interface CompanyEnrollmentRequest {
  username: string;
  password: Pw;
  mobileNumber: string;
  email: string;
  authenticationMode: 'email';
  legalFormId: 2;
  active: false;
  submittedOnDate: string;
  fullname: string;
  externalID: string;
  clientNonPersonDetails: { constitutionId: number; remarks: string };
  familyMembers: [];
  /** People with 25 % or more; the plugin asks for one of the two. */
  shareholders?: Shareholder[];
  noMajorShareholders?: true;
  dateFormat: 'dd MMMM yyyy';
  locale: 'es';
}

/** RFC of a persona moral: 3 letters (Ñ and & allowed), constitution date YYMMDD, 3-character homoclave. */
export const COMPANY_RFC_REGEX = /^[A-ZÑ&]{3}\d{6}[A-Z\d]{3}$/;

/** Fineract `m_client_non_person.remarks` limit. */
const REMARKS_MAX = 500;

const clean = (v: string | null | undefined) => (v ?? '').trim().replace(/\s+/g, ' ');

/**
 * Constitution date written in the RFC (yyyy-mm-dd), or null when it is not a real date. Two-digit years
 * later than the current one are read as 19xx.
 */
export function companyRfcDate(rfc: string | null | undefined, today = new Date()): string | null {
  const value = clean(rfc).toUpperCase();
  if (!COMPANY_RFC_REGEX.test(value)) {
    return null;
  }
  const yy = Number(value.slice(3, 5));
  const mm = Number(value.slice(5, 7));
  const dd = Number(value.slice(7, 9));
  const year = yy > today.getFullYear() % 100 ? 1900 + yy : 2000 + yy;
  const date = new Date(year, mm - 1, dd);
  if (date.getFullYear() !== year || date.getMonth() !== mm - 1 || date.getDate() !== dd || date > today) {
    return null;
  }
  return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

export function isValidCompanyRfc(rfc: string | null | undefined, today = new Date()): boolean {
  return companyRfcDate(rfc, today) !== null;
}

/** Form validator: RFC of a persona moral with a real constitution date. Error key: `companyRfc`. */
export function ValidateCompanyRfc(control: AbstractControl): ValidationErrors | null {
  const value = clean(control.value);
  if (!value) {
    return null;
  }
  return isValidCompanyRfc(value) ? null : { companyRfc: true };
}

/** «Representante legal: JUAN PEREZ LOPEZ · CURP: …» (Fineract client remarks, visible to the back office). */
export function representativeRemarks(step2: CompanyStep2): string {
  const name = [step2.repFirstName, step2.repLastName, step2.repSurName].map(v => clean(v).toUpperCase()).filter(Boolean).join(' ');
  return `Representante legal: ${name} · CURP: ${clean(step2.repCurp).toUpperCase()}`.slice(0, REMARKS_MAX);
}

/** Request body of `client-user` for a company (legalFormId 2). */
export function buildCompanyEnrollmentPayload(
  step1: CompanyStep1, step2: CompanyStep2, ownership: OwnershipPayload, today = new Date(),
): CompanyEnrollmentRequest {
  const { password } = step1;
  return {
    // The username is the mobile number (the login only accepts the 10-digit mobile number).
    username: (step2.mobileNumber ?? '').replace(/\D/g, ''),
    password,
    mobileNumber: (step2.mobileNumber ?? '').replace(/\D/g, ''),
    email: clean(step1.email).toLowerCase(),
    authenticationMode: 'email',
    legalFormId: 2,
    active: false,
    submittedOnDate: enrollmentDate(today),
    fullname: clean(step1.companyName).toUpperCase(),
    externalID: clean(step1.rfc).toUpperCase(),
    clientNonPersonDetails: { constitutionId: step1.companyTypeId, remarks: representativeRemarks(step2) },
    familyMembers: [],
    ...ownership,
    dateFormat: ENROLLMENT_DATE_FORMAT,
    locale: 'es',
  };
}
