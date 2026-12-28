/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Who owns a company: the people with 25 % or more, or the statement that nobody reaches that share. The
 * plugin applies the same rules (`OwnershipParser`). Pure helpers, unit-tested.
 */
import type { AbstractControl, ValidationErrors } from '@angular/forms';

/** Share from which the regulation asks to identify a shareholder. */
export const MIN_SHARE = 25;

/** With 25 % each, no more than four people fit in a company. */
export const MAX_SHAREHOLDERS = 4;

export interface Shareholder {
  fullName: string;
  /** 25 to 100, up to two decimals. */
  percentage: number;
  /** 10 digits. */
  phone: string;
  email: string;
}

/** What `client-user` receives. */
export type OwnershipPayload = { shareholders: Shareholder[] } | { noMajorShareholders: true };

const NAME = /^\p{L}[\p{L}\p{M}.'\- ]{3,149}$/u;

const oneSpace = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ');

/** Reads «25», «33.33» or «33,33»; null when it is not a number with up to two decimals. */
export function parseShare(value: unknown): number | null {
  const text = String(value ?? '').trim().replace(',', '.');
  return /^\d{1,3}(\.\d{1,2})?$/.test(text) ? Number(text) : null;
}

/** In hundredths: 33.33 + 33.33 + 33.34 is exactly 100. */
const hundredths = (value: number) => Math.round(value * 100);

/** Share not declared yet. `except`: position of the one being edited. */
export function shareLeft(list: Shareholder[], except = -1): number {
  return (10000 - list.reduce((sum, s, i) => (i === except ? sum : sum + hundredths(s.percentage)), 0)) / 100;
}

/** Another person with 25 % still fits. */
export function canAddShareholder(list: Shareholder[]): boolean {
  return list.length < MAX_SHAREHOLDERS && shareLeft(list) >= MIN_SHARE;
}

export function cleanShareholder(raw: Record<keyof Shareholder, unknown>): Shareholder {
  return {
    fullName: oneSpace(raw.fullName).toUpperCase(),
    percentage: parseShare(raw.percentage) ?? 0,
    phone: String(raw.phone ?? '').replace(/\D/g, ''),
    email: oneSpace(raw.email).toLowerCase(),
  };
}

/** Form validator: first and last name at least. Error key: `fullName`. */
export function ValidateFullName(control: AbstractControl): ValidationErrors | null {
  const value = oneSpace(control.value);
  return !value || (NAME.test(value) && value.includes(' ')) ? null : { fullName: true };
}

/** Form validator: from 25 to 100. Error key: `share`. */
export function ValidateShare(control: AbstractControl): ValidationErrors | null {
  if (!String(control.value ?? '').trim()) {
    return null;
  }
  const share = parseShare(control.value);
  return share !== null && share >= MIN_SHARE && share <= 100 ? null : { share: true };
}

/** Why a person does not fit with the others: together they exceed 100 %, or the e-mail is repeated. */
export function shareholderConflict(list: Shareholder[], candidate: Shareholder, except = -1): 'share' | 'email' | null {
  if (hundredths(candidate.percentage) > hundredths(shareLeft(list, except))) {
    return 'share';
  }
  return list.some((s, i) => i !== except && s.email === candidate.email) ? 'email' : null;
}
