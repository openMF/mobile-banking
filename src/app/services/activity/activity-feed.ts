/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * «Actividad»: history of the signed-in user's own account (selfservice-plugin `GET /self/activity`).
 * Pure helpers: they validate the response, turn the codes of the server into texts (i18n keys) and icons,
 * and group the entries by day. The server only sends codes, a masked IP and whitelisted details.
 */

import { supportTopicName } from '@services/support/support-request';

/** Every activity type of the plugin (`ActivityType`). A newer one is shown with a neutral text. */
export type ActivityType =
  | 'LOGIN' | 'LOGIN_FAILED' | 'LOGIN_NEW_DEVICE' | 'LOGOUT'
  | 'PASSWORD_CHANGED' | 'PASSWORD_RESET'
  | 'TRANSFER_CONFIRMED'
  | 'BENEFICIARY_ADDED' | 'BENEFICIARY_UPDATED' | 'BENEFICIARY_DELETED'
  | 'PROFILE_IMAGE_CHANGED' | 'PROFILE_IMAGE_REMOVED' | 'SINPE_SUBSCRIPTION_CHANGED'
  | 'STEP_UP_REQUESTED' | 'STEP_UP_VERIFIED' | 'STEP_UP_LOCKED'
  | 'AUTHENTICATOR_ENROLLED' | 'AUTHENTICATOR_REMOVED' | 'AUTHENTICATOR_RESET' | 'AUTHENTICATOR_LOCKED'
  | 'RECOVERY_CODES_REGENERATED' | 'RECOVERY_CODE_USED'
  | 'TRANSACTION_PIN_CREATED' | 'TRANSACTION_PIN_CHANGED' | 'TRANSACTION_PIN_RECOVERED'
  | 'TRANSACTION_PIN_FAILED' | 'TRANSACTION_PIN_LOCKED'
  | 'TRANSACTION_PIN_RESET_REQUIRED' | 'TRANSACTION_PIN_DISABLED' | 'TRANSACTION_PIN_ENABLED'
  | 'SUPPORT_REQUEST_SENT' | 'CHAT_STARTED'
  | 'TRANSACTION_PROFILE_UPDATED' | 'TRANSACTION_PROFILE_IN_REVIEW' | 'TRANSACTION_PROFILE_REJECTED';

/** Colour of the icon tile: `alert` marks what the person should look at. */
export type ActivityTone = 'neutral' | 'positive' | 'alert';

interface ActivityLook {
  /** i18n key. */
  title: string;
  /** Ionicon. */
  icon: string;
  tone: ActivityTone;
}

