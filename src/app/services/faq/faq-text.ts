/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Pure helpers of the help section (Ayuda): search over the questions and layout of the answers.
 * No Angular here, so they are unit tested on their own (faq-text.spec.ts).
 */

/** One question as GET /self/faq returns it (selfservice-plugin `FaqItemData`). */
export interface FaqItem {
  /** `<CHANNEL>_<n>`, e.g. `MOBILE_3`: what usage events report. */
  key: string;
  number: number;
  question: string;
  /** Plain text with `\n` line breaks; a line starting with `• ` (or `- `) is a list item. */
  answer: string;
}

/** A piece of an answer: a paragraph or a bulleted list. Always rendered as text, never as HTML. */
export type AnswerBlock = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] };

/** Shortest search that filters the list and is reported to the statistics. */
export const MIN_SEARCH_LENGTH = 2;

const BULLET = /^\s*(?:[•·▪◦*-])\s+/;

/** Lower case, no accents (ñ kept), single spaces: «¿Cómo   CAMBIO mi NIP?» → «como cambio mi nip». */
export function normalizeSearch(text: string | null | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .split('\u0001').join('ñ')
    .replace(/[^\p{L}\p{N}ñ]+/gu, ' ')
    .trim();
}

/**
 * Questions that contain every word of `query` (in the question or the answer, accents and case
 * ignored), questions whose title matches first, each group in catalog order. An empty or too short
 * query returns the full list.
 */
export function searchFaqs(items: FaqItem[], query: string): FaqItem[] {
  const q = normalizeSearch(query);
  if (q.length < MIN_SEARCH_LENGTH) {
    return items;
  }
  const words = q.split(' ');
  const inTitle: FaqItem[] = [];
  const inAnswer: FaqItem[] = [];
  for (const item of items) {
    const title = normalizeSearch(item.question);
    const all = `${title} ${normalizeSearch(item.answer)}`;
    if (!words.every(w => all.includes(w))) {
      continue;
    }
    (words.every(w => title.includes(w)) ? inTitle : inAnswer).push(item);
  }
  return [...inTitle, ...inAnswer];
}

/** Paragraphs and lists of an answer: consecutive bullet lines form one list; blank lines are dropped. */
export function answerBlocks(answer: string | null | undefined): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  for (const raw of (answer ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      continue;
    }
    if (BULLET.test(line)) {
      const text = line.replace(BULLET, '');
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'ul') {
        last.items.push(text);
      } else {
        blocks.push({ kind: 'ul', items: [text] });
      }
    } else {
      blocks.push({ kind: 'p', text: line });
    }
  }
  return blocks;
}

/** Keeps only well-formed questions from the server answer (the page never trusts the shape blindly). */
export function toFaqItems(response: unknown): FaqItem[] {
  const items = (response as { items?: unknown })?.items;
  if (!Array.isArray(items)) {
    return [];
  }
  return items
    .filter((i): i is FaqItem =>
      !!i && typeof i.key === 'string' && typeof i.question === 'string' && typeof i.answer === 'string'
      && i.question.trim() !== '' && i.answer.trim() !== '')
    .map(i => ({ key: i.key, number: Number(i.number) || 0, question: i.question.trim(), answer: i.answer }));
}
