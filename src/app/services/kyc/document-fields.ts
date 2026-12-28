/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Key fields of an INE or a Mexican passport in OCR text (identification guide). Pure functions.
 * The values stay in memory (to tell the user what could not be read and to compare the CURP with
 * the one typed in the form); only "found / valid" flags go to the evidence record.
 */
import { type DocKind } from './document-detector';

export interface OcrBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrLine {
  text: string;
  bbox?: OcrBox;
  confidence?: number;
  words?: { text: string; bbox: OcrBox; confidence?: number }[];
}

export type FieldKey = 'name' | 'curp' | 'voterKey' | 'address' | 'birthDate' | 'passportNumber' | 'nationality';

export interface FieldRead {
  found: boolean;
  /** Passed its own check (CURP / MRZ check digit, valid date). */
  valid: boolean;
  value?: string;
  bbox?: OcrBox;
}

export interface DocumentReading {
  kind: DocKind;
  fields: Partial<Record<FieldKey, FieldRead>>;
  /** Required fields that were not read (in display order). */
  missing: FieldKey[];
  /** Every required field was read. */
  readable: boolean;
  /** Mean OCR confidence (0–100). */
  confidence: number;
  /** The passport machine-readable zone was read with valid check digits. */
  mrz: boolean;
}

/** Fields that must be legible. */
export const REQUIRED_FIELDS: Record<DocKind, FieldKey[]> = {
  INE: ['name', 'curp', 'voterKey', 'address'],
  PASSPORT: ['name', 'passportNumber', 'birthDate'],
};

const CURP_STATES = new Set([
  'AS', 'BC', 'BS', 'CC', 'CL', 'CM', 'CS', 'CH', 'DF', 'DG', 'GT', 'GR', 'HG', 'JC', 'MC', 'MN', 'MS', 'NT', 'NL',
  'OC', 'PL', 'QT', 'QR', 'SP', 'SL', 'SR', 'TC', 'TS', 'TL', 'VZ', 'YN', 'ZS', 'NE',
]);

/** OCR confusions, by the kind of character expected at a position. */
const TO_DIGIT: Record<string, string> = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', J: '1', Z: '2', S: '5', B: '8', G: '6', T: '7', A: '4' };
const TO_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '4': 'A', '5': 'S', '6': 'G', '8': 'B', '7': 'T' };

/** Upper case, no accents (Ñ kept), single spaces. */
export function normalize(text: string): string {
  return text
    .toUpperCase()
    .normalize('NFD')
    .replace(/N\u0303/g, 'Ñ')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[|]/g, 'I')
    .replace(/\s+/g, ' ')
    .trim();
}

/** CURP check digit (RENAPO): weights 18..2 over the 17 first characters. */
export function curpCheckDigit(first17: string): string {
  const dict = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const v = dict.indexOf(first17[i]);
    if (v < 0) {
      return '';
    }
    sum += v * (18 - i);
  }
  return String((10 - (sum % 10)) % 10);
}

/** A CURP in a run of characters, fixing OCR confusions; prefers one with a valid check digit. */
export function findCurp(text: string): FieldRead {
  const chars = normalize(text).replace(/[^A-ZÑ0-9]/g, '');
  let fallback: FieldRead | null = null;
  for (let i = 0; i + 18 <= chars.length; i++) {
    const c = fixPattern(chars.slice(i, i + 18), 'LLLLDDDDDDXLLLLLAD');
    if (!c || !/^[HMX]$/.test(c[10])) {
      continue;
    }
    if (!CURP_STATES.has(c.slice(11, 13)) || !validYyMmDd(c.slice(4, 10))) {
      continue;
    }
    // Position 17 is a digit for people born before 2000 and a letter after: try both readings.
    const alt = TO_DIGIT[c[16]] ?? TO_LETTER[c[16]];
    for (const candidate of alt ? [c, c.slice(0, 16) + alt + c[17]] : [c]) {
      if (curpCheckDigit(candidate.slice(0, 17)) === candidate[17]) {
        return { found: true, valid: true, value: candidate };
      }
    }
    fallback = fallback ?? { found: true, valid: false, value: c };
  }
  return fallback ?? { found: false, valid: false };
}

/** Same CURP, ignoring the usual OCR confusions (O/0/D, I/J/L/1, S/5, B/8, Z/2, G/6). */
export function sameCurp(a: string | null | undefined, b: string | null | undefined): boolean {
  const key = (v: string) => normalize(v).replace(/[^A-ZÑ0-9]/g, '').replace(/[OQD]/g, '0').replace(/[ILJ]/g, '1')
    .replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2').replace(/G/g, '6');
  return !!a && !!b && key(a).length === 18 && key(a) === key(b);
}