const LOOKS: Record<ActivityType, ActivityLook> = {
  LOGIN: { title: 'You signed in', icon: 'log-in-outline', tone: 'neutral' },
  LOGIN_FAILED: { title: 'Failed sign-in attempt', icon: 'close-circle-outline', tone: 'alert' },
  LOGIN_NEW_DEVICE: { title: 'Sign-in from a new device', icon: 'phone-portrait-outline', tone: 'alert' },
  LOGOUT: { title: 'You signed out', icon: 'log-out-outline', tone: 'neutral' },
  PASSWORD_CHANGED: { title: 'You changed your password', icon: 'key-outline', tone: 'neutral' },
  PASSWORD_RESET: { title: 'You recovered your password', icon: 'key-outline', tone: 'neutral' },
  TRANSFER_CONFIRMED: { title: 'Transfer sent', icon: 'swap-horizontal-outline', tone: 'positive' },
  BENEFICIARY_ADDED: { title: 'Beneficiary added', icon: 'person-add-outline', tone: 'neutral' },
  BENEFICIARY_UPDATED: { title: 'Beneficiary updated', icon: 'create-outline', tone: 'neutral' },
  BENEFICIARY_DELETED: { title: 'Beneficiary deleted', icon: 'person-remove-outline', tone: 'neutral' },
  PROFILE_IMAGE_CHANGED: { title: 'You changed your profile photo', icon: 'image-outline', tone: 'neutral' },
  PROFILE_IMAGE_REMOVED: { title: 'You removed your profile photo', icon: 'image-outline', tone: 'neutral' },
  SINPE_SUBSCRIPTION_CHANGED: { title: 'SINPE Móvil subscription updated', icon: 'phone-portrait-outline', tone: 'neutral' },
  STEP_UP_REQUESTED: { title: 'Verification code requested', icon: 'keypad-outline', tone: 'neutral' },
  STEP_UP_VERIFIED: { title: 'Verification completed', icon: 'shield-checkmark-outline', tone: 'positive' },
  STEP_UP_LOCKED: { title: 'Verification blocked by failed attempts', icon: 'lock-closed-outline', tone: 'alert' },
  AUTHENTICATOR_ENROLLED: { title: 'Authenticator app linked', icon: 'shield-checkmark-outline', tone: 'neutral' },
  AUTHENTICATOR_REMOVED: { title: 'Authenticator app removed', icon: 'shield-outline', tone: 'neutral' },
  AUTHENTICATOR_RESET: { title: 'The institution reset your authenticator app', icon: 'shield-outline', tone: 'alert' },
  AUTHENTICATOR_LOCKED: { title: 'Authenticator blocked by failed attempts', icon: 'lock-closed-outline', tone: 'alert' },
  RECOVERY_CODES_REGENERATED: { title: 'New recovery codes created', icon: 'refresh-outline', tone: 'neutral' },
  RECOVERY_CODE_USED: { title: 'Recovery code used', icon: 'key-outline', tone: 'alert' },
  TRANSACTION_PIN_CREATED: { title: 'You created your transaction PIN', icon: 'keypad-outline', tone: 'neutral' },
  TRANSACTION_PIN_CHANGED: { title: 'You changed your transaction PIN', icon: 'keypad-outline', tone: 'neutral' },
  TRANSACTION_PIN_RECOVERED: { title: 'You recovered your transaction PIN', icon: 'keypad-outline', tone: 'neutral' },
  TRANSACTION_PIN_FAILED: { title: 'Wrong transaction PIN', icon: 'close-circle-outline', tone: 'alert' },
  TRANSACTION_PIN_LOCKED: { title: 'Transaction PIN blocked by failed attempts', icon: 'lock-closed-outline', tone: 'alert' },
  TRANSACTION_PIN_RESET_REQUIRED: { title: 'The institution asked you to reset your transaction PIN', icon: 'keypad-outline', tone: 'alert' },
  TRANSACTION_PIN_DISABLED: { title: 'The institution disabled your transaction PIN', icon: 'lock-closed-outline', tone: 'alert' },
  TRANSACTION_PIN_ENABLED: { title: 'The institution enabled your transaction PIN again', icon: 'lock-open-outline', tone: 'alert' },
  SUPPORT_REQUEST_SENT: { title: 'You wrote to us', icon: 'mail-outline', tone: 'neutral' },
  CHAT_STARTED: { title: 'You started a chat', icon: 'chatbubbles-outline', tone: 'neutral' },
  TRANSACTION_PROFILE_UPDATED: { title: 'Transaction profile updated', icon: 'stats-chart-outline', tone: 'positive' },
  TRANSACTION_PROFILE_IN_REVIEW: { title: 'Transaction profile in review', icon: 'hourglass-outline', tone: 'neutral' },
  TRANSACTION_PROFILE_REJECTED: { title: 'The transaction profile update was not approved', icon: 'close-circle-outline', tone: 'alert' }
};

const UNKNOWN_LOOK: ActivityLook = { title: 'Account activity', icon: 'ellipse-outline', tone: 'neutral' };

/** What a verification was for (`StepUpAction` of the plugin) → i18n key. */
const STEP_UP_ACTIONS: Record<string, string> = {
  TPT_TRANSFER: 'To send a transfer',
  OWN_TRANSFER: 'To transfer between your accounts',
  CONFIRM_TRANSFER: 'To send a transfer',
  CHANGE_PASSWORD: 'To change your password',
  MANAGE_AUTHENTICATOR: 'To manage your authenticator app',
  APPROVE_SECOND_SIGNATURE: 'To approve a transfer',
  MANAGE_TRANSACTION_PIN: 'To create or change your PIN',
  RESET_TRANSACTION_PIN: 'To recover your PIN',
  ADD_BENEFICIARY: 'To add a beneficiary',
  UPDATE_BENEFICIARY: 'To change a beneficiary',
  DELETE_BENEFICIARY: 'To delete a beneficiary',
  SEND_REMITTANCE: 'To send a remittance',
  UPDATE_TRANSACTION_PROFILE: 'To update your transaction profile'
};

