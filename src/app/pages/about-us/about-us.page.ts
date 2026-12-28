/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, ChangeDetectionStrategy } from '@angular/core';
import { environment } from '@env';
import { APP_NAME, APP_VERSION } from '@globals/constants/app-info';
import { BRAND } from '@core/brand/brand';

interface Feature {
  icon: string;
  title: string;
  text: string;
}

@Component({
    selector: 'app-about-us',
    templateUrl: './about-us.page.html',
    styleUrls: ['./about-us.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AboutUsPage {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  public readonly appName = APP_NAME;

  /** Same constant as the side menu (and Android versionName). */
  public readonly versionNumber = APP_VERSION;

  public readonly year = new Date().getFullYear();

  /** Official site, from the env files; the brand's site otherwise. */
  public readonly officialSiteUrl: string = (environment as any).officialInsitutionWebSiteUrl || BRAND.officialSiteUrl;

  public readonly officialSiteLabel = this.officialSiteUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

  /** What the app does today (keep in sync with the features actually available). */
  public readonly features: Feature[] = [
    { icon: 'wallet-outline', title: 'Accounts and balances', text: 'Your savings accounts and available balance, always at hand.' },
    { icon: 'home-outline', title: 'Your loan', text: 'Balance due, progress and your payment schedule.' },
    { icon: 'swap-horizontal-outline', title: 'Transfers', text: 'Send money to your saved beneficiaries.' },
    { icon: 'receipt-outline', title: 'Movements', text: 'Deposits and withdrawals, grouped by day.' }
  ];
}
