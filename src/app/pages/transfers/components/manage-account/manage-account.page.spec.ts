/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of, throwError } from 'rxjs';
import { BRAND } from '@core/brand/brand';
import { validateClabe } from '../../transfer-helpers';
import { LOAN_ACCOUNT, ManageAccountPage, type Bank } from './manage-account.page';
import { findBankOfClabe } from './manage-account-helpers';

/** CLABE con el dígito verificador correcto. */
const clabe = (first17: string) => first17 + '0123456789'.split('').find(d => validateClabe(first17 + d).ok);
const OTHER_BANK = '002180032240946700';
const BANKS = [{ id: 40, name: '40012', description: 'BBVA' }, { id: 41, name: 'X', description: 'Citibanamex' }] as Bank[];

describe('ManageAccountPage', () => {
  let page: ManageAccountPage;
  let clients: any;
  let helpers: any;
  let flow: any;
  let modal: any;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const controls = () => page.form.controls;

  const build = async (data: Record<string, unknown> = {}, banks: any = of(BANKS)) => {
    clients = jasmine.createSpyObj('ClientsService', [
      'getBanks', 'postBeneficiariesTPT', 'putBeneficiariesTPT', 'postBeneficiariesEXT', 'putBeneficiariesEXT'
    ]);
    clients.getBanks.and.returnValue(banks);
    clients.postBeneficiariesTPT.and.returnValue(of({ resourceId: 9 }));
    clients.putBeneficiariesTPT.and.returnValue(of({}));
    clients.postBeneficiariesEXT.and.returnValue(of({ resourceId: 5 }));
    clients.putBeneficiariesEXT.and.returnValue(of({}));
    helpers = jasmine.createSpyObj('HelpersService', ['showErrorMessage']);
    flow = jasmine.createSpyObj('TransactionAuthorizationFlowService', ['authorizeIfRequired']);
    flow.authorizeIfRequired.and.returnValue(Promise.resolve({ kind: 'authorized', token: 'tok' }));
    modal = jasmine.createSpyObj('ModalController', ['dismiss']);
    const user = {
      myAccounts: [{ accountNumber: '000000001' }],
      beneficiaries: [
        { id: 1, name: 'Ana Torres', accountNumber: '000000001', isOwnAccount: true },
        { id: 7, name: 'Luis', accountNumber: '000000030', isOwnAccount: false }
      ]
    };
    page = new ManageAccountPage(
      modal, { data: { type: 'Create', returnToTransfer: true, ...data } } as any, clients, user as any, helpers, flow,
      { markForCheck: () => undefined } as any
    );
    page.ngOnInit();
    await tick();
  };

  const fill = (accountNumber = '000000012') => {
    controls().accountNumber.setValue(accountNumber);
    controls().name.setValue(' Mamá ');
    controls().transferLimit.setValue('500');
  };

  /** Rechazo como lo manda Fineract: código genérico arriba y el concreto en errors[0]. */
  const reject = (status: number, code: string) => throwError(() => ({
    status, error: { userMessageGlobalisationCode: 'validation.msg.domain.rule.violation', errors: [{ userMessageGlobalisationCode: code }] }
  }));

  it('acepta cuentas de 9 y 11 dígitos de la institución y no toca el nombre', async () => {
    await build();
    for (const number of ['000000012', '40000000012']) {
      fill(number);
      expect(page.kind).toBe('own');
      expect(controls().name.value).toBe(' Mamá ');
      expect(page.canSave).toBeTrue();
    }
    controls().accountNumber.setValue('0000000123');
    expect(page.canSave).toBeFalse();
  });

  it('un número a medias no se marca hasta salir del campo; una CLABE mala, en seguida', async () => {
    await build();
    controls().accountNumber.setValue('0000');
    expect(page.showError('accountNumber')).toBeFalse();
    controls().accountNumber.markAsTouched();
    expect(page.showError('accountNumber')).toBeTrue();
    controls().accountNumber.markAsUntouched();
    controls().accountNumber.setValue('002180032240946701');
    expect(controls().accountNumber.errors).toEqual({ clabeInvalid: true });
    expect(page.showError('accountNumber')).toBeTrue();
  });

  it('pegar con espacios deja solo los dígitos', async () => {
    await build();
    page.onAccountInput('002 180 03224094670 0');
    expect(controls().accountNumber.value).toBe(OTHER_BANK);
  });

  it('rechaza cuentas propias, cuentas y nombres repetidos; el nombre del titular propio sí se puede usar', async () => {
    await build();
    controls().accountNumber.setValue('000000001');
    expect(controls().accountNumber.errors).toEqual({ ownAccountAlreadyRegistered: true });
    controls().accountNumber.setValue('000000030');
    expect(controls().accountNumber.errors).toEqual({ beneficiaryAccountAlreadyRegistered: true });
    controls().name.setValue('LUIS ');
    expect(controls().name.errors).toEqual({ beneficiaryAlreadyRegistered: true });
    controls().name.setValue('Ana Torres');
    expect(controls().name.valid).toBeTrue();
  });

  it('el límite tiene que ser mayor que cero', async () => {
    await build();
    fill();
    page.onLimitInput('0');
    expect(page.canSave).toBeFalse();
    page.onLimitInput('1,500');
    expect(controls().transferLimit.value).toBe('1500');
    expect(page.canSave).toBeTrue();
  });

  it('alta: autoriza exactamente lo que envía, sin oficina, y devuelve el beneficiario', async () => {
    await build();
    fill();
    await page.submit();
    const [action, payload] = flow.authorizeIfRequired.calls.mostRecent().args;
    const [body, token] = clients.postBeneficiariesTPT.calls.mostRecent().args;
    const { locale, ...sent } = body;
    expect(action).toBe('ADD_BENEFICIARY');
    expect(locale).toBe('es');
    expect(payload).toEqual(sent);
    expect(sent).toEqual({ paymentType: 'SAME_BANK', currency: 'MXN', name: 'Mamá', accountNumber: '000000012', accountType: 2, transferLimit: 500 });
    expect(token).toBe('tok');
    expect(page.saving).toBeFalse();
    expect(modal.dismiss).toHaveBeenCalledWith({ returnToTransfer: true, beneficiary: { id: 9, accountNumber: '000000012', source: 'tpt' } });
  });

  it('se puede registrar un préstamo', async () => {
    await build();
    fill();
    controls().accountType.setValue(page.loan);
    await page.submit();
    expect(clients.postBeneficiariesTPT.calls.mostRecent().args[0].accountType).toBe(1);
  });

  it('una CLABE de la institución se registra con el número de cuenta que lleva dentro', async () => {
    await build();
    fill(clabe(`${BRAND.institution.speiClabePrefix}18040000000012`));
    expect(page.kind).toBe('own');
    await page.submit();
    const body = clients.postBeneficiariesTPT.calls.mostRecent().args[0];
    expect(body.accountNumber).toBe('40000000012');
    expect(body.accountType).toBe(2);
  });

  it('otro banco: guarda el banco deducido de la CLABE', async () => {
    await build();
    fill(OTHER_BANK);
    expect(page.kind).toBe('other');
    expect(page.participantName).toBe('Citibanamex');
    expect(page.chooseBank).toBeFalse();
    await page.submit();
    expect(clients.postBeneficiariesEXT.calls.mostRecent().args[0]).toEqual({
      locale: 'es', name: 'Mamá', alias: '', accountNumber: OTHER_BANK, bankEntity: 41, accountType: 2, transferLimit: 500
    });
    expect(clients.postBeneficiariesTPT).not.toHaveBeenCalled();
    expect(modal.dismiss.calls.mostRecent().args[0].beneficiary.source).toBe('ext');
  });

  it('otro banco sin coincidencia: hay que elegirlo, y cambiar de banco borra la elección', async () => {
    await build();
    fill(clabe('01418003224094670'));
    expect(page.chooseBank).toBeTrue();
    expect(page.canSave).toBeFalse();
    controls().bankId.setValue(40);
    expect(page.canSave).toBeTrue();
    controls().accountNumber.setValue(clabe('02118003224094670'));
    expect(controls().bankId.value).toBeNull();
  });

  it('sin el catálogo de bancos solo se bloquean los otros bancos', async () => {
    await build({}, reject(401, ''));
    fill();
    expect(page.canSave).toBeTrue();
    controls().accountNumber.setValue(OTHER_BANK);
    expect(controls().accountNumber.errors).toEqual({ otherBanksUnavailable: true });
    expect(helpers.showErrorMessage).not.toHaveBeenCalled();
  });

  it('el banco se busca por clave o por nombre exacto, nunca por aproximación', () => {
    expect(findBankOfClabe('012180032240946700', BANKS)?.id).toBe(40);
    expect(findBankOfClabe(OTHER_BANK, [{ id: 1, name: 'A', description: 'Citibanamex Seguros' }] as Bank[])).toBeNull();
  });

  it('cambio: autoriza y envía solo el nombre y el límite', async () => {
    await build({ type: 'Update', id: 7, name: 'Luis', accountNumber: '000000030', transferLimit: 900, accountType: { id: 1 }, source: 'tpt' });
    expect(page.canSave).toBeTrue();
    expect(controls().accountType.value).toBe(1);
    expect(clients.getBanks).not.toHaveBeenCalled();
    controls().name.setValue('Luis G');
    controls().transferLimit.setValue('500');
    await page.submit();
    expect(flow.authorizeIfRequired.calls.mostRecent().args.slice(0, 2))
      .toEqual(['UPDATE_BENEFICIARY', { beneficiaryId: 7, name: 'Luis G', transferLimit: 500 }]);
    expect(clients.putBeneficiariesTPT).toHaveBeenCalledWith({ name: 'Luis G', transferLimit: 500 }, '7', 'tok');
  });

  it('cambio de otro banco: usa su propio servicio', async () => {
    await build({ type: 'Update', id: 5, name: 'Eva', accountNumber: OTHER_BANK, transferLimit: 900, source: 'ext' });
    await page.submit();
    expect(clients.putBeneficiariesEXT).toHaveBeenCalledWith({ name: 'Eva', transferLimit: 900 }, '5');
    expect(flow.authorizeIfRequired).not.toHaveBeenCalled();
  });

  it('cancelar el NIP no envía nada; ir a Ajustes cierra la pantalla', async () => {
    await build();
    fill();
    flow.authorizeIfRequired.and.returnValue(Promise.resolve({ kind: 'stopped', leaving: false }));
    await page.submit();
    expect(modal.dismiss).not.toHaveBeenCalled();
    expect(page.saving).toBeFalse();
    flow.authorizeIfRequired.and.returnValue(Promise.resolve({ kind: 'stopped', leaving: true }));
    await page.submit();
    expect(modal.dismiss).toHaveBeenCalledTimes(1);
    expect(clients.postBeneficiariesTPT).not.toHaveBeenCalled();
  });

  it('el NIP no protege la operación → se envía sin token', async () => {
    await build();
    fill();
    flow.authorizeIfRequired.and.returnValue(Promise.resolve({ kind: 'not-required' }));
    await page.submit();
    expect(clients.postBeneficiariesTPT.calls.mostRecent().args[1]).toBeUndefined();
  });

  it('un rechazo del NIP se explica', async () => {
    await build();
    fill();
    clients.postBeneficiariesTPT.and.returnValue(throwError(() => ({
      status: 403, error: { userMessageGlobalisationCode: 'error.msg.selfservice.transaction.authorization.expired' }
    })));
    await page.submit();
    expect(helpers.showErrorMessage).toHaveBeenCalledWith('Transaction PIN', 'Your verification expired. Try again.');
    expect(modal.dismiss).not.toHaveBeenCalled();
  });

  it('nombre repetido y cuenta inexistente salen en su campo y se quitan al corregir', async () => {
    await build();
    fill();
    clients.postBeneficiariesTPT.and.returnValue(reject(403, 'error.msg.beneficiary.duplicate.name'));
    await page.submit();
    expect(controls().name.errors).toEqual({ beneficiaryAlreadyRegistered: true });
    controls().name.setValue('Mamá 2');
    clients.postBeneficiariesTPT.and.returnValue(reject(403, 'error.msg.beneficiary.invalid.account.details.with.officeName.null.accountNumber.000000012'));
    await page.submit();
    expect(controls().accountNumber.errors).toEqual({ accountNotFound: true });
    expect(page.showError('accountNumber')).toBeTrue();
    controls().accountNumber.setValue('000000013');
    expect(controls().accountNumber.valid).toBeTrue();
    expect(helpers.showErrorMessage).not.toHaveBeenCalled();
  });

  it('si la cuenta no existe con ese tipo, cambiar el tipo permite volver a intentar', async () => {
    await build();
    fill();
    clients.postBeneficiariesTPT.and.returnValue(reject(403, 'error.msg.beneficiary.invalid.account.details.with.accountNumber'));
    await page.submit();
    expect(page.canSave).toBeFalse();
    controls().accountType.setValue(LOAN_ACCOUNT);
    expect(controls().accountNumber.valid).toBeTrue();
    expect(page.canSave).toBeTrue();
  });

  it('un corte de red no se reintenta ni abre otro aviso', async () => {
    await build();
    fill();
    clients.postBeneficiariesTPT.and.returnValue(reject(0, ''));
    await page.submit();
    expect(clients.postBeneficiariesTPT).toHaveBeenCalledTimes(1);
    expect(helpers.showErrorMessage).not.toHaveBeenCalled();
    expect(page.saving).toBeFalse();
  });
});