/** Currency of the app; the server leaves the currency out of the usual transfers. */
export const ACTIVITY_DEFAULT_CURRENCY = 'MXN';

export interface ActivityItem {
  id: number;
  type: string;
  title: string;
  icon: string;
  tone: ActivityTone;
  failed: boolean;
  /** Clock of the institution, kept as is (never moved to the time zone of the phone). */
  date: Date | null;
  /** Masked by the server (203.0.x.x); null when the action did not come from the person. */
  ip: string | null;
  /** i18n key: what a verification was for, or the area a message went to. */
  purpose: string | null;
  amount: number | null;
  currency: string;
  /** Who received the transfer, or the name of the beneficiary. */
  name: string | null;
  accountLast4: string | null;
  reference: string | null;
  /** Tracking folio of a message to the institution, shown without opening the entry. */
  folio: string | null;
}

export interface ActivityPage {
  total: number;
  /** Rows the server sent, valid or not: the next page starts after them. */
  received: number;
  items: ActivityItem[];
}

export interface ActivityDay {
  key: string;
  date: Date | null;
  items: ActivityItem[];
}

export type ActivityFilterId = 'all' | 'review' | 'access' | 'transfers' | 'beneficiaries' | 'security' | 'profile' | 'support';

export interface ActivityFilter {
  id: ActivityFilterId;
  /** i18n key. */
  label: string;
  icon: string;
  /** Types asked to the server; empty means all. */
  types: ActivityType[];
}

const PIN_TYPES: ActivityType[] = [
  'TRANSACTION_PIN_CREATED', 'TRANSACTION_PIN_CHANGED', 'TRANSACTION_PIN_RECOVERED',
  'TRANSACTION_PIN_FAILED', 'TRANSACTION_PIN_LOCKED',
  'TRANSACTION_PIN_RESET_REQUIRED', 'TRANSACTION_PIN_DISABLED', 'TRANSACTION_PIN_ENABLED'
];

const TRANSACTION_PROFILE_TYPES: ActivityType[] = [
  'TRANSACTION_PROFILE_UPDATED', 'TRANSACTION_PROFILE_IN_REVIEW', 'TRANSACTION_PROFILE_REJECTED'
];

/**
 * Types added to the plugin after the first version of the history, the newest first. An older plugin refuses a whole
 * filter that names one of them, so `ActivityService` leaves them out group by group.
 */
export const NEWER_ACTIVITY_TYPES: ActivityType[][] = [TRANSACTION_PROFILE_TYPES, PIN_TYPES];

const REVIEW_TYPES = (Object.keys(LOOKS) as ActivityType[]).filter(type => LOOKS[type].tone === 'alert');

/** In the order of the panel of the page: two rows of four. */
export const ACTIVITY_FILTERS: ActivityFilter[] = [
  { id: 'all', label: 'All activity', icon: 'list-outline', types: [] },
  { id: 'review', label: 'To review', icon: 'alert-circle-outline', types: REVIEW_TYPES },
  { id: 'access', label: 'Sign-ins', icon: 'log-in-outline', types: ['LOGIN', 'LOGIN_FAILED', 'LOGIN_NEW_DEVICE', 'LOGOUT'] },
  {
    id: 'security', label: 'Security', icon: 'shield-checkmark-outline',
    types: [
      'PASSWORD_CHANGED', 'PASSWORD_RESET', 'STEP_UP_REQUESTED', 'STEP_UP_VERIFIED', 'STEP_UP_LOCKED',
      'AUTHENTICATOR_ENROLLED', 'AUTHENTICATOR_REMOVED', 'AUTHENTICATOR_RESET', 'AUTHENTICATOR_LOCKED',
      'RECOVERY_CODES_REGENERATED', 'RECOVERY_CODE_USED',
      ...PIN_TYPES
    ]
  },
  { id: 'transfers', label: 'Transfers', icon: 'swap-horizontal-outline', types: ['TRANSFER_CONFIRMED'] },
  {
    id: 'beneficiaries', label: 'Beneficiaries', icon: 'people-outline',
    types: ['BENEFICIARY_ADDED', 'BENEFICIARY_UPDATED', 'BENEFICIARY_DELETED']
  },
  {
    id: 'profile', label: 'Profile', icon: 'person-outline',
    types: [
      'PROFILE_IMAGE_CHANGED', 'PROFILE_IMAGE_REMOVED', 'SINPE_SUBSCRIPTION_CHANGED',
      ...TRANSACTION_PROFILE_TYPES
    ]
  },
  { id: 'support', label: 'Messages', icon: 'mail-outline', types: ['SUPPORT_REQUEST_SENT', 'CHAT_STARTED'] }
];

