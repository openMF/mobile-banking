/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TransfersPage } from './transfers.page';
import { FormBuilder } from '@angular/forms';
import type { ChangeDetectorRef } from '@angular/core';

describe('TransfersPage (C2, C3, C4)', () => {
  let component: TransfersPage;
  let clientsService: any;
  let stepUpService: any;
  let helpersService: any;
  let modalController: any;
  let translate: any;

  beforeEach(() => {
    clientsService = {
      accountTransfersTemplate: () => ({}),
      getBeneficiariesEXT: () => Promise.resolve([]),
      getPersonalInfo: () => Promise.resolve({}),
      getLoginInfo: () => Promise.resolve({}),
      getSavingsAccounts: () => Promise.resolve([]),
      getBanks: () => Promise.resolve([]),
      accountTransfers: () => Promise.resolve({})
    };
    stepUpService = {
      getConfig: () => Promise.resolve({ enabled: false, protectedActions: [] }),
      startChallenge: () => Promise.resolve({})
    };
    helpersService = {
      showErrorMessage: () => Promise.resolve(),
      presentLoading: () => Promise.resolve(),
      hideLoading: () => Promise.resolve(),
      showAlert: () => Promise.resolve()
    };
    modalController = {
      create: () => Promise.resolve({ present: () => Promise.resolve(), onDidDismiss: () => Promise.resolve({ data: null }) })
    };
    translate = {
      instant: (key: string) => key,
      get: () => Promise.resolve({})
    };
    const formBuilder = new FormBuilder();
    const cdr: ChangeDetectorRef = {} as ChangeDetectorRef;

    component = new TransfersPage(
      formBuilder,
      modalController,
      helpersService,
      translate,
      {} as any,
      clientsService,
      {} as any,
      {} as any,
      {} as any,
      cdr,
      stepUpService,
      { getStatus: () => Promise.reject(new Error('not available')) } as any
    );
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // C3: clasificación por source, no por longitud
  it('isBeneficiaryTpt: true cuando source === tpt', () => {
    const b = { source: 'tpt' } as any;
    expect((component as any).isBeneficiaryTpt(b)).toBeTrue();
  });

  it('isBeneficiaryTpt: false cuando source === own aunque tenga 18 dígitos', () => {
    const b = { source: 'own', accountNumber: '000000000000000000' } as any;
    expect((component as any).isBeneficiaryTpt(b)).toBeFalse();
  });

  // C4: makeTransfer sin body → no envía POST y muestra error
  it('makeTransfer sin body: no llama a accountTransfers y muestra error', () => {
    // Deben ser espías: con funciones simples, toHaveBeenCalled lanza «Expected a spy».
    spyOn(clientsService, 'accountTransfers').and.callThrough();
    spyOn(helpersService, 'showErrorMessage').and.callThrough();
    (component as any).makeTransfer('token-xyz');
    expect(clientsService.accountTransfers).not.toHaveBeenCalled();
    expect(helpersService.showErrorMessage).toHaveBeenCalledWith(
      'We could not prepare the transfer',
      'Choose another source account and try again.'
    );
  });
});
