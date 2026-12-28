/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CardAccount } from './card-account';

describe('CardAccount', () => {
  it('should create an instance', () => {
    expect(new CardAccount(1, '001', '100.00', 'Test Account', 1, false, '123456789')).toBeTruthy();
  });
});
