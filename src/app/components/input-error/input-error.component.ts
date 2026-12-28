/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, Input, ChangeDetectionStrategy } from '@angular/core';
import { UntypedFormControl } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';

enum ErrorMessages {
  required = 'This field is required',
  min = 'The minimum number is {{value}}',
  max = 'The maximum number is {{value}}',
  minlength = 'The minimum length of this field is {{value}}',
  phoneNumber = 'The phone number must contain 10 digits',
  email = 'The email format is invalid',
  mustMatch = 'Passwords do not match',
  curp = 'The curp is invalid',
  fullName = 'Write the first name and the last name.',
  share = 'Write a percentage from 25 to 100, with up to two decimals.',
  companyRfc = 'The RFC is not valid. Use the 12-character RFC of the company.',
  accountNumber = 'The account number is invalid',
  password = 'The password does not meet the security policy. Check the requirements.',
  passwordPolicy = 'The password does not meet the security policy. Check the requirements.',
  beneficiaryAlreadyRegistered = 'The beneficiary name is already registered. Choose another.',
  beneficiaryAccountAlreadyRegistered = 'The beneficiary account is already registered. Choose another.',
  ownAccountAlreadyRegistered = 'You cannot register your own accounts.',
  accountNotFound = 'We could not find this account. Check the number and the account type.',
  clabeInvalid = 'The CLABE is not valid. Check its digits.',
  otherBanksUnavailable = 'Other banks are not available right now.',
  transferAmountLimit = 'Amount greather than transfer limit of {{value}}',
  transferAmountExceeded = 'Transfer amount greather than account balance',
  integer = "You must write an integer",
  text = 'You must write text',
  rfc = 'The RFC is invalid',
  issueNumber = 'There are 2 digits in front of your credential',
  electorKey = 'There are 18 digits in front of your credential',
  numberIne = 'There are 13 digits on the back of your credential',
  yearIne = 'There are 4 digits in front of your credential',
  passwordRepeatLetters = 'The password must not contain more than 2 consecutive equal numbers and/or letters',
  passwordContainsÑ = 'The password must not contain the letter Ñ',
  passwordContainsBlanks = 'The password must not contain blanks',
  passwordSpecialCharacters = 'The password must not contain special characters',
  passwordContainsRepeatAscNumbers = 'The password must not contain more than 2 ascending numbers',
  passwordContainsRepeatDesNumbers = 'The password must not contain more than 2 descending numbers',
  passwordContainsInstitutionName = 'The password should not contain the name of the institution',
  passwordContainsRepeatAscLetters = 'The password must not contain more than 2 ascending letters',
  passwordStartLetter = 'The password must start with a letter',
  clientNumber = 'The client number is invalid',
  externalId = 'Enter the number of your CURP, RFC, INE or passport (6 to 20 letters or numbers)',
}

@Component({
    selector: 'app-input-error',
    templateUrl: './input-error.component.html',
    styleUrls: ['./input-error.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class InputErrorComponent implements OnInit {

  public params: any = {};

  @Input() color = 'var(--ion-color-danger)';

  @Input() colorClass: string = null;

  @Input() control: UntypedFormControl;

  constructor(protected translate: TranslateService) { }

  ngOnInit() {
    //console.log('control', this.control);
    //this.control.valueChanges.subscribe(() => console.log(this.control));
    if (this.colorClass) {
      this.color = '';
    }
  }

  get hasError(): any {
    return this.control && this.control.dirty && this.control.errors;
  }

  get messageError(): string {
    if (!this.hasError) {
      return '';
    }
    const keys: string[] = Object.keys(this.control.errors);

    switch (keys[0]) {
      case 'minlength':
        this.params.value = this.control.errors[keys[0]].requiredLength;
        break;

      default:
        this.params.value = this.control.errors[keys[0]][keys[0]];
        break;
    }

    return ErrorMessages[keys[0]];

  }

}
