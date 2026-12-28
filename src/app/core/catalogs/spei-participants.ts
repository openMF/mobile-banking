/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Catálogo de participantes del SPEI por prefijo CLABE (primeros 3 dígitos).
 * Se usa para mostrar automáticamente el nombre del "Participante Receptor"
 * cuando el usuario captura una CLABE (BX-G06, Guías V.B.4).
 *
 * Fuente: claves de institución del SPEI (Manual de Operación del SPEI 5.3.4 y
 * catálogo de Banxico). Incluye los principales bancos.
 *
 * Los valores no son secretos: son datos públicos del catálogo SPEI.
 */
export const SPEI_PARTICIPANTS: SpeiParticipant[] = [
  { clabePrefix: '002', name: 'Citibanamex', shortName: 'Citibanamex' },
  { clabePrefix: '006', name: 'Bancomext', shortName: 'Bancomext' },
  { clabePrefix: '012', name: 'BBVA México', shortName: 'BBVA' },
  { clabePrefix: '014', name: 'Santander México', shortName: 'Santander' },
  { clabePrefix: '019', name: 'Banorte', shortName: 'Banorte' },
  { clabePrefix: '021', name: 'HSBC México', shortName: 'HSBC' },
  { clabePrefix: '030', name: 'Scotiabank Inverlat', shortName: 'Scotiabank' },
  { clabePrefix: '036', name: 'Inbursa', shortName: 'Inbursa' },
  { clabePrefix: '037', name: 'Interacciones', shortName: 'Interacciones' },
  { clabePrefix: '042', name: 'Mifel', shortName: 'Mifel' },
  { clabePrefix: '072', name: 'Citibank', shortName: 'Citibank' },
  { clabePrefix: '086', name: 'Hipotecaria Federal', shortName: 'Hipotecaria Federal' },
  { clabePrefix: '096', name: 'Banco Azteca', shortName: 'Banco Azteca' },
  { clabePrefix: '100', name: 'Nacional Financiera (Nafinsa)', shortName: 'Nafinsa' },
  { clabePrefix: '106', name: 'Banco BASE', shortName: 'Banco BASE' },
  { clabePrefix: '110', name: 'Banco del Bajío', shortName: 'Bajío' },
  { clabePrefix: '124', name: 'Deutsche Bank México', shortName: 'Deutsche Bank' },
  { clabePrefix: '130', name: 'Banco JP Morgan', shortName: 'JP Morgan' },
  { clabePrefix: '132', name: 'Banco Monex', shortName: 'Monex' },
  { clabePrefix: '134', name: 'Banco Walmart', shortName: 'Banco Walmart' },
  { clabePrefix: '144', name: 'Banco Inbursa', shortName: 'Inbursa' },
  { clabePrefix: '150', name: 'Banca Afirme', shortName: 'Afirme' },
  { clabePrefix: '152', name: 'Banco de México', shortName: 'Banxico' },
  { clabePrefix: '162', name: 'Banco Actinver', shortName: 'Actinver' },
  { clabePrefix: '166', name: 'Banco del Bienestar', shortName: 'Banco del Bienestar' },
  { clabePrefix: '170', name: 'Banco Multiva', shortName: 'Multiva' },
  { clabePrefix: '172', name: 'Banco CODI', shortName: 'CODI' },
  { clabePrefix: '176', name: 'Banco Covalto', shortName: 'Covalto' },
];

export interface SpeiParticipant {
  clabePrefix: string;
  name: string;
  shortName: string;
}

/**
 * Devuelve el participante SPEI correspondiente a los primeros 3 dígitos de una CLABE,
 * o undefined si no hay coincidencia.
 */
export function findSpeiParticipant(clabe: string): SpeiParticipant | undefined {
  const prefix = clabe.substring(0, 3);
  return SPEI_PARTICIPANTS.find(p => p.clabePrefix === prefix);
}

// ¿La CLABE es de la propia institución? → isOwnInstitutionClabe() en @core/brand/brand
// (usa brands/<id>/brand.ts › institution.speiClabePrefix).
