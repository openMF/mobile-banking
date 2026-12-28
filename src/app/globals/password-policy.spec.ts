/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { UntypedFormControl } from '@angular/forms';
import { PASSWORD_POLICY_REGEX, PASSWORD_POLICY_MIN_LENGTH, PASSWORD_POLICY_MAX_LENGTH } from './constants/validation.constants';
import { ValidatePasswordPolicy, passwordPolicyChecks } from './custom.validator';

/** Política del servidor (Fineract, id 3): 12–50, mayúscula, minúscula, dígito, especial, sin espacios ni repetidos seguidos. */
describe('Política de contraseña nueva', () => {
  const valid = (value: string) => ValidatePasswordPolicy(new UntypedFormControl(value)) === null;

  it('límites 12 y 50', () => {
    expect(PASSWORD_POLICY_MIN_LENGTH).toBe(12);
    expect(PASSWORD_POLICY_MAX_LENGTH).toBe(50);
  });

  it('acepta contraseñas que cumplen todo', () => {
    expect(valid('Bancaria#2026')).toBeTrue();
    expect(valid('Ab1.cd2#ef3!')).toBeTrue();                    // exactamente 12
    expect(valid(`Ab1.${'xyzw'.repeat(11)}k5`)).toBeTrue(); // 50
  });

  it('rechaza cada regla incumplida', () => {
    expect(valid('Ab1.cd2#ef3')).toBeFalse();      // 11 caracteres
    expect(valid(`Ab1.${'xyzw'.repeat(11)}k5Z`)).toBeFalse(); // 51
    expect(valid('bancaria#2026')).toBeFalse();    // sin mayúscula
    expect(valid('BANCARIA#2026')).toBeFalse();    // sin minúscula
    expect(valid('Bancaria#Bien')).toBeFalse();    // sin dígito
    expect(valid('Bancaria2026x')).toBeFalse();    // sin especial
    expect(valid('Bancaria_2026')).toBeFalse();    // «_» no cuenta como especial (\W de Java)
    expect(valid('Banc aria#2026')).toBeFalse();   // espacio
    expect(valid('Bancaria#2027')).toBeTrue();
    expect(valid('Bancaria##2026')).toBeFalse();   // «##» seguidos
    expect(valid('Finabiien#2026')).toBeFalse();   // «ii» seguidas
    expect(valid('Bancaria#2006')).toBeFalse();    // «00» seguidos
    expect(valid('')).toBeFalse();
  });

  it('passwordPolicyChecks marca cada regla por separado', () => {
    expect(passwordPolicyChecks('Bancaria#2026')).toEqual({
      length: true, uppercase: true, lowercase: true, digit: true, special: true, noSpaces: true, noRepeats: true
    });
    const c = passwordPolicyChecks('aa');
    expect([c.length, c.uppercase, c.lowercase, c.digit, c.special, c.noRepeats]).toEqual([false, false, true, false, false, false]);
    expect(passwordPolicyChecks(null).length).toBeFalse();
  });

  it('passwordPolicyChecks coincide con la expresión del servidor', () => {
    for (const v of ['Bancaria#2026', 'bancaria#2026', 'Bancaria##2026', 'Ab1.cd2#ef3', 'Bancaria_2026', 'Banc aria#2026']) {
      const all = Object.values(passwordPolicyChecks(v)).every(Boolean);
      expect(all).withContext(v).toBe(PASSWORD_POLICY_REGEX.test(v));
    }
  });
});