/** INE voter key (clave de elector): 6 letters, birth date (yymmdd), state (2 digits), H/M, 3 digits. */
export function findVoterKey(text: string): FieldRead {
  const chars = normalize(text).replace(/[^A-ZÑ0-9]/g, '');
  for (let i = 0; i + 18 <= chars.length; i++) {
    const c = fixPattern(chars.slice(i, i + 18), 'LLLLLLDDDDDDDDXDDD');
    if (!c || !/^[HMX]$/.test(c[14])) {
      continue;
    }
    const state = Number(c.slice(12, 14));
    if (validYyMmDd(c.slice(6, 12)) && state >= 1 && state <= 32) {
      return { found: true, valid: true, value: c };
    }
  }
  return { found: false, valid: false };
}

/** Printed labels of the INE that the parser relies on (read with OCR slips). */
const INE_LABELS = ['NOMBRE', 'DOMICILIO', 'CLAVE', 'ELECTOR', 'CURP', 'SEXO', 'FECHA', 'NACIMIENTO', 'REGISTRO', 'SECCION', 'VIGENCIA', 'ESTADO'];

/** Letters that the OCR reads as digits inside a word. */
const LABEL_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '5': 'S', '8': 'B', '4': 'A', '6': 'G', '2': 'Z', '7': 'T' };

/** Levenshtein distance, stopping early above `max`. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) {
    return max + 1;
  }
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) {
      return max + 1;
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * The canonical label for a word read with small OCR slips («D0MICILIO», «DOMICILI0», «NOMBKE», «CUKP»), or null.
 * One wrong character for short labels, two for labels of eight letters or more.
 */
export function canonicalLabel(word: string): string | null {
  const w = word.replace(/[0-9]/g, d => LABEL_LETTER[d] ?? d);
  if (w.length < 4 || !/^[A-ZÑ]+$/.test(w)) {
    return null;
  }
  for (const label of INE_LABELS) {
    if (w === label) {
      return label;
    }
    const max = label.length >= 8 ? 2 : 1;
    if (Math.abs(w.length - label.length) <= 1 && editDistance(w, label, max) <= max) {
      return label;
    }
  }
  return null;
}

/** INE lines with their labels written correctly (the rest of the line untouched); glued labels split. */
function fixLabels(text: string): string {
  return text
    .replace(/CLAVE ?DE ?ELECTOR/g, 'CLAVE DE ELECTOR')
    .replace(/FECHA ?DE ?NACIMIENTO/g, 'FECHA DE NACIMIENTO')
    .replace(/A[ÑN]O ?DE ?REGISTRO/g, 'AÑO DE REGISTRO')
    .split(' ').map(t => canonicalLabel(t) ?? t).join(' ');
}

/** Lines of the card header, never part of the name. */
const HEADER = /\b(INSTITUTO|NACIONAL|ELECTORAL|CREDENCIAL|VOTAR|MEXICO|ESTADOS UNIDOS)\b/;

/**
 * INE name without a readable «NOMBRE» label: up to three lines of letters just above «DOMICILIO».
 * Accepted with at least two words (surname and given name).
 */
function nameAboveAddress(lines: { n: string; bbox?: OcrBox; words?: { text: string; bbox: OcrBox }[] }[]): FieldRead {
  const at = lines.findIndex(l => /\bDOMICILIO\b/.test(l.n));
  if (at <= 0) {
    return { found: false, valid: false };
  }
  const parts: string[] = [];
  let box: OcrBox | undefined;
  for (let i = at - 1; i >= Math.max(0, at - 3); i--) {
    if (HEADER.test(lines[i].n) || /\d/.test(lines[i].n)) {
      break;
    }
    const cleaned = cleanTokens(lines[i].n, false);
    if (cleaned) {
      parts.unshift(cleaned);
      box = union(box, lines[i].bbox);
    }
  }
  const value = parts.join(' ').trim();
  const found = value.split(' ').filter(t => t.length >= 2).length >= 2 && value.length >= 5;
  return { found, valid: found, value: found ? value : undefined, bbox: box };
}

/** Box of the line that carries a label (used to read that line again on its own). */
export function labelLineBox(lines: OcrLine[], label: 'CLAVE' | 'CURP'): OcrBox | undefined {
  for (const l of lines) {
    const tokens = normalize(l.text).split(' ').map(t => canonicalLabel(t));
    if (tokens.includes(label) && l.bbox) {
      return l.bbox;
    }
  }
  return undefined;
}

