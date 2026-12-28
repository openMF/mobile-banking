/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Opening hours as the server sends them in /self/offices/{id}/services → serviceWorkingHours, e.g.
 *   "LUN-VIE 08:00-15:30; SÁB 09:00-13:00"
 * Also accepted: day lists ("LUN, MIÉ"), "A" as range word ("LUN A VIE", "08:00 A 15:00"), several ranges per
 * segment ("LUN-VIE 08:00-14:00 Y 16:00-18:00"), with or without accents. Segments that cannot be read are ignored.
 *
 * Days use JavaScript numbering: 0 = Sunday … 6 = Saturday. Times are minutes after midnight.
 */

export interface TimeRange {
  open: number;
  close: number;
}

/** Index = day (0 Sunday … 6 Saturday). An empty array is a closed day. */
export type WeekSchedule = TimeRange[][];

export type OpenState =
  | { kind: 'open'; closesAt: number; closingSoon: boolean }
  | { kind: 'closed'; opensAt: number; inDays: number; day: number }
  | { kind: 'unknown' };

/** Branch time zone. Mexico City has no daylight saving time since 2022. */
export const BRANCH_TIME_ZONE = 'America/Mexico_City';

/** "Cierra pronto" when this close to closing time. */
export const CLOSING_SOON_MINUTES = 60;

const DAY_TOKENS: Record<string, number> = { DOM: 0, LUN: 1, MAR: 2, MIE: 3, JUE: 4, VIE: 5, SAB: 6 };
const DAY = '(DOM|LUN|MAR|MIE|JUE|VIE|SAB)[A-Z]*\\.?';
const TIME_RANGE = /(\d{1,2}):(\d{2})\s*(?:-|–|—|A)\s*(\d{1,2}):(\d{2})/g;

/** Upper case without accents: "SÁB" → "SAB", "Mié" → "MIE". */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
}

function daysFrom(text: string): number[] {
  const days = new Set<number>();
  const rangeRe = new RegExp(`${DAY}\\s*(?:-|–|—|\\bA\\b)\\s*${DAY}`, 'g');
  let rest = text;
  let m: RegExpExecArray | null;
  while ((m = rangeRe.exec(text)) !== null) {
    const from = DAY_TOKENS[m[1]];
    const to = DAY_TOKENS[m[2]];
    for (let d = from, guard = 0; guard < 7; d = (d + 1) % 7, guard++) {
      days.add(d);
      if (d === to) {
        break;
      }
    }
    rest = rest.replace(m[0], ' ');
  }
  const singleRe = new RegExp(DAY, 'g');
  while ((m = singleRe.exec(rest)) !== null) {
    days.add(DAY_TOKENS[m[1]]);
  }
  return [...days];
}

/** Reads the server text; null when nothing usable is in it. */
export function parseOpeningHours(text: string | null | undefined): WeekSchedule | null {
  if (!text || !String(text).trim()) {
    return null;
  }
  const week: WeekSchedule = [[], [], [], [], [], [], []];
  let found = false;
  for (const segment of normalize(String(text)).split(/[;\n|]/)) {
    const firstTime = segment.search(/\d{1,2}:\d{2}/);
    if (firstTime < 0) {
      continue;
    }
    const days = daysFrom(segment.slice(0, firstTime));
    const ranges: TimeRange[] = [];
    let m: RegExpExecArray | null;
    TIME_RANGE.lastIndex = 0;
    while ((m = TIME_RANGE.exec(segment)) !== null) {
      const open = Number(m[1]) * 60 + Number(m[2]);
      const close = Number(m[3]) * 60 + Number(m[4]);
      if (open < close && close <= 24 * 60) {
        ranges.push({ open, close });
      }
    }
    if (!days.length || !ranges.length) {
      continue;
    }
    for (const d of days) {
      week[d].push(...ranges);
      week[d].sort((a, b) => a.open - b.open);
    }
    found = true;
  }
  return found ? week : null;
}

/** Day of week and minutes after midnight in the branch time zone. */
export function branchClock(now: Date, timeZone = BRANCH_TIME_ZONE): { day: number; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now);
    const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    const minutes = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
    if (day >= 0 && Number.isFinite(minutes)) {
      return { day, minutes };
    }
  } catch {
    // Old WebView without time zone data: fall through to the device clock.
  }
  return { day: now.getDay(), minutes: now.getHours() * 60 + now.getMinutes() };
}

/** Open now (and until when) or closed (and when it opens next). */
export function openState(week: WeekSchedule | null, now: Date, timeZone = BRANCH_TIME_ZONE): OpenState {
  if (!week || week.every(d => !d.length)) {
    return { kind: 'unknown' };
  }
  const { day, minutes } = branchClock(now, timeZone);
  const current = week[day].find(r => minutes >= r.open && minutes < r.close);
  if (current) {
    return { kind: 'open', closesAt: current.close, closingSoon: current.close - minutes <= CLOSING_SOON_MINUTES };
  }
  for (let inDays = 0; inDays <= 7; inDays++) {
    const d = (day + inDays) % 7;
    const next = week[d].find(r => inDays > 0 || r.open > minutes);
    if (next) {
      return { kind: 'closed', opensAt: next.open, inDays, day: d };
    }
  }
  return { kind: 'unknown' };
}

/** 480 → "08:00". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Compact summary, Monday first, consecutive days with the same hours grouped:
 * "Lun–Vie 08:00–15:00 · Sáb 09:00–12:45". `dayName(d)` returns the short localized name.
 */
export function summarizeWeek(week: WeekSchedule | null, dayName: (day: number) => string): string {
  if (!week) {
    return '';
  }
  const order = [1, 2, 3, 4, 5, 6, 0];
  const key = (d: number) => week[d].map(r => `${formatMinutes(r.open)}–${formatMinutes(r.close)}`).join(', ');
  const groups: { from: number; to: number; hours: string }[] = [];
  for (const d of order) {
    const hours = key(d);
    if (!hours) {
      continue;
    }
    const last = groups[groups.length - 1];
    if (last && last.hours === hours && order.indexOf(d) === order.indexOf(last.to) + 1) {
      last.to = d;
    } else {
      groups.push({ from: d, to: d, hours });
    }
  }
  return groups
    .map(g => `${g.from === g.to ? dayName(g.from) : `${dayName(g.from)}–${dayName(g.to)}`} ${g.hours}`)
    .join(' · ');
}
