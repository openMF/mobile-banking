/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormBuilder } from '@angular/forms';
import { of } from 'rxjs';
import { TransfersPage } from './transfers.page';

/**
 * Transferencias 7x24 (12-dic-2026): ningún día ni hora bloquea el flujo. Fuera del antiguo
 * «Horario de Servicio» (SPEI L-V 9:00-17:30, terceros L-V 9:00-20:00) se llega a la hoja de revisión.
 */
describe('TransfersPage: sin restricción de horario (7x24)', () => {
  let helpersService: jasmine.SpyObj<any>;
  let modalController: jasmine.SpyObj<any>;
  let page: TransfersPage;

  const build = () => new TransfersPage(
    new FormBuilder() as any,
    modalController,
    helpersService,
    { get: () => of({}), instant: (k: string) => k } as any,
    jasmine.createSpyObj('Router', ['navigate']),
    {} as any,
    {} as any,
    {} as any,
    { get: () => Promise.resolve({}) } as any,
    { markForCheck: () => undefined } as any,
    {} as any,
    { getStatus: () => Promise.reject(new Error('not available')) } as any
  );

  const prepare = (accountNumber: string) => {
    (page as any).accountSelected = { accountNo: '000000001', accountBalance: 1000 };
    (page as any).beneficiarieSelected = { name: 'DESTINO', accountNumber, transferLimit: 50000 };
    page.transferForm.patchValue({ transferAmount: '100.00', concept: 'PAGO LUZ', transferDescription: '' });
  };

  beforeEach(() => {
    jasmine.clock().install();
    helpersService = jasmine.createSpyObj('HelpersService', ['showAlert', 'showErrorMessage', 'presentLoading', 'hideLoading']);
    // La hoja de revisión se cancela: la prueba solo comprueba que se llega a ella (no se envía nada).
    const sheet = { present: () => Promise.resolve(), onDidDismiss: () => Promise.resolve({ data: { confirm: false } }) };
    modalController = jasmine.createSpyObj('ModalController', ['create']);
    modalController.create.and.returnValue(Promise.resolve(sheet));
    page = build();
  });

  afterEach(() => jasmine.clock().uninstall());

  const cases: Array<[string, Date, string]> = [
    ['domingo 23:30, SPEI', new Date(2026, 11, 13, 23, 30), '002180032240946700'],
    ['sábado 06:00, terceros (TPT)', new Date(2026, 11, 12, 6, 0), '000000030'],
    ['martes 21:15, terceros (TPT)', new Date(2026, 11, 15, 21, 15), '000000030'],
    ['1 de enero 03:00, SPEI', new Date(2027, 0, 1, 3, 0), '012180001234567890'],
  ];

  for (const [label, when, account] of cases) {
    it(`${label}: llega a la hoja de revisión sin alerta de horario`, async () => {
      jasmine.clock().mockDate(when);
      prepare(account);

      await page.onMakeTransfer();

      expect(helpersService.showAlert).not.toHaveBeenCalled();
      expect(modalController.create).toHaveBeenCalledTimes(1);
      expect(page.isSubmitting).toBeFalse();
    });
  }
});