/**
 * INE address without a readable «DOMICILIO» label: the lines just above the voter key (or the CURP), after
 * the name block. Accepted when it looks like an address: at least two words and a number (street number or
 * postal code).
 */
function addressAboveCodes(lines: { n: string; bbox?: OcrBox; words?: { text: string; bbox: OcrBox }[] }[]): FieldRead {
  const stop = lines.findIndex(l => /\b(CLAVE|ELECTOR|CURP)\b/.test(l.n) || findVoterKey(l.n).found || findCurp(l.n).valid);
  if (stop <= 0) {
    return { found: false, valid: false };
  }
  const nameAt = lines.findIndex(l => /\bNOMBRE\b/.test(l.n));
  let from = Math.max(nameAt >= 0 ? nameAt + 1 : 0, stop - 3);
  // The address starts with the street and its number: name lines above it (no digits) are skipped.
  while (from < stop && !/\d/.test(lines[from].n)) {
    from++;
  }
  const parts: string[] = [];
  let box: OcrBox | undefined;
  for (let i = from; i < stop; i++) {
    const cleaned = cleanTokens(lines[i].n, true);
    if (cleaned.split(' ').length >= 2 && !/\bNOMBRE\b/.test(lines[i].n)) {
      parts.push(cleaned);
      box = union(box, lines[i].bbox);
    }
  }
  const value = parts.join(' ').trim();
  const found = parts.length >= 1 && value.length >= 10 && /\d/.test(value) && value.split(' ').length >= 3;
  return { found, valid: found, value: found ? value : undefined, bbox: box };
}

/** Reads the fields of the document from the OCR lines (top to bottom). */
export function readDocument(kind: DocKind, lines: OcrLine[]): DocumentReading {
  const norm = lines
    .map(l => ({ ...l, n: kind === 'INE' ? fixLabels(normalize(l.text)) : normalize(l.text) }))
    .filter(l => l.n.length > 0);
  const fields: Partial<Record<FieldKey, FieldRead>> = {};
  let mrz = false;

  if (kind === 'INE') {
    // «SEXO H» and the date of birth are printed on the name lines (right column): they are removed
    // from the text, not taken as the end of the name.
    fields.name = labelledBlock(norm, /\bNOMBRE\b/, /\b(DOMICILIO|CLAVE|CURP)\b/, 2, 3);
    if (!fields.name.found) {
      fields.name = nameAboveAddress(norm);
    }
    fields.address = labelledBlock(norm, /\bDOMICILIO\b/, /\b(CLAVE|ELECTOR|CURP|ESTADO|REGISTRO)\b/, 2, 3, true);
    if (!fields.address.found) {
      fields.address = addressAboveCodes(norm);
    }
    fields.curp = withWordBox(withLine(norm, findCurp), norm);
    fields.voterKey = withWordBox(withLine(norm, findVoterKey), norm);
    fields.birthDate = withLine(norm, findDate);
  } else {
    const m = readMrz(norm.map(l => l.n));
    if (m) {
      mrz = true;
      Object.assign(fields, m);
    } else {
      fields.passportNumber = withLine(norm, findPassportNumber);
      fields.birthDate = withLine(norm, findDate);
      fields.nationality = withLine(norm, t => (/\bMEXICAN[AO]\b|\bMEX\b/.test(t) ? { found: true, valid: true, value: 'MEX' } : { found: false, valid: false }));
      fields.name = passportName(norm);
    }
  }

  // Legible = found with a valid pattern («CURP, 18 caracteres, patrón válido»); the CURP check
  // digit is kept as a separate flag (an OCR confusion such as I/J can break it on a legible card).
  const missing = REQUIRED_FIELDS[kind].filter(k => !fields[k]?.found);
  const confs = lines.map(l => l.confidence).filter((c): c is number => typeof c === 'number');
  return {
    kind,
    fields,
    missing,
    readable: missing.length === 0,
    confidence: confs.length ? Math.round(confs.reduce((a, b) => a + b, 0) / confs.length) : 0,
    mrz,
  };
}

