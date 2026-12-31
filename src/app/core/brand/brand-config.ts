/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * What the app needs to know about the financial institution that publishes it.
 *
 * One value of this type lives in `brands/<id>/brand.ts`; the active brand is chosen with
 * `npm run brand:use -- <id>` (docs/branding.md). Colours and fonts are NOT here: they are Sass
 * tokens in `brands/<id>/_brand.scss`. Backend URLs and the tenant are NOT here either: they belong to
 * the environment files (`env/*.env`).
 */
export interface BrandConfig {
  /** Folder name under `brands/`, e.g. `mifos`. */
  id: string;
  /** Full institution name: logo alt text, footers, receipts, `{{institution}}` in translations. */
  name: string;
  /** Short name used inside sentences: "Beneficiario <shortName>", `{{institutionShort}}` in translations. */
  shortName: string;
  /** Holder of the copyright line in "About". */
  legalName: string;
  /** Optional: line under the copyright in "About", like the government an institution belongs to. */
  legalNote?: string;
  /** Institution website, used when the environment does not define `officialInsitutionWebSiteUrl`. */
  officialSiteUrl: string;

  /** Logos served from `/assets/brand/logos/` and `/assets/brand/icons/` (files in `brands/<id>/assets/`). */
  logos: {
    /** Horizontal logo for dark backgrounds (every hero header and the side menu). */
    onDark: string;
    /** Logo for light backgrounds (beneficiary cards, receipts). */
    onLight: string;
    /** Square app icon shown on the "About" page. */
    appIcon: string;
  };

  /**
   * Account card artwork (Home and Transfers), 1756×1136 PNG served from `/assets/brand/cards/`. The app prints the
   * account number, balance and loan data on top, so keep the area right of the chip (savings) and the left
   * two thirds (loan) free of text.
   */
  cards: {
    /** Savings / debit card, with chip. */
    savings: string;
    /** Loan card, without chip. */
    loan: string;
  };

  /**
   * Optional photographs from `/assets/brand/backgrounds/`. Without them the screens keep the brand gradient and
   * the header texture (`assets/headers/hero-texture.svg`).
   */
  backgrounds?: {
    /** Login hero: a landscape photo (JPEG, ~1600 px wide) shown in the brand's colours behind the logo. */
    login?: string;
  };

  /** Rules of the institution's own accounts, used to tell internal transfers from SPEI. */
  institution: {
    /** First three digits of the institution's CLABE (its SPEI participant key). */
    speiClabePrefix: string;
    /** Lengths of the institution's own account numbers (anything else is treated as SPEI). */
    accountNumberLengths: number[];
  };

  /** Colours needed outside CSS (native status bar). Keep in step with `_brand.scss`. */
  colors: {
    statusBar: string;
  };

  /**
   * Identity of the app on Android and iOS. Gradle, Xcode and Capacitor read it from the active brand, so each brand installs
   * as its own app. `appId` can never change once the app is on Google Play or the App Store. On iOS "_" becomes "-".
   */
  native: {
    appId: string;
    appName: string;
    /** Background of the adaptive icon (@capacitor/assets). */
    iconBackground: string;
    /** Colour of the Android opening screen. The symbol of the icon (`icon-foreground.png`) is shown on it. */
    splashBackground: string;
    /** Optional: its colour when the phone is in dark mode, together with the symbol `icon-foreground-dark.png`. */
    splashBackgroundDark?: string;
  };
}
