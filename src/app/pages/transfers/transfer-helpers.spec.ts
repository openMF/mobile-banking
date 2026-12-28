/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CONCEPT_MAX_LENGTH, buildTransferDescription, buildTransferRequest, transferRejectionCause, validateConcept, validateReference, validateClabe, maskName, fineractTransferDate, parseFineractTransferDate, secondFactorDecision, maxAmountWithoutSecondFactor, stepUpPayload } from './transfer-helpers';

describe('buildTransferDescription', () => {
  it('concepto y referencia: "<concepto> - REF <referencia>"', () => {
    expect(buildTransferDescription('Pago de renta', '1234567')).toBe('Pago de renta - REF 1234567');
  });

  it('solo concepto', () => {
    expect(buildTransferDescription('Pago de renta', '')).toBe('Pago de renta');
  });

  it('solo referencia', () => {
    expect(buildTransferDescription('', '1234567')).toBe('Transferencia - REF 1234567');
  });

  it('ninguno: "Transferencia"', () => {
    expect(buildTransferDescription('', '')).toBe('Transferencia');
  });

  it('concepto con ñ, acentos y signos se conserva (Apéndice B)', () => {
    expect(buildTransferDescription('Pago año 2026 ¿ok?', '0012345')).toBe('Pago año 2026 ¿ok? - REF 0012345');
  });

  it('espacios repetidos se reducen a uno y se recortan extremos', () => {
    expect(buildTransferDescription('  Pago   de   renta  ', '  123  ')).toBe('Pago de renta - REF 123');
  });

  it('referencia conserva ceros a la izquierda', () => {
    expect(buildTransferDescription('', '0012345')).toBe('Transferencia - REF 0012345');
  });
});

describe('validateConcept', () => {
  it('acepta hasta 40 caracteres del Apéndice B', () => {
    const r = validateConcept('Pago de renta - enero 2026');
    expect(r.ok).toBe(true);
  });

  it('rechaza más de 40 caracteres', () => {
    const r = validateConcept('A'.repeat(41));
    expect(r.ok).toBe(false);
  });

  it('rechaza carácter fuera del Apéndice B (É)', () => {
    const r = validateConcept('Pago É');
    expect(r.ok).toBe(false);
    expect(r.invalidChar).toBe('É');
  });

  it('rechaza caractere ü', () => {
    const r = validateConcept('Grüße');
    expect(r.ok).toBe(false);
    expect(r.invalidChar).toBe('ü');
  });
});

describe('validateReference', () => {
  it('acepta 1 a 7 dígitos', () => {
    expect(validateReference('1').ok).toBe(true);
    expect(validateReference('0012345').ok).toBe(true);
    expect(validateReference('1234567').ok).toBe(true);
  });

  it('rechaza 8 dígitos', () => {
    expect(validateReference('12345678').ok).toBe(false);
  });

  it('rechaza letras', () => {
    expect(validateReference('ABC').ok).toBe(false);
  });

  it('opcional: vacío es válido', () => {
    expect(validateReference('').ok).toBe(true);
  });
});

describe('buildTransferRequest', () => {
  const from = {
    accountId: 10,
    accountType: { id: 2 },
    officeId: 1,
    clientId: 2
  };
  const to = {
    accountId: 31,
    accountType: { id: 2 },
    officeId: 1,
    clientId: 7
  };

  it('cuerpo exacto sin type, channel ni note', () => {
    const req: any = buildTransferRequest(from, to, 1.00, 'Pago de renta', '1234567', '06 December 2026');
    expect(req.type).toBeUndefined();
    expect(req.channel).toBeUndefined();
    expect(req.note).toBeUndefined();
    expect(req.fromOfficeId).toBe(1);
    expect(req.fromClientId).toBe(2);
    expect(req.fromAccountId).toBe(10);
    expect(req.fromAccountType).toBe(2);
    expect(req.toOfficeId).toBe(1);
    expect(req.toClientId).toBe(7);
    expect(req.toAccountId).toBe(31);
    expect(req.toAccountType).toBe(2);
    expect(req.transferAmount).toBe(1.00);
    expect(req.transferDate).toBe('06 December 2026');
    expect(req.transferDescription).toBe('Pago de renta - REF 1234567');
    expect(req.dateFormat).toBe('dd MMMM yyyy');
    expect(req.locale).toBe('en');
  });
});

