/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Declared transaction profile (selfservice-plugin `/self/transaction-profile`): the operations a client expects to do
 * with the account. Pure helpers: they validate the answers of the server, compare profiles and write the values.
 */

import { parseActivityDate } from '@services/activity/activity-feed';

/** Action of the plugin (`StepUpAction`) the authorization is bound to. */
export const UPDATE_TRANSACTION_PROFILE = 'UPDATE_TRANSACTION_PROFILE';

/** One option of a catalogue. */
export type ChoiceField = 'incomePeriod' | 'sourceOfFunds' | 'depositCount' | 'depositAmount' | 'withdrawalCount' | 'withdrawalAmount'
  | 'occupation';
/** One or more options, always in alphabetical order: the authorization is bound to the exact list. */
export type ChoicesField = 'accountReasons' | 'depositMethods' | 'withdrawalMethods';
export type AmountField = 'incomeAmount' | 'monthlyExpenses';
export type ProfileFieldKey = ChoiceField | ChoicesField | AmountField | 'internationalTransfers' | 'activitySector' | 'economicActivity';

export type ProfileValue = string | string[] | number | boolean | null;

/** `null`: not answered yet, or not asked by this institution. */
export type ProfileValues = Record<ProfileFieldKey, ProfileValue>;

export interface ProfileFieldInfo {
  key: ProfileFieldKey;
  /** `activity` is searched; `sector` comes with the activity and is never chosen on its own. */
  kind: 'choice' | 'choices' | 'amount' | 'flag' | 'activity' | 'sector';
  /** i18n key. */
  label: string;
  /** i18n key. */
  hint?: string;
}

export interface ProfileGroup {
  /** i18n key. */
  title: string;
  icon: string;
  fields: ProfileFieldInfo[];
}

const SEVERAL_WAYS = 'If you will use several ways, choose all of them.';

export const PROFILE_GROUPS: ProfileGroup[] = [
  {
    title: 'Your account', icon: 'wallet-outline',
    fields: [{ key: 'accountReasons', kind: 'choices', label: 'Reason for opening the account' }]
  },
  {
    title: 'Your income and expenses', icon: 'cash-outline',
    fields: [
      { key: 'incomeAmount', kind: 'amount', label: 'Ordinary income' },
      { key: 'incomePeriod', kind: 'choice', label: 'How often you receive it' },
      { key: 'sourceOfFunds', kind: 'choice', label: 'Source of funds' },
      { key: 'monthlyExpenses', kind: 'amount', label: 'Monthly expenses' }
    ]
  },
  {
    title: 'Deposits', icon: 'arrow-down-outline',
    fields: [
      { key: 'depositCount', kind: 'choice', label: 'Planned deposits per month' },
      { key: 'depositAmount', kind: 'choice', label: 'Monthly amount of deposits' },
      { key: 'depositMethods', kind: 'choices', label: 'How you will deposit', hint: SEVERAL_WAYS }
    ]
  },
  {
    title: 'Withdrawals', icon: 'arrow-up-outline',
    fields: [
      { key: 'withdrawalCount', kind: 'choice', label: 'Planned withdrawals per month' },
      { key: 'withdrawalAmount', kind: 'choice', label: 'Monthly amount of withdrawals' },
      { key: 'withdrawalMethods', kind: 'choices', label: 'How you will withdraw', hint: SEVERAL_WAYS }
    ]
  },
  {
    title: 'Other countries', icon: 'globe-outline',
    fields: [{ key: 'internationalTransfers', kind: 'flag', label: 'Will you send or receive money from other countries?' }]
  },
  {
    title: 'Your activity', icon: 'briefcase-outline',
    fields: [
      { key: 'occupation', kind: 'choice', label: 'Occupation' },
      { key: 'activitySector', kind: 'sector', label: 'Group or sector of the activity' },
      { key: 'economicActivity', kind: 'activity', label: 'Economic activity' }
    ]
  }
];

export const PROFILE_FIELDS: ProfileFieldInfo[] = PROFILE_GROUPS.reduce<ProfileFieldInfo[]>((all, g) => all.concat(g.fields), []);

export interface CatalogOption {
  key: string;
  /** Already in the language that was asked for. */
  name: string;
}

/** An economic activity with the sector it belongs to. */
export interface EconomicActivity extends CatalogOption {
  sectorKey: string;
  sectorName: string;
}

/** Names of what was chosen, as the server says them: an option may no longer be in the catalogues. */
export type ProfileNames = Partial<Record<ProfileFieldKey, string[]>>;

