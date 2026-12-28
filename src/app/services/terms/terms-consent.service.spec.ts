/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TermsConsentService } from './terms-consent.service';

describe('TermsConsentService', () => {
  let s: TermsConsentService;

  beforeEach(() => (s = new TermsConsentService()));

  it('starts unread and refuses acceptance until the document has been read', () => {
    expect(s.isRead).toBeFalse();
    expect(s.accept()).toBeFalse();
    expect(s.takeDecision()).toBeNull();
  });

  it('accepts after reading, and the decision is delivered only once', () => {
    s.markRead();
    expect(s.accept()).toBeTrue();
    expect(s.takeDecision()).toBe('accepted');
    expect(s.takeDecision()).toBeNull();
    expect(s.isRead).toBeTrue();
  });

  it('records a decline and can be reset', () => {
    s.markRead();
    s.decline();
    expect(s.takeDecision()).toBe('declined');
    s.reset();
    expect(s.isRead).toBeFalse();
  });
});