/** Passport machine-readable zone (TD3, 2 × 44): number, nationality, birth date and name, with check digits. */
export function readMrz(lines: string[]): Partial<Record<FieldKey, FieldRead>> | null {
  const clean = lines.map(l => l.replace(/[«‹]/g, '<').replace(/\s/g, '').replace(/K(?=<)|(?<=<)K/g, '<'));
  const i1 = clean.findIndex(l => /^P[<A-Z]MEX/.test(l) || /^P<[A-Z]{3}/.test(l));
  if (i1 < 0 || i1 + 1 >= clean.length) {
    return null;
  }
  const l1 = clean[i1];
  const l2 = clean[i1 + 1];
  if (l2.length < 28) {
    return null;
  }
  const check = fixPattern(l2[9], 'D');
  let num = l2.slice(0, 9);
  // Mexican passport numbers start with a letter (G…): a leading digit is usually an OCR confusion.
  const asLetter = TO_LETTER[num[0]] ? TO_LETTER[num[0]] + num.slice(1) : null;
  if (asLetter && mrzCheck(asLetter) === check) {
    num = asLetter;
  }
  const birth = fixPattern(l2.slice(13, 19), 'DDDDDD');
  const okNum = mrzCheck(num) === check;
  const okBirth = !!birth && mrzCheck(birth) === fixPattern(l2[19], 'D') && validYyMmDd(birth);
  const nationality = l2.slice(10, 13);
  const names = l1.slice(5).split('<<');
  const surname = (names[0] ?? '').replace(/</g, ' ').trim();
  const given = (names[1] ?? '').replace(/</g, ' ').trim();
  if (!okNum && !okBirth) {
    return null;
  }
  return {
    passportNumber: { found: true, valid: okNum, value: num.replace(/</g, '') },
    birthDate: { found: !!birth, valid: okBirth, value: birth ?? undefined },
    nationality: { found: /^[A-Z]{3}$/.test(nationality), valid: /^[A-Z]{3}$/.test(nationality), value: nationality },
    name: { found: !!surname && !!given, valid: !!surname && !!given, value: `${given} ${surname}`.trim() },
  };
}

function mrzCheck(s: string): string {
  const w = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const v = ch === '<' ? 0 : /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 55;
    sum += v * w[i % 3];
  }
  return String(sum % 10);
}

function findDate(text: string): FieldRead {
  const m = /(\d{2})[/.\- ](\d{2})[/.\- ](\d{4})/.exec(text);
  if (!m) {
    return { found: false, valid: false };
  }
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const valid = mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2100;
  return { found: true, valid, value: `${m[3]}-${m[2]}-${m[1]}` };
}

function findPassportNumber(text: string): FieldRead {
  if (!/PASAPORTE|PASSPORT|NO\.?|N°/.test(text) && !/\b[A-Z]\d{8}\b/.test(text)) {
    return { found: false, valid: false };
  }
  const m = /\b([A-Z]\d{8}|[A-Z]{2}\d{7}|\d{9})\b/.exec(text);
  return m ? { found: true, valid: true, value: m[1] } : { found: false, valid: false };
}

function passportName(lines: { n: string; bbox?: OcrBox }[]): FieldRead {
  const surname = labelledBlock(lines, /APELLIDOS|SURNAME/, /NOMBRE|GIVEN|NACIONALIDAD/, 1, 1);
  const given = labelledBlock(lines, /NOMBRES?\b|GIVEN NAMES/, /NACIONALIDAD|NATIONALITY|FECHA/, 1, 1);
  const value = [given.value, surname.value].filter(Boolean).join(' ');
  const found = surname.found && given.found;
  return { found, valid: found, value: found ? value : undefined, bbox: union(surname.bbox, given.bbox) };
}

/**
 * The text after a label line (also on the label's own line), until a stop label; found when there are
 * at least `minTokens` words. Addresses keep digits; names only keep letters.
 */
function labelledBlock(
  lines: { n: string; bbox?: OcrBox; words?: { text: string; bbox: OcrBox }[] }[],
  label: RegExp,
  stop: RegExp,
  minTokens: number,
  maxLines: number,
  keepDigits = false
): FieldRead {
  const at = lines.findIndex(l => label.test(l.n));
  if (at < 0) {
    return { found: false, valid: false };
  }
  const parts: string[] = [];
  let box: OcrBox | undefined;
  const add = (text: string, line?: { bbox?: OcrBox; words?: { text: string; bbox: OcrBox }[] }) => {
    const cleaned = cleanTokens(text, keepDigits);
    if (cleaned) {
      parts.push(cleaned);
      // Box of the words that belong to the value only (on the INE the date of birth and the sex are
      // printed on the same lines as the name, further right).
      box = union(box, valueBox(cleaned, line) ?? line?.bbox);
    }
  };
  add(lines[at].n.replace(new RegExp(label.source, 'g'), ' ').split(stop)[0], lines[at].words?.length ? { words: lines[at].words } : undefined);
  for (let i = at + 1; i < lines.length && i <= at + maxLines; i++) {
    if (stop.test(lines[i].n) && !label.test(lines[i].n)) {
      // Text before the stop label on the same line still belongs to the block.
      const before = lines[i].n.split(stop)[0];
      if (before.trim()) {
        add(before, lines[i]);
      }
      break;
    }
    add(lines[i].n, lines[i]);
  }
  const value = parts.join(' ').trim();
  const tokens = value.split(' ').filter(t => t.length >= 2);
  const found = tokens.length >= minTokens && value.length >= (keepDigits ? 10 : 5);
  return { found, valid: found, value: found ? value : undefined, bbox: box };
}

