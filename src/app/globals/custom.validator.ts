/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { AbstractControl, UntypedFormGroup } from '@angular/forms';
import { PASSWORD_POLICY_MIN_LENGTH, PASSWORD_POLICY_MAX_LENGTH, PASSWORD_POLICY_REGEX } from './constants/validation.constants';

export function ValidatePhoneNumber(control: AbstractControl) {
    if (!(/^[0-9]{10}$/.test(control.value))) {
        return { phoneNumber: true };
    }
    return null;
}

export function ValidateCurp(control: AbstractControl) {
    if (!(/^[a-zA-ZñÑ]{4}[\d]{6}(H|h|M|m)[a-zA-Z]{5}[a-zA-Z0-9]{2}$/.test(control.value))) {
        return { curp: true };
    }
    return null;
}

export function ValidateRfc(control: AbstractControl) {
    if (!control.value) {
        return null;
    } else if (!(/^[a-zA-Z]{4}[\d]{6}[a-zA-Z0-9]{3}$/.test(control.value))) {
        return { rfc: true };
    }
    return null;
}

export function ValidateRfcBoth(control: AbstractControl) {
    if (!control.value) {
        return null;
    } else if (!(/^[a-zA-Z]{3,4}[\d]{6}[a-zA-Z0-9]{3}$/.test(control.value))) {
        return { rfc: true };
    }
    return null;
}

export function ValidateClientNumber(control: AbstractControl) {
    if (!(/^([0-9]{8,10})$/.test(control.value))) {
        return { clientNumber: true };
    }
    return null;
}

export function ValidateNumberIne(control: AbstractControl) {
    if (!(/^([0-9]{13})$/.test(control.value))) {
        return { numberIne: true };
    }
    return null;
}

export function ValidateissueNumber(control: AbstractControl) {
    if (!(/^([0-9]{2})$/.test(control.value))) {
        return { issueNumber: true };
    }
    return null;
}

export function ValidateYear(control: AbstractControl) {
    if (!(/^([0-9]{4})$/.test(control.value))) {
        return { yearIne: true };
    }
    return null;
}

export function ValidateKeyIne(control: AbstractControl) {
    if (!control.value) {
        return null;
    } else if (!(/^[a-zA-Z]{6}[\d]{8}[H|M]{1}[a-zA-Z0-9]{3}$/.test(control.value))) {
        return { electorKey: true };
    }
    return null;
}

export function ValidateEmail(control: AbstractControl) {
    if  (control.value && !(/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(control.value))) {
        return { email: true };
    }
    return null;
}

export function ValidateMatch(controlName: string, matchingControlName: string) {
    return (formGroup: UntypedFormGroup) => {
        const control = formGroup.controls[controlName];
        const matchingControl = formGroup.controls[matchingControlName];

        if (matchingControl.errors && !matchingControl.errors.mustMatch) {
            return;
        }

        if (control.value !== matchingControl.value) {
            matchingControl.setErrors({ mustMatch: true });
        } else {
            matchingControl.setErrors(null);
        }
    }
}

/**
 * NEW password validator: the global policy (same as ValidatePasswordPolicy; kept under this name for the
 * forms that already use it). Sign-in fields must NOT use it (see validation.constants).
 */
export function ValidatePassword(control: AbstractControl) {
    return ValidatePasswordPolicy(control);
}

/** Each rule of the server password policy, for live checklists. */
export interface PasswordPolicyChecks {
    length: boolean;
    uppercase: boolean;
    lowercase: boolean;
    digit: boolean;
    special: boolean;
    noSpaces: boolean;
    noRepeats: boolean;
}

export function passwordPolicyChecks(value: string | null | undefined): PasswordPolicyChecks {
    const text = String(value ?? '');
    return {
        length: text.length >= PASSWORD_POLICY_MIN_LENGTH && text.length <= PASSWORD_POLICY_MAX_LENGTH,
        uppercase: /[A-Z]/.test(text),
        lowercase: /[a-z]/.test(text),
        digit: /\d/.test(text),
        special: /[^A-Za-z0-9_]/.test(text.replace(/\s/g, '')),
        noSpaces: !/\s/.test(text),
        noRepeats: !/(.)\1/.test(text)
    };
}

/** Advisory level for the strength meter: 3 only when every policy rule is met, 2 when most are, 1 otherwise. */
export function passwordStrength(checks: PasswordPolicyChecks, value: string | null | undefined): 0 | 1 | 2 | 3 {
    if (!value) {
        return 0;
    }
    const met = Object.values(checks).filter(Boolean).length;
    const total = Object.keys(checks).length;
    if (met === total) {
        return 3;
    }
    return met >= total - 2 ? 2 : 1;
}

/** New-password validator with the server policy (PASSWORD_POLICY_REGEX). Error key: `passwordPolicy`. */
export function ValidatePasswordPolicy(control: AbstractControl) {
    if (!control.value) {
        return { required: true };
    }
    return PASSWORD_POLICY_REGEX.test(control.value) ? null : { passwordPolicy: true };
}

export function ValidateInteger(control: AbstractControl) {
    if (!(/^[1-9]\d*$/.test(control.value))) {
        return { integer: true };
    }
    return null;
}

export function ValidateText(control: AbstractControl) {
    if (!(/^[A-Za-znÑäÄëËïÏöÖüÜáéíóúáéíóúÁÉÍÓÚÂÊÎÔÛâêîôûàèìòùÀÈÌÒÙ\s]*$/.test(control.value))) {
        return { text: true };
    }
    return null;
}

export function ValidateBeneficiarieName(control: AbstractControl) {
    // TODO borrar el de parametro 9 porque las cuentas del banco siempre van a ser de 11, se dejo asi para las pruebas en un comienzo
    if ((`${control.value}`).length === 9 || (`${control.value}`).length === 11 || (`${control.value}`).length === 16 || (`${control.value}`).length === 18) {
        return null;
    }
    return { accountNumber: true };
}

export function ValidateTransferAmountLimit(controlName: string, transferLimit: number) {
    return (formGroup: UntypedFormGroup) => {
        const control = formGroup.controls[controlName];
        if (!control.value) { return null }
        if (parseFloat(control.value.replace(/,/g, '')) > transferLimit)
            {control.setErrors({ transferAmountLimit: { transferAmountLimit: `$${transferLimit.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}` } });}
        return null;
    }
}