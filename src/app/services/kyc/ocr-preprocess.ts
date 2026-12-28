/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Image preparation for the offline OCR of ID documents. Pure functions on pixel data: unit-tested.
 *
 * The INE and the passport print black text over colourful security backgrounds (guilloches, holograms).
 * Tesseract reads colour as luminance, so the background pattern turns into grey noise around the letters.
 * Taking the brightest channel of each pixel keeps black text black and turns pastel backgrounds almost white;
 * then the contrast is stretched between the 2nd and 98th percentiles (dim or washed-out photos).
 */
import { type DocKind, type Rect } from './document-detector';
import { type DocumentReading, type FieldKey, type OcrBox } from './document-fields';

/** Tesseract page segmentation modes used here. */
export const PSM = { AUTO: '3', BLOCK: '6', LINE: '7' } as const;

/** Characters of the coded fields (CURP, voter key, passport MRZ). */
export const CODE_WHITELIST = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ0123456789';
export const MRZ_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';

/** In place: RGBA → grey (brightest channel) with the contrast stretched; alpha set to opaque. */
export function enhanceForOcr(data: Uint8ClampedArray | Uint8Array): void {
  const n = data.length >> 2;
  if (!n) {
    return;
  }
  const hist = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.max(data[i], data[i + 1], data[i + 2]);
    data[i] = v;
    hist[v]++;
  }
  const lo = percentile(hist, n, 0.02);
  let hi = percentile(hist, n, 0.98);
  if (hi - lo < 24) {
    hi = Math.min(255, lo + 24); // almost flat image: do not amplify noise
  }
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    lut[v] = Math.max(0, Math.min(255, Math.round(((v - lo) * 255) / (hi - lo))));
  }
  for (let i = 0; i < data.length; i += 4) {
    const v = lut[data[i]];
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
}

function percentile(hist: Uint32Array, total: number, p: number): number {
  const target = total * p;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= target) {
      return v;
    }
  }
  return 255;
}

/**
 * Part of the card read on the first pass (fractions). INE front: the text column only — the header, the
 * holder's photo, the ghost photo and the signature are left out, so the OCR is faster and gets less noise.
 * Passport: the whole page (the machine-readable zone is at the bottom).
 */
export function firstPassArea(kind: DocKind): Rect {
  return kind === 'INE' ? { x: 0.27, y: 0.17, w: 0.72, h: 0.8 } : { x: 0, y: 0, w: 1, h: 1 };
}

/** A second, targeted reading of one field that the first pass missed. */
export interface RereadZone {
  key: FieldKey | 'mrz';
  /** Area to read, in the pixels of the card image. */
  rect: Rect;
  psm: string;
  whitelist?: string;
  /** Height (px) the text line is scaled to before reading. */
  lineHeight: number;
}

/**
 * Template areas (fractions of the card image, which includes a 2.5 % margin) of the fields that can be read
 * again on their own. The values are wide on purpose: the INE models (E–H) move them a little.
 */
const ZONES: Record<DocKind, Partial<Record<FieldKey | 'mrz', Rect & { lines: number }>>> = {
  INE: {
    name: { x: 0.29, y: 0.23, w: 0.4, h: 0.23, lines: 4 },
    address: { x: 0.29, y: 0.42, w: 0.48, h: 0.21, lines: 4 },
    voterKey: { x: 0.29, y: 0.6, w: 0.56, h: 0.09, lines: 1 },
    curp: { x: 0.29, y: 0.655, w: 0.5, h: 0.09, lines: 1 },
  },
  PASSPORT: {
    mrz: { x: 0.02, y: 0.74, w: 0.96, h: 0.24, lines: 2 },
  },
};

/**
 * Zones to read again for the required fields still missing. A code line found by its label on the first pass
 * («CLAVE DE ELECTOR», «CURP») is read from that line to the right edge instead of the template.
 */
export function rereadZones(
  kind: DocKind,
  reading: DocumentReading | null,
  width: number,
  height: number,
  labelBoxes: Partial<Record<'voterKey' | 'curp', OcrBox>> = {}
): RereadZone[] {
  const missing = new Set<FieldKey | 'mrz'>(reading?.missing ?? Object.keys(ZONES[kind]) as FieldKey[]);
  if (kind === 'PASSPORT' && !reading?.mrz) {
    missing.add('mrz');
  }
  const out: RereadZone[] = [];
  for (const key of missing) {
    const z = ZONES[kind][key];
    if (!z) {
      continue;
    }
    const coded = key === 'voterKey' || key === 'curp' || key === 'mrz';
    const label = key === 'voterKey' || key === 'curp' ? labelBoxes[key] : undefined;
    const rect = label
      ? clampRect({ x: label.x0 - width * 0.01, y: label.y0 - (label.y1 - label.y0) * 0.6, w: width * 0.97 - label.x0, h: (label.y1 - label.y0) * 2.2 }, width, height)
      : clampRect({ x: z.x * width, y: z.y * height, w: z.w * width, h: z.h * height }, width, height);
    out.push({
      key,
      rect,
      psm: z.lines === 1 ? PSM.LINE : PSM.BLOCK,
      whitelist: key === 'mrz' ? MRZ_WHITELIST : coded ? CODE_WHITELIST : undefined,
      lineHeight: coded ? 44 : 36,
    });
  }
  return out;
}

/** Scale for a zone so that one of its text lines is about `lineHeight` px tall. */
export function zoneScale(zone: RereadZone, kind: DocKind): number {
  const lines = ZONES[kind][zone.key]?.lines ?? 1;
  // A line of text takes ~70 % of its slot (the rest is line spacing).
  const lineSlot = zone.rect.h / Math.max(1, lines) / (lines === 1 ? 2.2 : 1);
  return Math.max(1, Math.min(4, zone.lineHeight / Math.max(1, lineSlot * 0.7)));
}

function clampRect(r: Rect, width: number, height: number): Rect {
  const x = Math.max(0, Math.min(width - 1, r.x));
  const y = Math.max(0, Math.min(height - 1, r.y));
  return { x, y, w: Math.max(1, Math.min(width - x, r.w)), h: Math.max(1, Math.min(height - y, r.h)) };
}