export type ChangeStatus = 'APPLIED' | 'PENDING_REVIEW' | 'REJECTED';

export interface ProfileFieldChange {
  field: ProfileFieldInfo;
  previous: ProfileValue;
  current: ProfileValue;
  previousNames: string[];
  currentNames: string[];
}

export interface ProfileChange {
  folio: string;
  status: ChangeStatus;
  /** i18n key. */
  channel: string;
  /** Clock of the institution. */
  date: Date | null;
  /** First declaration: there was nothing before. */
  first: boolean;
  changes: ProfileFieldChange[];
}

export interface TransactionProfileState {
  enabled: boolean;
  /** How this institution confirms an update; null when it cannot be updated from the app. */
  authentication: 'PIN' | 'CODE' | null;
  profile: ProfileValues | null;
  names: ProfileNames;
  updatedAt: Date | null;
  pending: ProfileChange | null;
  catalogs: Partial<Record<ProfileFieldKey, CatalogOption[]>>;
  /** The institution has loaded its economic activities. */
  asksActivity: boolean;
  currency: string;
  maxAmount: number;
  declaration: { version: string; text: string };
}

const CHANNELS: Record<string, string> = {
  MOBILE: 'Mobile app',
  ONLINE_BANKING: 'Online banking',
  ONBOARDING: 'When your account was opened',
  BRANCH: 'Branch'
};

type Raw = Record<string, unknown>;

const object = (value: unknown): Raw | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Raw : null;

const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';

const texts = (value: unknown): string[] => (Array.isArray(value) ? value : []).map(text).filter(Boolean);

function readValue(field: ProfileFieldInfo, raw: unknown): ProfileValue {
  switch (field.kind) {
    case 'choices': {
      const keys = texts(raw).sort();
      return keys.length ? keys : null;
    }
    case 'flag':
      return typeof raw === 'boolean' ? raw : null;
    case 'amount':
      return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : null;
    default:
      return text(raw) || null;
  }
}

export function emptyProfile(): ProfileValues {
  return readProfile({});
}

function readProfile(raw: Raw): ProfileValues {
  return PROFILE_FIELDS.reduce((values, field) => ({ ...values, [field.key]: readValue(field, raw[field.key]) }), {} as ProfileValues);
}

function readOptions(raw: unknown): CatalogOption[] {
  return (Array.isArray(raw) ? raw : [])
    .map(object)
    .filter((row): row is Raw => !!row && !!text(row.key) && !!text(row.name))
    .map(row => ({ key: text(row.key), name: text(row.name) }));
}

export function toProfileChange(raw: unknown): ProfileChange | null {
  const row = object(raw);
  const status = text(row?.status) as ChangeStatus;
  if (!row || !text(row.folio) || !['APPLIED', 'PENDING_REVIEW', 'REJECTED'].includes(status)) {
    return null;
  }
  const changes = (Array.isArray(row.changes) ? row.changes : []).reduce<ProfileFieldChange[]>((all, item) => {
    const change = object(item);
    const field = PROFILE_FIELDS.find(f => f.key === change?.field);
    return change && field
      ? all.concat({
        field, previous: readValue(field, change.previous), current: readValue(field, change.current),
        previousNames: texts(change.previousNames), currentNames: texts(change.currentNames)
      })
      : all;
  }, []);
  return {
    folio: text(row.folio),
    status,
    channel: CHANNELS[text(row.channel)] ?? 'Another channel',
    date: parseActivityDate(row.createdAt),
    first: row.first === true,
    changes
  };
}

/** Throws when the answer is not of this API (e.g. an HTML page of the gateway). */
export function toTransactionProfileState(response: unknown): TransactionProfileState {
  const body = object(response);
  if (!body || typeof body.enabled !== 'boolean') {
    throw new Error('unexpected transaction profile response');
  }
  const profile = object(body.profile);
  const names = object(profile?.names) ?? {};
  const catalogs = object(body.catalogs) ?? {};
  const read = PROFILE_FIELDS.reduce<Partial<Record<ProfileFieldKey, CatalogOption[]>>>(
    (all, { key }) => catalogs[key] ? { ...all, [key]: readOptions(catalogs[key]) } : all, {}
  );
  const declaration = object(body.declaration) ?? {};
  const authentication = body.authentication === 'PIN' || body.authentication === 'CODE' ? body.authentication : null;
  const currency = text(body.currency);
  return {
    // A server with the first version of the form has other fields: nothing can be declared with this one.
    enabled: body.enabled && !!read.incomePeriod?.length,
    authentication,
    profile: profile ? readProfile(profile) : null,
    names: PROFILE_FIELDS.reduce<ProfileNames>((all, { key }) => ({ ...all, [key]: texts(names[key]) }), {}),
    updatedAt: parseActivityDate(profile?.updatedAt),
    pending: toProfileChange(body.pending),
    catalogs: read,
    asksActivity: body.asksActivity === true,
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'MXN',
    maxAmount: Number(body.maxAmount) || 0,
    declaration: { version: text(declaration.version), text: text(declaration.text) }
  };
}

