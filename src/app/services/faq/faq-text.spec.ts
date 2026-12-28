/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { type FaqItem, answerBlocks, normalizeSearch, searchFaqs, toFaqItems } from './faq-text';

describe('faq-text', () => {
  const items: FaqItem[] = [
    { key: 'MOBILE_1', number: 1, question: '¿Cómo descargo y empiezo a usar Banca Móvil?', answer: 'Descárgala gratis en Google Play.' },
    { key: 'MOBILE_2', number: 2, question: '¿Puedo enviar dinero con código QR?', answer: 'Sí. Puedes transferir usando:\n• Código QR\n• CLABE' },
    { key: 'MOBILE_3', number: 3, question: '¿Es seguro usar la app?', answer: 'Si olvidas tu contraseña, recupérala en la app.' }
  ];

  describe('normalizeSearch', () => {
    it('lower-cases, removes accents and punctuation but keeps ñ', () => {
      expect(normalizeSearch('  ¿Cómo   CAMBIO mi Contraseña?? ')).toBe('como cambio mi contraseña');
      expect(normalizeSearch(null)).toBe('');
    });
  });

  describe('searchFaqs', () => {
    it('returns every question for an empty or one-letter search', () => {
      expect(searchFaqs(items, '')).toEqual(items);
      expect(searchFaqs(items, 'a')).toEqual(items);
    });

    it('matches all words ignoring accents and case', () => {
      expect(searchFaqs(items, 'CODIGO qr').map(i => i.key)).toEqual(['MOBILE_2']);
      expect(searchFaqs(items, 'contrasena').map(i => i.key)).toEqual([]);
      expect(searchFaqs(items, 'contraseña').map(i => i.key)).toEqual(['MOBILE_3']);
    });

    it('puts questions whose title matches before the ones that only match in the answer', () => {
      const list: FaqItem[] = [
        { key: 'A', number: 1, question: 'Límites', answer: 'Consulta tu NIP en Ajustes.' },
        { key: 'B', number: 2, question: '¿Cómo cambio mi NIP?', answer: 'Desde Ajustes.' }
      ];
      expect(searchFaqs(list, 'nip').map(i => i.key)).toEqual(['B', 'A']);
      expect(searchFaqs(list, 'ajustes').map(i => i.key)).toEqual(['A', 'B']);
    });
  });

  describe('answerBlocks', () => {
    it('groups bullet lines into one list and keeps paragraphs', () => {
      expect(answerBlocks('Sí. Puedes usar:\n• Código QR\n- CLABE\n\nAsí de fácil.')).toEqual([
        { kind: 'p', text: 'Sí. Puedes usar:' },
        { kind: 'ul', items: ['Código QR', 'CLABE'] },
        { kind: 'p', text: 'Así de fácil.' }
      ]);
      expect(answerBlocks('')).toEqual([]);
    });

    it('keeps markup as plain text (it is never rendered as HTML)', () => {
      expect(answerBlocks('<b>hola</b>')).toEqual([{ kind: 'p', text: '<b>hola</b>' }]);
    });
  });

  describe('toFaqItems', () => {
    it('keeps only complete questions from the server answer', () => {
      expect(toFaqItems({ items: [
        { key: 'MOBILE_1', number: 1, question: ' Q ', answer: 'A' },
        { key: 'MOBILE_2', number: 2, question: '', answer: 'A' },
        { key: 'MOBILE_3', number: 3, question: 'Q' },
        null
      ] })).toEqual([{ key: 'MOBILE_1', number: 1, question: 'Q', answer: 'A' }]);
      expect(toFaqItems(null)).toEqual([]);
      expect(toFaqItems({ items: 'x' })).toEqual([]);
    });
  });
});
