/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanDetailPage, LOAN_DETAIL_ROLE_SEARCH } from './loan-detail.page';

describe('LoanDetailPage: bottom bar', () => {
  const build = () => {
    const page = Object.create(LoanDetailPage.prototype) as LoanDetailPage;
    const modal = jasmine.createSpyObj('ModalController', ['dismiss']);
    (page as unknown as { modalController: unknown }).modalController = modal;
    return { page, modal };
  };

  it('Search closes the loan detail with the role the Dashboard uses to open its search', () => {
    const { page, modal } = build();
    page.openSearch();
    expect(modal.dismiss).toHaveBeenCalledWith(null, LOAN_DETAIL_ROLE_SEARCH);
  });

  it('Home closes the loan detail without a role (back to Home, no search)', () => {
    const { page, modal } = build();
    page.dismissModal();
    expect(modal.dismiss).toHaveBeenCalledWith();
  });
});
