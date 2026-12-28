/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Contact requests of Ayuda (selfservice-plugin `/self/support`). Pure helpers: they validate the answers of the server.
 * The server decides the mailbox of each area and takes the contact data from the institution's records.
 */

/** Area that answers (`SupportTopic` of the plugin). */
export type SupportTopicKey = 'CUSTOMER_SERVICE' | 'UNE' | 'ARCO';

export interface SupportTopic {
  key: SupportTopicKey;
  /** i18n key. */
  name: string;
  /** i18n key: when to choose it. */
  hint: string;
  icon: string;
}

/** In the order people need them. */
export const SUPPORT_TOPICS: SupportTopic[] = [
  {
    key: 'CUSTOMER_SERVICE', name: 'Customer care', icon: 'headset-outline',
    hint: 'Questions about the app, your accounts or your transactions.'
  },
  {
    key: 'UNE', name: 'Specialised User Service Unit (UNE)', icon: 'document-text-outline',
    hint: 'Claims and clarifications, or an answer you do not agree with.'
  },
  {
    key: 'ARCO', name: 'Personal data protection (ARCO)', icon: 'finger-print-outline',
    hint: 'To see, correct or delete your personal data, or object to its use.'
  }
];

/** i18n key of the area, or null when the server sends one this version does not know. */
export function supportTopicName(key: unknown): string | null {
  return SUPPORT_TOPICS.find(topic => topic.key === key)?.name ?? null;
}

/** Limits of the plugin (`SelfSupportApiResource`). */
export const SUPPORT_LIMITS = { subjectMin: 3, subjectMax: 80, messageMin: 10, messageMax: 2000 };

export interface SupportOptions {
  /** Areas with a mailbox; empty when the institution has not switched the requests on. */
  topics: SupportTopic[];
  /** Masked e-mail where the person gets the answer; null when there is none on file. */
  replyTo: string | null;
}

export function toSupportOptions(response: unknown): SupportOptions {
  const body = (response ?? {}) as { topics?: unknown; replyTo?: unknown };
  if (!Array.isArray(body.topics)) {
    // Not this API: an error, never «no areas».
    throw new Error('unexpected support response');
  }
  const offered = new Set(body.topics.map(topic => (topic as { key?: unknown } | null)?.key));
  return {
    topics: SUPPORT_TOPICS.filter(topic => offered.has(topic.key)),
    replyTo: typeof body.replyTo === 'string' && body.replyTo ? body.replyTo : null
  };
}

/** The folio of a stored request. Without it nothing was confirmed. */
export function toFolio(response: unknown): string {
  const folio = (response as { folio?: unknown } | null)?.folio;
  if (typeof folio !== 'string' || !folio) {
    throw new Error('unexpected support response');
  }
  return folio;
}
