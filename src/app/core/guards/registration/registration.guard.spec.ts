/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, inject, waitForAsync } from '@angular/core/testing';

import { RegistrationGuard } from './registration.guard';

describe('RegistrationGuard', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [RegistrationGuard]
    });
  });

  it('should ...', inject([RegistrationGuard], (guard: RegistrationGuard) => {
    expect(guard).toBeTruthy();
  }));
});