describe('transferRejectionCause', () => {
  it('límite del beneficiario', () => {
    const err = { error: { errors: [{ userMessageGlobalisationCode: 'error.msg.beneficiary.transfer.amount.limit.for.beneficiary.exceeded' }] } };
    expect(transferRejectionCause(err)).toContain('over the limit you set for this beneficiary');
  });

  it('límite diario TPT de la cuenta origen', () => {
    const err = { error: { errors: [{ userMessageGlobalisationCode: 'error.msg.beneficiary.daily.tpt.transfer.limit.for.fromaccountid.123' }] } };
    expect(transferRejectionCause(err)).toContain('daily limit of transfers to other people');
  });

  it('cuenta destino inválida (officeName)', () => {
    const err = { error: { errors: [{ userMessageGlobalisationCode: 'error.msg.beneficiary.invalid.account.details.with.officeName.some' }] } };
    expect(transferRejectionCause(err)).toContain('The destination account is not valid.');
  });

  it('beneficiario inexistente', () => {
    const err = { error: { errors: [{ userMessageGlobalisationCode: 'error.msg.beneficiary.invalid.beneficiary.id.abc' }] } };
    expect(transferRejectionCause(err)).toContain('no longer exists');
  });

  it('aprobación dual', () => {
    const err = { error: { errors: [{ userMessageGlobalisationCode: 'validation.msg.transferapproval.approvalId.dual.approval.required' }] } };
    expect(transferRejectionCause(err)).toContain('second authorization');
  });

  it('saldo insuficiente', () => {
    const err = { error: { errors: [{ userMessageGlobalisationCode: 'error.msg.savingsaccount.transaction.insufficient.account.balance' }] } };
    expect(transferRejectionCause(err)).toContain('There is not enough balance');
  });

  it('error de red (sin reintento)', () => {
    const err = { status: 0 };
    expect(transferRejectionCause(err)).toContain('We could not confirm your transfer');
  });

  it('timeout', () => {
    const err = { status: 504 };
    expect(transferRejectionCause(err)).toContain('We could not confirm your transfer');
  });

  it('parámetro no soportado', () => {
    const err = { error: { errors: [{ userMessageGlobalisationCode: 'validation.msg.parameter.unsupported' }] } };
    expect(transferRejectionCause(err)).toContain('We could not process the transfer. Check the details.');
  });

  it('cualquier otro', () => {
    const err = { error: { errors: [{ userMessageGlobalisationCode: 'unknown.code' }] } };
    expect(transferRejectionCause(err)).toContain('We could not process the transfer. Try again later.');
  });
});

describe('validateClabe (Manual 6.15)', () => {
  it('acepta CLABE válida del Manual (002180032240946700)', () => {
    expect(validateClabe('002180032240946700').ok).toBe(true);
  });

  it('acepta CLABE con espacios y guiones', () => {
    expect(validateClabe('002 180 0322409467 00').ok).toBe(true);
    expect(validateClabe('002-180-0322409467-00').ok).toBe(true);
  });

  it('rechaza longitud distinta de 18', () => {
    expect(validateClabe('00218003224094670').ok).toBe(false);
    expect(validateClabe('0021800322409467000').ok).toBe(false);
  });

  it('rechaza dígito verificador incorrecto', () => {
    const r = validateClabe('002180032240946701');
    expect(r.ok).toBe(false);
    expect(r.invalidChar).toBe('1');
  });

  it('rechaza carácter no numérico', () => {
    const r = validateClabe('0021800322409467A0');
    expect(r.ok).toBe(false);
    expect(r.invalidChar).toBe('A');
  });
});

describe('maskName (BX-G11, V.D.1)', () => {
  it('enmascara nombre completo', () => {
    expect(maskName('JUAN PÉREZ LÓPEZ')).toBe('JUAN P**** L****');
  });

  it('una sola palabra se devuelve igual', () => {
    expect(maskName('JUAN')).toBe('JUAN');
  });

  it('nombre vacío devuelve vacío', () => {
    expect(maskName('')).toBe('');
  });

  it('con acentos y ñ se conservan', () => {
    expect(maskName('MARÍA GONZÁLEZ')).toBe('MARÍA G*******');
  });
});

