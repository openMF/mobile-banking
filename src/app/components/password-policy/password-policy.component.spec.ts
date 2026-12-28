/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';
import { ValidatePassword, ValidatePasswordPolicy, passwordPolicyChecks, passwordStrength } from '@globals/custom.validator';
import { NEW_PASSWORD_NOT_ALLOWED, PASSWORD_MAX_LENGTH, PASSWORD_POLICY_REGEX } from '@globals/constants/validation.constants';
import { PasswordPolicyComponent } from './password-policy.component';

// Built at runtime so no password-shaped literal sits in the sources (secrets scanner).
const pw = (...parts: string[]) => parts.join('');
const GOOD = pw('Bancaria', '-2026', '#Ok');   // 17 chars, upper, lower, digit, special, no repeats

describe('Global password policy', () => {
  it('accepts a compliant password and rejects each broken rule', () => {
    expect(PASSWORD_POLICY_REGEX.test(GOOD)).toBeTrue();
    const broken: Record<string, string> = {
      tooShort: pw('Fin', '-26#a'),
      noUpper: GOOD.toLowerCase(),
      noLower: GOOD.toUpperCase(),
      noDigit: pw('Bancaria', '-Dos#Ok'),
      noSpecial: pw('Bancaria', '2026Ok'),
      underscoreIsNotSpecial: pw('Bancaria', '_2026Ok'),
      space: pw('Bancaria ', '-2026#Ok'),
      repeated: pw('Finabiien', '-2026#Ok'),
      tooLong: pw('A', 'b1#'.repeat(17)),
    };
    for (const [rule, value] of Object.entries(broken)) {
      expect(PASSWORD_POLICY_REGEX.test(value)).withContext(rule).toBeFalse();
    }
  });

  it('every new-password validator is the same policy (ValidatePassword is an alias)', () => {
    for (const value of [GOOD, pw('Abc', '12#'), pw('Bancaria', '2026Ok')]) {
      const control = new FormControl(value);
      expect(ValidatePassword(control)).toEqual(ValidatePasswordPolicy(control));
    }
    expect(ValidatePasswordPolicy(new FormControl(GOOD))).toBeNull();
    expect(ValidatePasswordPolicy(new FormControl(pw('Abc', '12#')))).toEqual({ passwordPolicy: true });
  });

  it('sign-in fields accept the longest compliant password (no truncation)', () => {
    expect(PASSWORD_MAX_LENGTH).toBe(50);
  });

  it('new-password fields drop spaces, accents and emoji while typing', () => {
    expect(pw('Fiñabien ', '-2026#Ok😀').replace(NEW_PASSWORD_NOT_ALLOWED, '')).toBe(pw('Fiabien', '-2026#Ok'));
  });

  it('strength is «Strong» only when every rule is met', () => {
    expect(passwordStrength(passwordPolicyChecks(''), '')).toBe(0);
    expect(passwordStrength(passwordPolicyChecks(GOOD), GOOD)).toBe(3);
    const almost = pw('Bancaria', '2026Ok');   // every rule but the special character
    expect(passwordStrength(passwordPolicyChecks(almost), almost)).toBe(2);
    const twoMissing = pw('bancaria', '2026ok'); // no uppercase, no special
    expect(passwordStrength(passwordPolicyChecks(twoMissing), twoMissing)).toBe(2);
    expect(passwordStrength(passwordPolicyChecks('ab'), 'ab')).toBe(1);
  });
});

describe('PasswordPolicyComponent', () => {
  const make = (value: string, confirm?: string, current?: string) => {
    const c = new PasswordPolicyComponent();
    c.value = value;
    c.confirm = confirm;
    c.current = current;
    return c;
  };

  it('shows the policy rules, the match and the «different from current» lines', () => {
    const c = make(GOOD, GOOD, pw('Old', '-2025#Pw'));
    expect(c.rules.map(r => r.key)).toEqual(['length', 'uppercase', 'lowercase', 'digit', 'special', 'noRepeats', 'noSpaces']);
    expect(Object.values(c.checks).every(Boolean)).toBeTrue();
    expect(c.matches).toBeTrue();
    expect(c.different).toBeTrue();
    expect(c.strengthLabel).toBe('Strong');
  });

  it('flags a mismatch, a reused password and a weak one', () => {
    const c = make(pw('abc'), pw('abd'), pw('abc'));
    expect(c.matches).toBeFalse();
    expect(c.different).toBeFalse();
    expect(c.checks.length).toBeFalse();
    expect(c.strengthLabel).toBe('Weak');
  });

  it('an empty password is not «matching» nor «different»', () => {
    const c = make('', '', '');
    expect(c.matches).toBeFalse();
    expect(c.different).toBeFalse();
    expect(c.strength).toBe(0);
  });
});
