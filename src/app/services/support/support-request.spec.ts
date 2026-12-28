/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { supportTopicName, toFolio, toSupportOptions } from './support-request';

describe('support-request', () => {

  it('offers only the areas the institution has switched on, in the order of the app', () => {
    const options = toSupportOptions({ enabled: true, topics: [{ key: 'UNE' }, { key: 'NEW_AREA' }, null, { key: 'CUSTOMER_SERVICE' }], replyTo: 'a***@example.org' });
    expect(options.topics.map(t => t.key)).toEqual(['CUSTOMER_SERVICE', 'UNE']);
    expect(options.replyTo).toBe('a***@example.org');
    expect(toSupportOptions({ enabled: false, topics: [], replyTo: null })).toEqual({ topics: [], replyTo: null });
  });

  it('an answer that is not the API is an error', () => {
    expect(() => toSupportOptions('<html></html>')).toThrowError();
    expect(() => toFolio({})).toThrowError();
    expect(toFolio({ folio: 'UNE-20261224-7K3M9Q' })).toBe('UNE-20261224-7K3M9Q');
  });

  it('names the areas it knows', () => {
    expect(supportTopicName('ARCO')).toBe('Personal data protection (ARCO)');
    expect(supportTopicName('OTHER')).toBeNull();
    expect(supportTopicName(undefined)).toBeNull();
  });
});