describe('parseFineractTransferDate', () => {
  it('06 December 2026 -> Date del 7 de diciembre de 2026', () => {
    const d = parseFineractTransferDate('07 December 2026');
    expect(d).not.toBeNull();
    expect(d!.getDate()).toBe(7);
    expect(d!.getMonth()).toBe(11);
    expect(d!.getFullYear()).toBe(2026);
  });

  it('mes desconocido -> null', () => {
    expect(parseFineractTransferDate('07 Foo 2026')).toBeNull();
  });

  it('día imposible -> null', () => {
    expect(parseFineractTransferDate('32 December 2026')).toBeNull();
  });

  it('texto sin formato -> null', () => {
    expect(parseFineractTransferDate('2026-12-07')).toBeNull();
    expect(parseFineractTransferDate('')).toBeNull();
  });

  it('es el inverso de fineractTransferDate', () => {
    // Instante fijo (mediodía en Ciudad de México, UTC-6), para que no dependa de la zona horaria de la máquina.
    const formatted = fineractTransferDate(new Date('2026-12-07T18:00:00Z'));
    expect(formatted).toBe('07 December 2026');
    const parsed = parseFineractTransferDate(formatted);
    expect(parsed).not.toBeNull();
    // parseFineractTransferDate devuelve una fecha local (medianoche); se compara por componentes locales.
    expect([parsed!.getFullYear(), parsed!.getMonth(), parsed!.getDate()]).toEqual([2026, 11, 7]);
  });
});

describe('secondFactorDecision', () => {
  const umbral = 13446.9975;

  it('config habilitada y acción protegida -> challenge', () => {
    expect(secondFactorDecision({ enabled: true, protectedActions: ['TPT_TRANSFER'] }, 'TPT_TRANSFER', 100, umbral)).toBe('challenge');
  });

  it('config habilitada y acción NO protegida -> send (bajo umbral)', () => {
    expect(secondFactorDecision({ enabled: true, protectedActions: ['CHANGE_PASSWORD'] }, 'OWN_TRANSFER', 100, umbral)).toBe('send');
  });

  it('config habilitada y acción NO protegida y monto > umbral -> block', () => {
    expect(secondFactorDecision({ enabled: true, protectedActions: ['CHANGE_PASSWORD'] }, 'OWN_TRANSFER', 20000, umbral)).toBe('block');
  });

  it('config deshabilitada y monto bajo umbral -> send', () => {
    expect(secondFactorDecision({ enabled: false, protectedActions: [] }, 'OWN_TRANSFER', 100, umbral)).toBe('send');
  });

  it('config deshabilitada y monto arriba umbral -> block', () => {
    expect(secondFactorDecision({ enabled: false, protectedActions: [] }, 'OWN_TRANSFER', 20000, umbral)).toBe('block');
  });

  it('config nula y monto bajo umbral -> send', () => {
    expect(secondFactorDecision(null, 'OWN_TRANSFER', 100, umbral)).toBe('send');
  });

  it('config nula y monto arriba umbral -> block', () => {
    expect(secondFactorDecision(null, 'OWN_TRANSFER', 20000, umbral)).toBe('block');
  });
});

describe('maxAmountWithoutSecondFactor', () => {
  it('con UDI y umbral reales devuelve producto', () => {
    expect(maxAmountWithoutSecondFactor(8.964665, 1500)).toBeCloseTo(13446.9975);
  });

  it('con UDI undefined devuelve 0', () => {
    expect(maxAmountWithoutSecondFactor(undefined as any, 1500)).toBe(0);
  });

  it('con UDI vacía devuelve 0', () => {
    expect(maxAmountWithoutSecondFactor('' as any, 1500)).toBe(0);
  });

  it('con UDI 0 devuelve 0', () => {
    expect(maxAmountWithoutSecondFactor(0, 1500)).toBe(0);
  });

  it('con UDI negativa devuelve 0', () => {
    expect(maxAmountWithoutSecondFactor(-1, 1500)).toBe(0);
  });
});

describe('stepUpPayload contra buildTransferRequest (S5)', () => {
  const from = { accountId: 10, accountType: { id: 2 }, officeId: 1, clientId: 2 };
  const to = { accountId: 31, accountType: { id: 2 }, officeId: 1, clientId: 7 };

  it('los 5 valores son idénticos (toBe) al cuerpo de buildTransferRequest', () => {
    const body = buildTransferRequest(from, to, 100.50, 'Pago de renta', '1234567', '06 December 2026');
    const payload = stepUpPayload(body);
    expect(payload.fromAccountId).toBe(body.fromAccountId);
    expect(payload.fromAccountType).toBe(body.fromAccountType);
    expect(payload.toAccountId).toBe(body.toAccountId);
    expect(payload.toAccountType).toBe(body.toAccountType);
    expect(payload.transferAmount).toBe(body.transferAmount);
  });
});
