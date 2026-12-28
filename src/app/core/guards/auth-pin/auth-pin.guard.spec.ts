/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, inject, waitForAsync } from '@angular/core/testing';

import { AuthPinGuard } from './auth-pin.guard';

describe('AuthPinGuard', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [AuthPinGuard]
    });
  });

  it('should ...', inject([AuthPinGuard], (guard: AuthPinGuard) => {
    expect(guard).toBeTruthy();
  }));
});
