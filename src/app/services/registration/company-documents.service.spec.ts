/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CompanyDocumentsService } from './company-documents.service';

const file = (type: string, size: number, name = 'doc') => new File([new Uint8Array(size)], name, { type });

describe('CompanyDocumentsService', () => {
  let docs: CompanyDocumentsService;

  beforeEach(() => (docs = new CompanyDocumentsService()));

  it('accepts PDF, JPG and PNG and is complete with both documents', () => {
    expect(docs.complete).toBeFalse();
    expect(docs.set('INCORPORATION_DEED', file('application/pdf', 2048, 'acta.pdf'))).toBeNull();
    expect(docs.complete).toBeFalse();
    expect(docs.set('PROOF_OF_ADDRESS', file('image/jpeg', 1024, 'recibo.jpg'))).toBeNull();
    expect(docs.complete).toBeTrue();
    expect(docs.items().map(d => [d.kind, d.fileName, d.type])).toEqual([
      ['INCORPORATION_DEED', 'acta.pdf', 'application/pdf'],
      ['PROOF_OF_ADDRESS', 'recibo.jpg', 'image/jpeg'],
    ]);
  });

  it('rejects other types, empty files and files over the limit', () => {
    expect(docs.set('INCORPORATION_DEED', file('application/msword', 10))).toBe('type');
    expect(docs.set('INCORPORATION_DEED', file('application/pdf', 0))).toBe('empty');
    expect(docs.set('PROOF_OF_ADDRESS', file('application/pdf', 10 * 1024 * 1024 + 1))).toBe('size');
    expect(docs.items()).toEqual([]);
  });

  it('remove and reset forget the files', () => {
    docs.set('INCORPORATION_DEED', file('image/png', 10));
    docs.set('PROOF_OF_ADDRESS', file('image/png', 10));
    docs.remove('INCORPORATION_DEED');
    expect(docs.get('INCORPORATION_DEED')).toBeNull();
    docs.reset();
    expect(docs.items()).toEqual([]);
  });
});
