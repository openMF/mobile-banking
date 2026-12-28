/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { RegistrationDraftService } from './registration-draft.service';

describe('RegistrationDraftService', () => {
  it('keeps a copy of each step draft until reset', () => {
    const drafts = new RegistrationDraftService();
    const value = { uniqueId: 'X', dateOfBirth: '1990-01-01' };
    drafts.save('person-step2', value);
    value.uniqueId = 'changed later';
    expect(drafts.get('person-step2')).toEqual({ uniqueId: 'X', dateOfBirth: '1990-01-01' });
    expect(drafts.get('company-step2')).toBeNull();
    drafts.reset();
    expect(drafts.get('person-step2')).toBeNull();
  });
});
