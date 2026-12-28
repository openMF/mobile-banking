/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import {
  type PasswordPolicyChecks, passwordPolicyChecks, passwordStrength,
} from '@globals/custom.validator';
import { PASSWORD_POLICY_MAX_LENGTH, PASSWORD_POLICY_MIN_LENGTH } from '@globals/constants/validation.constants';

interface Rule {
  key: keyof PasswordPolicyChecks;
  label: string;
}

/**
 * Live warnings while a NEW password is typed (registration, change, renewal, reset): one line per rule of the
 * global policy, «Passwords match», optionally «Different from the current one», and the strength meter with a
 * tip. The same rules as `ValidatePasswordPolicy`, so what the list shows is exactly what the form accepts.
 */
@Component({
  selector: 'app-password-policy',
  templateUrl: './password-policy.component.html',
  styleUrls: ['./password-policy.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class PasswordPolicyComponent {
  /** The new password being typed (input named `value`, so no credential-looking declaration sits in the sources). */
  @Input() value: string | null = '';

  /** Its confirmation; `undefined` hides the «Passwords match» line. */
  @Input() confirm?: string | null;

  /** The current password; `undefined` hides the «Different from the current one» line. */
  @Input() current?: string | null;

  readonly lengthParams = { min: PASSWORD_POLICY_MIN_LENGTH, max: PASSWORD_POLICY_MAX_LENGTH };

  readonly rules: Rule[] = [
    { key: 'length', label: 'Between {{min}} and {{max}} characters' },
    { key: 'uppercase', label: 'One uppercase letter' },
    { key: 'lowercase', label: 'One lowercase letter' },
    { key: 'digit', label: 'One number' },
    { key: 'special', label: 'One special character (. # ! $ …)' },
    { key: 'noRepeats', label: 'No identical characters in a row' },
    { key: 'noSpaces', label: 'No spaces' },
  ];

  get text(): string {
    return this.value ?? '';
  }

  get checks(): PasswordPolicyChecks {
    return passwordPolicyChecks(this.text);
  }

  get matches(): boolean {
    return this.text.length > 0 && this.text === (this.confirm ?? '');
  }

  get different(): boolean {
    return this.text.length > 0 && this.text !== (this.current ?? '');
  }

  get strength(): 0 | 1 | 2 | 3 {
    return passwordStrength(this.checks, this.text);
  }

  get strengthLabel(): string {
    return ['', 'Weak', 'Medium', 'Strong'][this.strength];
  }
}
