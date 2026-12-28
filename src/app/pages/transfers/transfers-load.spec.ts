/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { TransfersPage } from './transfers.page';

/**
 * Carga de la pantalla de transferencias (corrección del 07-dic-2026):
 * - las APIs de staff (/beneficiaries/ext, /codes/BANKS) pueden responder 401/403: la pantalla sigue con
 *   cuentas propias y beneficiarios TPT, muestra un aviso dentro del paso 2 y no abre alertas;
 * - si falla lo indispensable (templates), se muestra el estado de error en pantalla con «Reintentar».
 */
describe('TransfersPage: carga resiliente', () => {
  const unauthorized = () => throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }));
  const option = (accountId: number, accountNo: string) => ({
    accountId, accountNo, accountType: { id: 2, code: 'accountType.savings', value: 'Savings Account' },
    clientId: 2, clientName: 'CLIENTE PRUEBA', officeId: 1, officeName: 'Head Office'
  });

  let clientsService: jasmine.SpyObj<any>;
  let helpersService: jasmine.SpyObj<any>;
  let router: jasmine.SpyObj<any>;
  let page: TransfersPage;

  const build = () => new TransfersPage(
    new FormBuilder() as any,
    {} as any,
    helpersService,
    { get: () => of({ 'Own Account': 'Cuenta propia', 'Own Loan': 'Préstamo propio' }), instant: (k: string) => k } as any,
    router,
    clientsService,
    {} as any,
    {} as any,
    { get: () => Promise.resolve({}) } as any,
    { markForCheck: () => undefined } as any,
    {} as any,
    { getStatus: () => Promise.reject(new Error('not available')) } as any
  );

  beforeEach(() => {
    clientsService = jasmine.createSpyObj('ClientsService', [
      'accountTransfersTemplate', 'getBeneficiariesTPT', 'getBeneficiariesEXT', 'getPersonalInfo', 'getLoginInfo', 'getBanks', 'getSavingsAccounts'
    ]);
    clientsService.accountTransfersTemplate.and.callFake((tpt?: boolean) => of(tpt
      ? { toAccountOptions: [option(30, '000000030')] }
      : { fromAccountOptions: [option(1, '000000001')], toAccountOptions: [option(1, '000000001'), option(2, '000000002')] }));
    clientsService.getBeneficiariesEXT.and.returnValue(of([{ id: 'e1', name: 'EXT', accountNumber: '002180032240946700', bankEntity: 2 }]));
    clientsService.getBeneficiariesTPT.and.returnValue(of([{ id: 77, name: 'Luis', accountNumber: '000000030', transferLimit: 5000 }]));
    clientsService.getBanks.and.returnValue(of([{ id: 2, description: 'BANAMEX' }]));
    clientsService.getPersonalInfo.and.returnValue(Promise.resolve({ displayName: 'Maria Elena' }));
    clientsService.getLoginInfo.and.returnValue(Promise.resolve({ clientId: 2, officeId: 1 }));
    clientsService.getSavingsAccounts.and.returnValue(Promise.resolve([{ id: 1, accountNo: '000000001', availableBalance: 100 }]));
    helpersService = jasmine.createSpyObj('HelpersService', ['showErrorMessage', 'presentLoading', 'hideLoading']);
    router = jasmine.createSpyObj('Router', ['navigate']);
    page = build();
  });

  it('todo responde: sin aviso, sin error y con EXT marcados como source ext', async () => {
    await (page as any).initialize();
    expect(page.loadError).toBeFalse();
    expect(page.extUnavailable).toBeFalse();
    const ext = page.savedAccounts.find((b: any) => b.accountNumber === '002180032240946700') as any;
    expect(ext.source).toBe('ext');
  });

  it('401 en /beneficiaries/ext y /codes/BANKS: la pantalla carga propias y TPT, aviso en línea, sin alerta', async () => {
    clientsService.getBeneficiariesEXT.and.returnValue(unauthorized());
    clientsService.getBanks.and.returnValue(unauthorized());

    await (page as any).initialize();

    expect(page.loadError).toBeFalse();
    expect(page.extUnavailable).toBeTrue();
    expect(page.flag).toBeTrue();
    expect(page.savedAccounts.some((b: any) => b.source === 'tpt' && b.accountNumber === '000000030')).toBeTrue();
    expect(page.savedAccounts.some((b: any) => b.source === 'own')).toBeTrue();
    expect(helpersService.showErrorMessage).not.toHaveBeenCalled();
  });

  it('un beneficiario TPT no es cuenta propia y trae su id, nombre y límite', async () => {
    await (page as any).initialize();
    const tpt = page.savedAccounts.find((b: any) => b.accountNumber === '000000030');
    expect(tpt).toEqual(jasmine.objectContaining({ isOwnAccount: false, id: 77, name: 'Luis', transferLimit: 5000 }));
    expect(page.savedAccounts.find((b: any) => b.accountNumber === '000000002').isOwnAccount).toBeTrue();
  });

  it('sin la lista de beneficiarios TPT se puede transferir, pero no editar', async () => {
    clientsService.getBeneficiariesTPT.and.returnValue(unauthorized());
    await (page as any).initialize();
    const tpt = page.savedAccounts.find((b: any) => b.accountNumber === '000000030');
    expect(page.loadError).toBeFalse();
    expect(tpt.isOwnAccount).toBeFalse();
    expect(tpt.id).toBeUndefined();
  });

  it('falla un template: estado de error en pantalla, sin alerta', async () => {
    clientsService.accountTransfersTemplate.and.callFake((tpt?: boolean) => tpt ? throwError(() => new HttpErrorResponse({ status: 500 })) : of({}));

    await (page as any).initialize();

    expect(page.loadError).toBeTrue();
    expect(page.flag).toBeTrue();
    expect(helpersService.showErrorMessage).not.toHaveBeenCalled();
  });

  it('Reintentar: vuelve a cargar y limpia el error y el aviso', async () => {
    clientsService.getBanks.and.returnValue(unauthorized());
    await (page as any).initialize();
    expect(page.extUnavailable).toBeTrue();

    clientsService.getBanks.and.returnValue(of([{ id: 2, description: 'BANAMEX' }]));
    await page.retryLoad();

    expect(page.extUnavailable).toBeFalse();
    expect(page.loadError).toBeFalse();
    expect(page.retrying).toBeFalse();
  });

  it('Volver al inicio navega al dashboard (no cierra sesión)', () => {
    page.goHome();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
  });
});
