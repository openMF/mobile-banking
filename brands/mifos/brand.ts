/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { BrandConfig } from '@core/brand/brand-config';

/**
 * Mifos: marca de demostración de la banca móvil sobre Apache Fineract, con el logotipo de Mifos®.
 * Es la marca de este repositorio y la que se usa si no se elige otra. Entorno en ./env/: gateway de la comunidad
 * Mifos, tenant mifos-bank-1. Colores y fuente: ./_brand.scss. Imágenes y textos legales: ./assets/.
 * Ícono y splash: ./resources/. Generador de las imágenes: ./source/ (README.md).
 */
export const BRAND: BrandConfig = {
  id: 'mifos',
  name: 'Mifos',
  shortName: 'Mifos',
  legalName: 'Mifos Initiative',
  officialSiteUrl: 'https://mifos.org',

  logos: {
    onDark: '/assets/brand/logos/logo-horizontal-on-dark.png',
    onLight: '/assets/brand/logos/logo-on-light.png',
    appIcon: '/assets/brand/icons/app-icon.png',
  },

  cards: {
    savings: '/assets/brand/cards/card-savings.png',
    loan: '/assets/brand/cards/card-loan.png',
  },

  backgrounds: {
    login: '/assets/brand/backgrounds/login.jpg',
  },

  institution: {
    // El sandbox de Mifos no participa en SPEI: «000» no coincide con ninguna CLABE real, así que toda CLABE
    // se trata como SPEI y nunca se confunde con una cuenta interna. Longitudes: cuentas de Fineract.
    speiClabePrefix: '000',
    accountNumberLengths: [9, 11],
  },

  colors: {
    statusBar: '#0a2f52',
  },

  native: {
    // PENDIENTE: id definitivo. No se puede cambiar después de publicar la app en Google Play.
    appId: 'org.mifos.mobile.banking.reference.app',
    appName: 'Mifos Mobile Banking',
    iconBackground: '#ffffff',
    splashBackground: '#ffffff',
    splashBackgroundDark: '#0a2f52',
  },
};