export function toProfileHistory(response: unknown): { items: ProfileChange[]; received: number; hasMore: boolean } {
  const body = object(response);
  if (!body || !Array.isArray(body.items)) {
    throw new Error('unexpected transaction profile history');
  }
  return {
    items: body.items.map(toProfileChange).filter((c): c is ProfileChange => !!c),
    received: body.items.length,
    hasMore: body.hasMore === true
  };
}

export function toEconomicActivities(response: unknown): EconomicActivity[] {
  const body = object(response);
  if (!body || !Array.isArray(body.items)) {
    throw new Error('unexpected economic activities');
  }
  return body.items
    .map(object)
    .filter((row): row is Raw => !!row && !!text(row.key) && !!text(row.name) && !!text(row.sectorKey))
    .map(row => ({
      key: text(row.key), name: text(row.name), sectorKey: text(row.sectorKey), sectorName: text(row.sectorName) || text(row.sectorKey)
    }));
}

/** What this institution asks: occupation and activity depend on the catalogues it has loaded. */
export function isAsked(field: ProfileFieldInfo, state: TransactionProfileState): boolean {
  if (field.kind === 'activity' || field.kind === 'sector') {
    return state.asksActivity;
  }
  return field.key !== 'occupation' || !!state.catalogs.occupation?.length;
}

const same = (a: ProfileValue, b: ProfileValue) => JSON.stringify(a) === JSON.stringify(b);

/** What the person changed, in the order of the form. */
export function changedFields(previous: ProfileValues | null, current: ProfileValues): ProfileFieldInfo[] {
  return PROFILE_FIELDS.filter(field => !same(previous ? previous[field.key] : null, current[field.key]));
}

/** To start the form: without the answers that can no longer be chosen. */
export function toDraft(state: TransactionProfileState): ProfileValues {
  const draft = { ...(state.profile ?? emptyProfile()) };
  for (const field of PROFILE_FIELDS) {
    const value = draft[field.key];
    const offered = (key: string) => !!state.catalogs[field.key]?.some(option => option.key === key);
    if (!isAsked(field, state) || field.kind === 'choice' && !offered(String(value))) {
      draft[field.key] = null;
    } else if (Array.isArray(value)) {
      const valid = value.filter(offered);
      draft[field.key] = valid.length ? valid : null;
    }
  }
  return draft;
}

/** Chooses or removes one option of a list. */
export function toggleOption(value: ProfileValue, key: string): string[] | null {
  const keys = Array.isArray(value) ? value : [];
  const next = keys.includes(key) ? keys.filter(k => k !== key) : [...keys, key].sort();
  return next.length ? next : null;
}

/** «15,000.50» → 15000.5; null when it is not an amount in pesos and cents. */
export function parseAmount(raw: string | null | undefined): number | null {
  const clean = (raw ?? '').replace(/[\s,$]/g, '');
  return /^\d{1,12}(\.\d{1,2})?$/.test(clean) ? Number(clean) : null;
}

/** Thousands separators, and cents only when there are some. */
export function formatNumber(value: number): string {
  const decimals = Number.isInteger(value) ? 0 : 2;
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: 2 }).format(value);
}

/** Error of one field as an i18n key; null when it is fine. */
export function profileFieldError(field: ProfileFieldInfo, values: ProfileValues, state: TransactionProfileState): string | null {
  // The sector comes with the activity, which shows the error.
  if (field.kind === 'sector' || !isAsked(field, state)) {
    return null;
  }
  const value = values[field.key];
  if (value === null) {
    switch (field.kind) {
      case 'amount':
        return 'Write an amount. If there is none, write 0.';
      case 'choices':
        return 'Choose at least one option.';
      case 'activity':
        return 'Look for your activity and choose it.';
      default:
        return 'Choose an option.';
    }
  }
  return field.kind === 'amount' && state.maxAmount > 0 && Number(value) > state.maxAmount ? 'The amount is too high.' : null;
}