/**
 * `occurredAt` is the clock of the institution without a time zone («2026-12-23T20:02:15.123»). It is read field
 * by field: `new Date(text)` would move it when the text ends in Z, and a sign-in would show an hour that
 * never happened.
 */
export function parseActivityDate(value: unknown): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(typeof value === 'string' ? value : '');
  if (!m) {
    return null;
  }
  const [year, month, day, hour, minute, second] = m.slice(1).map(part => Number(part ?? 0));
  const date = new Date(year, month - 1, day, hour, minute, second);
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

/** The plugin sends an object; its documentation shows JSON text, so both are read. */
function parseDetails(raw: unknown): Record<string, unknown> {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown): string | null {
  const clean = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  return clean || null;
}

function amountOf(value: unknown): number | null {
  const clean = text(value);
  const amount = clean === null ? NaN : Number(clean);
  return Number.isFinite(amount) ? amount : null;
}

export function toActivityItem(raw: unknown): ActivityItem | null {
  const row = (raw ?? {}) as Record<string, unknown>;
  const id = Number(row.id);
  const type = text(row.type);
  if (!Number.isFinite(id) || row.id === null || !type) {
    return null;
  }
  const look = Object.prototype.hasOwnProperty.call(LOOKS, type) ? LOOKS[type as ActivityType] : UNKNOWN_LOOK;
  const details = parseDetails(row.details);
  const failed = row.outcome === 'FAILURE';
  const currency = text(details.currency)?.toUpperCase() ?? '';
  return {
    id,
    type,
    title: look.title,
    icon: look.icon,
    tone: failed ? 'alert' : look.tone,
    failed,
    date: parseActivityDate(row.occurredAt),
    ip: text(row.ipAddress),
    purpose: STEP_UP_ACTIONS[text(details.action) ?? ''] ?? supportTopicName(details.topic),
    amount: amountOf(details.amount),
    currency: /^[A-Z]{3}$/.test(currency) ? currency : ACTIVITY_DEFAULT_CURRENCY,
    name: text(details.toName) ?? text(details.name),
    accountLast4: text(details.toAccountLast4),
    reference: text(details.transferId) ?? text(details.folio),
    folio: text(details.folio)
  };
}

export function toActivityPage(response: unknown): ActivityPage {
  const body = (response ?? {}) as { totalFilteredRecords?: unknown; pageItems?: unknown };
  if (!Array.isArray(body.pageItems)) {
    // Not this API (e.g. an HTML page of the gateway): an error, never «you have no activity».
    throw new Error('unexpected activity response');
  }
  const total = Number(body.totalFilteredRecords);
  return {
    total: Number.isFinite(total) ? total : body.pageItems.length,
    received: body.pageItems.length,
    items: body.pageItems.map(toActivityItem).filter((item): item is ActivityItem => item !== null)
  };
}

/** Adds a page without repeating rows: new activity pushes the older rows into the next page. */
export function mergeActivity(current: ActivityItem[], next: ActivityItem[]): ActivityItem[] {
  const known = new Set(current.map(item => item.id));
  return [...current, ...next.filter(item => !known.has(item.id))];
}

function dayKey(date: Date | null): string {
  return date ? `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}` : 'unknown';
}

/** Days in the order of the server (newest first). */
export function groupByDay(items: ActivityItem[]): ActivityDay[] {
  const days: ActivityDay[] = [];
  for (const item of items) {
    const key = dayKey(item.date);
    let day = days[days.length - 1];
    if (!day || day.key !== key) {
      day = { key, date: item.date, items: [] };
      days.push(day);
    }
    day.items.push(item);
  }
  return days;
}

/** i18n key for today and yesterday; null for other days (the page writes the date). */
export function relativeDay(date: Date | null, now = new Date()): 'Today' | 'Yesterday' | null {
  const key = dayKey(date);
  if (!date) {
    return null;
  }
  if (key === dayKey(now)) {
    return 'Today';
  }
  return key === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) ? 'Yesterday' : null;
}
