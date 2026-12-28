/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { findSpeiParticipant } from '@core/catalogs/spei-participants';
import { isOwnInstitutionAccountNumber, isOwnInstitutionClabe } from '@core/brand/brand';
import type { Bank } from './manage-account.page';

/** `own`: cuenta de la institución (TPT). `other`: CLABE de otro banco (SPEI). `null`: número incompleto. */
export type AccountKind = 'own' | 'other' | null;

export function onlyDigits(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function accountKind(digits: string): AccountKind {
  if (digits.length === 18) {
    return isOwnInstitutionClabe(digits) ? 'own' : 'other';
  }
  return isOwnInstitutionAccountNumber(digits) ? 'own' : null;
}

/** Una CLABE de la institución lleva dentro su número de cuenta (posiciones 7 a 17). Lo demás queda igual. */
export function ownAccountNumber(digits: string): string {
  return digits.length === 18 && isOwnInstitutionClabe(digits) ? digits.substring(6, 17) : digits;
}

const normalize = (text: unknown) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/**
 * Banco del catálogo que corresponde a la CLABE: por su clave (3 dígitos, o 5 en el formato del SPEI) o por su
 * nombre exacto. Sin coincidencia segura devuelve `null` y lo elige la persona: nunca se adivina el banco.
 */
export function findBankOfClabe(clabe: string, banks: Bank[]): Bank | null {
  const prefix = clabe.slice(0, 3);
  const byKey = banks.find(b => {
    const key = String(b.name ?? '').trim();
    return key === prefix || (/^\d{5}$/.test(key) && key.endsWith(prefix));
  });
  if (byKey) {
    return byKey;
  }
  const participant = findSpeiParticipant(clabe);
  const names = participant ? [normalize(participant.name), normalize(participant.shortName)] : [];
  return banks.find(b => names.includes(normalize(b.description)) || names.includes(normalize(b.name))) || null;
}
