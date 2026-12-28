/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Beneficiarie } from './beneficiarie';

describe('Beneficiarie', () => {
  it('should create an instance', () => {
    const beneficiarie = new Beneficiarie('Test', 'Test alias', 1, '1234567890', 2, 1, 'Test Client', 1, 'Test Office');
    expect(beneficiarie).toBeTruthy();
  });
});
