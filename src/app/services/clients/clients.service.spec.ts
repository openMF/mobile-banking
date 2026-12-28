/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Storage } from '@ionic/storage-angular';
import { TranslateService } from '@ngx-translate/core';

import { ClientsService } from './clients.service';
import { ENDPOINTS } from '@globals/endpoints';
import { environment } from '@env';
import { of } from 'rxjs';

const storageMock = {
  create: () => Promise.resolve(),
  get: () => Promise.resolve(null),
  set: () => Promise.resolve(),
  remove: () => Promise.resolve(),
  clear: () => Promise.resolve()
};

const translateMock = {} as TranslateService;

describe('ClientsService', () => {
  let service: ClientsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [ClientsService, { provide: Storage, useValue: storageMock }, { provide: TranslateService, useValue: translateMock }]
    });
    service = TestBed.inject(ClientsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('postSelfEnrollment: POST /self/registration/client-user (no /api/v1) and reads the text answer', () => {
    let answer: string | undefined;
    const body = { username: '000000004' } as never;
    service.postSelfEnrollment(body).subscribe(r => (answer = r));
    const req = http.expectOne(ENDPOINTS.selfEnrollment);
    // The base URL depends on the active brand; only the path after it is fixed.
    expect(ENDPOINTS.selfEnrollment.startsWith(environment.baseUrl)).toBeTrue();
    expect(ENDPOINTS.selfEnrollment).toMatch(/\/self\/registration\/client-user$/);
    expect(ENDPOINTS.selfEnrollment).not.toContain('/api/v1');
    expect(req.request.method).toBe('POST');
    expect(req.request.responseType).toBe('text');
    expect(req.request.body).toBe(body);
    req.flush('Self service request created.');
    expect(answer).toBe('Self service request created.');
  });

  it('postConfirmEnrollment: sends the code as externalAuthenticationToken', () => {
    service.postConfirmEnrollment('123456').subscribe();
    const req = http.expectOne(ENDPOINTS.selfEnrollmentConfirm);
    // The base URL depends on the active brand; only the path after it is fixed.
    expect(ENDPOINTS.selfEnrollmentConfirm.startsWith(environment.baseUrl)).toBeTrue();
    expect(ENDPOINTS.selfEnrollmentConfirm).toMatch(/\/self\/registration\/client-user\/confirm$/);
    expect(ENDPOINTS.selfEnrollmentConfirm).not.toContain('/api/v1');
    expect(req.request.body).toEqual({ externalAuthenticationToken: '123456' });
    req.flush({ resourceId: 7 });
  });

  it('accountTransfers: POST /self/accounttransfers sin type ni X-Step-Up-Token (cuentas propias)', () => {
    const body = {
      fromOfficeId: 1, fromClientId: 2, fromAccountId: 10, fromAccountType: 2,
      toOfficeId: 1, toClientId: 7, toAccountId: 31, toAccountType: 2,
      transferAmount: 1.00, transferDate: '06 December 2026',
      transferDescription: 'Pago de renta - REF 1234567',
      dateFormat: 'dd MMMM yyyy', locale: 'en'
    };
    service.accountTransfers(body).subscribe();

    const req = http.expectOne(ENDPOINTS.accountTransfers);
    expect(req.request.method).toBe('POST');
    expect(req.request.urlWithParams).toBe(ENDPOINTS.accountTransfers);
    expect(req.request.headers.has('X-Step-Up-Token')).toBeFalse();
    expect(req.request.body).toEqual(body);
    expect(req.request.body.type).toBeUndefined();
    expect(req.request.body.channel).toBeUndefined();
    expect(req.request.body.note).toBeUndefined();
    req.flush({ resourceId: 123 });
  });

  it('accountTransfers TPT: POST /self/accounttransfers?type=tpt con X-Step-Up-Token', () => {
    const body = {
      fromOfficeId: 1, fromClientId: 2, fromAccountId: 10, fromAccountType: 2,
      toOfficeId: 1, toClientId: 7, toAccountId: 31, toAccountType: 2,
      transferAmount: 1.00, transferDate: '06 December 2026',
      transferDescription: 'Transferencia - REF 0012345',
      dateFormat: 'dd MMMM yyyy', locale: 'en'
    };
    service.accountTransfers(body, { tpt: true, stepUpToken: 'step-up-token-xyz' }).subscribe();

    const req = http.expectOne(`${ENDPOINTS.accountTransfers}?type=tpt`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-Step-Up-Token')).toBe('step-up-token-xyz');
    expect(req.request.body).toEqual(body);
    expect(req.request.body.type).toBeUndefined();
    req.flush({ resourceId: 456 });
  });

  it('accountTransfers: never sends type/channel/note in the body', () => {
    const body = {
      fromOfficeId: 1, fromClientId: 2, fromAccountId: 10, fromAccountType: 2,
      toOfficeId: 1, toClientId: 7, toAccountId: 31, toAccountType: 2,
      transferAmount: 1.00, transferDate: '06 December 2026',
      transferDescription: 'Test',
      dateFormat: 'dd MMMM yyyy', locale: 'en',
      type: 'tpt', channel: 'Mobile', note: 'should not be sent'
    };
    service.accountTransfers(body).subscribe();

    const req = http.expectOne(ENDPOINTS.accountTransfers);
    expect(req.request.body.type).toBeUndefined();
    expect(req.request.body.channel).toBeUndefined();
    expect(req.request.body.note).toBeUndefined();
    expect(req.request.body.transferDescription).toBe('Test');
    req.flush({ resourceId: 789 });
  });

  it('accountTransfersTemplate: GET /self/accounttransfers/template (sin type)', () => {
    service.accountTransfersTemplate(false).subscribe();

    const req = http.expectOne(ENDPOINTS.accountTransfersTemplate);
    expect(req.request.method).toBe('GET');
    expect(req.request.urlWithParams).toBe(ENDPOINTS.accountTransfersTemplate);
    req.flush({ fromAccountOptions: [], toAccountOptions: [] });
  });

  it('accountTransfersTemplate: GET /self/accounttransfers/template?type=tpt (TPT)', () => {
    service.accountTransfersTemplate(true).subscribe();

    const req = http.expectOne(`${ENDPOINTS.accountTransfersTemplate}?type=tpt`);
    expect(req.request.method).toBe('GET');
    req.flush({ fromAccountOptions: [], toAccountOptions: [] });
  });

  it('beneficiarios TPT: X-Transaction-Authorization solo cuando hay token del NIP', () => {
    service.postBeneficiariesTPT({ name: 'Ana' }, 'tok').subscribe();
    service.putBeneficiariesTPT({ name: 'Ana' }, '7', 'tok').subscribe();
    service.deleteBeneficiarieTPT('7', 'tok').subscribe();
    service.deleteBeneficiarieTPT('8').subscribe();
    const post = http.expectOne(ENDPOINTS.beneficiariesTpt);
    expect(post.request.headers.get('X-Transaction-Authorization')).toBe('tok');
    post.flush({});
    http.match(`${ENDPOINTS.beneficiariesTpt}/7`).forEach(req => {
      expect(req.request.headers.get('X-Transaction-Authorization')).toBe('tok');
      req.flush({});
    });
    const plain = http.expectOne(`${ENDPOINTS.beneficiariesTpt}/8`);
    expect(plain.request.headers.has('X-Transaction-Authorization')).toBeFalse();
    plain.flush({});
  });

  it('getCompanyTypes: GET /self/registration/company-types', () => {
    const types = [{ id: 78, name: 'SOCIEDAD ANONIMA', position: 0 }];
    let answer: unknown;
    service.getCompanyTypes().subscribe(r => (answer = r));
    const req = http.expectOne(ENDPOINTS.companyTypes);
    expect(req.request.method).toBe('GET');
    expect(ENDPOINTS.companyTypes).toMatch(/\/self\/registration\/company-types$/);
    req.flush(types);
    expect(answer).toEqual(types);
  });

  describe('accounts of the client', () => {
    const NONE = { groupLoanIndividualMonitoringAccounts: [], guarantorAccounts: [], workingCapitalLoanAccounts: [] };
    const URL = ENDPOINTS.accounts.replace('{clientId}', '7');
    let store: jasmine.Spy;

    beforeEach(() => {
      store = spyOn(storageMock, 'set').and.callThrough();
    });

    /** Asks for both lists at once, as the dashboard does: one request serves the two. */
    const load = async (body: unknown) => {
      const both = Promise.all([service.getSavingsAccounts(7), service.getLoanAccounts(7)]);
      both.catch(() => undefined);
      await Promise.resolve();
      await Promise.resolve();
      http.expectOne(URL).flush(body as object);
      return both;
    };

    it('a new client without accounts: empty lists, not an error, and nothing cached', async () => {
      expect(await load(NONE)).toEqual([[], []]);
      expect(store).not.toHaveBeenCalled();
    });

    it('a client who only has loans: the loans, without savings', async () => {
      const loan = { id: 3, status: { active: true } };
      expect(await load({ ...NONE, loanAccounts: [loan] })).toEqual([[], [loan]]);
      expect(store).toHaveBeenCalledTimes(1);
    });

    it('a client who only has savings: the active ones with their balance', async () => {
      const both = load({ ...NONE, savingsAccounts: [{ id: 5, status: { active: true } }, { id: 6, status: { active: false } }] });
      spyOn(service, 'getAccountSummary').and.returnValue(of({ id: 5, summary: { availableBalance: 10 } }) as never);
      const [savings, loans] = await both;
      expect(savings.map((s: { id: number; availableBalance: number }) => [s.id, s.availableBalance])).toEqual([[5, 10]]);
      expect(loans).toEqual([]);
    });

    for (const [name, body] of [['an error body', { httpStatusCode: '500', errors: [] }], ['an empty answer', null], ['an empty object', {}]] as const) {
      it(`${name} is still an error and is not cached`, async () => {
        await expectAsync(load(body)).toBeRejectedWithError('INVALID_ACCOUNTS_RESPONSE');
        expect(store).not.toHaveBeenCalled();
      });
    }
  });
});