/** Union of the boxes of the words of a line that make up `value` (null when the line has no words). */
function valueBox(value: string, line?: { words?: { text: string; bbox: OcrBox }[] }): OcrBox | undefined {
  if (!line?.words?.length) {
    return undefined;
  }
  const tokens = new Set(value.split(' '));
  let box: OcrBox | undefined;
  for (const w of line.words) {
    const t = normalize(w.text).replace(keepChars, '');
    if (t && tokens.has(t)) {
      box = union(box, w.bbox);
    }
  }
  return box;
}

const keepChars = /[^A-ZÑ0-9 ,.#\-]/g;

/** Removes labels of the INE's right column and noise. */
function cleanTokens(text: string, keepDigits: boolean): string {
  const t = text
    .replace(/\b(FECHA DE NACIMIENTO|FECHA|NACIMIENTO|SEXO [HM]|SEXO|EDAD)\b.*$/, '')
    .replace(keepDigits ? /[^A-ZÑ0-9 ,.#\-]/g : /[^A-ZÑ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t
    .split(' ')
    .filter(w => w.length >= 2 || /\d/.test(w))
    .join(' ');
}

/** Narrows the box of a code (CURP, voter key) to the word that holds it. */
function withWordBox(field: FieldRead, lines: { words?: { text: string; bbox: OcrBox }[] }[]): FieldRead {
  if (!field.found || !field.value) {
    return field;
  }
  const tail = field.value.slice(-8);
  for (const l of lines) {
    const w = (l.words ?? []).find(x => normalize(x.text).replace(/[^A-ZÑ0-9]/g, '').length >= 12
      && normalize(x.text).replace(/[OQD]/g, '0').includes(tail.replace(/[OQD]/g, '0').slice(-4)));
    if (w) {
      return { ...field, bbox: w.bbox };
    }
  }
  return field;
}

/** Runs a finder line by line (keeps the line's box), then on all the text joined. */
function withLine(lines: { n: string; bbox?: OcrBox; words?: { text: string; bbox: OcrBox }[] }[], finder: (text: string) => FieldRead): FieldRead {
  let fallback: FieldRead | null = null;
  for (const l of lines) {
    const r = finder(l.n);
    if (r.found && r.valid) {
      return { ...r, bbox: l.bbox };
    }
    if (r.found && !fallback) {
      fallback = { ...r, bbox: l.bbox };
    }
  }
  if (fallback) {
    return fallback;
  }
  return finder(lines.map(l => l.n).join(' '));
}

/** Applies a pattern of L (letter), D (digit), X (H/M), A (letter or digit) with OCR fixes; null when it does not fit. */
function fixPattern(s: string, pattern: string): string | null {
  if (s.length !== pattern.length) {
    return null;
  }
  let out = '';
  for (let i = 0; i < s.length; i++) {
    let ch = s[i];
    const p = pattern[i];
    if (p === 'D' && !/\d/.test(ch)) {
      ch = TO_DIGIT[ch] ?? ch;
      if (!/\d/.test(ch)) {
        return null;
      }
    } else if ((p === 'L' || p === 'X') && !/[A-ZÑ]/.test(ch)) {
      ch = TO_LETTER[ch] ?? ch;
      if (!/[A-ZÑ]/.test(ch)) {
        return null;
      }
    } else if (p === 'A' && !/[A-Z0-9]/.test(ch)) {
      return null;
    }
    out += ch;
  }
  return out;
}

function validYyMmDd(s: string): boolean {
  if (!/^\d{6}$/.test(s)) {
    return false;
  }
  const mm = Number(s.slice(2, 4));
  const dd = Number(s.slice(4, 6));
  return mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31;
}

function union(a?: OcrBox, b?: OcrBox): OcrBox | undefined {
  if (!a) {
    return b;
  }
  if (!b) {
    return a;
  }
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}
