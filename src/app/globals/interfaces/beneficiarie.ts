/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// eslint-disable-next-line max-classes-per-file
export class AccountType {
    id: number;

    code: string;

    value: string;

    constructor(id?: number, code?: string, value?: string) {
        this.id = id || 0;
        this.code = code || '';
        this.value = value || '';
    }
}

// eslint-disable-next-line max-classes-per-file
export class Beneficiarie {
    id: number;

    name: string;

    alias: string;

    accountId: number;

    accountNumber: string;

    accountType: AccountType;

    clientId: number;

    clientName: string;

    officeId: number;

    officeName: string;

    transferLimit: number;

    bankEntity: number;

    color: '' | 'light';

    selected: boolean;

    isOwnAccount = false;

    source?: 'own' | 'tpt' | 'ext';

    /** Product of the destination account (template `productName`); shown on the «Para» card. */
    productName?: string;

    // construtor para beneficiarios que son la misma cuenta del usuario
    constructor(
        pName: string,
        pAlias: string,
        pAccountId: number,
        pAccountNumber: string,
        pAccountType: number | AccountType,
        pClientId: number,
        pClientName: string,
        pOfficeId: number,
        pOfficeName: string,
        pSource?: 'own' | 'tpt' | 'ext'
    ) {
        this.name = pName;

        this.alias = pAlias;

        this.accountId = pAccountId;

        this.accountNumber = pAccountNumber;

        this.accountType = new AccountType();

        if (typeof pAccountType === 'object') {
            this.accountType.id = pAccountType.id;
            this.accountType.code = pAccountType.code || '';
            this.accountType.value = pAccountType.value || '';
        } else {
            this.accountType.id = pAccountType;
        }

        this.clientId = pClientId;

        this.clientName = pClientName;

        this.officeId = pOfficeId;

        this.officeName = pOfficeName;

        this.transferLimit = 10000000;

        this.color = '';

        this.selected = false;

        this.isOwnAccount = true;

        this.source = pSource || 'own';
    }
}
