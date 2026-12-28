/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Real-time checks of an ID document in the camera frame (identification guide), on grey pixel data (Uint8,
 * row-major) of a downscaled frame. Pure functions, no DOM: unit-tested with synthetic frames.
 *
 * Detection: the card is expected inside (or near) the guide frame, on a darker surface. Its four
 * borders are searched as the rows / columns with the strongest gradient in bands around the guide's
 * borders; the left and right halves of each horizontal border give the tilt.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type DocKind = 'INE' | 'PASSPORT';

/** Width / height of the document: INE / ID-1 card (85.6 × 53.98 mm) and passport data page (ID-3, 125 × 88 mm). */
export const DOC_RATIO: Record<DocKind, number> = {
  INE: 85.6 / 53.98,
  PASSPORT: 125 / 88,
};

export const DOC_LIMITS = {
  /** Mean gradient (0–255) along a border to count as found. */
  minEdge: 14,
  /** …and how much stronger than the typical gradient of its search band. */
  minEdgeContrast: 2.2,
  /** Aspect ratio tolerance against DOC_RATIO. */
  ratioTolerance: 0.18,
  /** Guide area that the document should fill (ideal 75–95 %; from 65 % the capture has enough pixels). */
  minFill: 0.65,
  maxFill: 1.06,
  /** Centre offset allowed, as a fraction of the guide size. */
  maxOffset: 0.1,
  /** Tilt allowed, in degrees (the capture is straightened). */
  maxRotation: 6,
  /** Laplacian variance of the document area (measured at DOC_ANALYSIS_WIDTH). Under 80 blurred, 80–150 slightly blurred, over 150 acceptable. */
  blurred: 80,
  sharp: 150,
  /** Mean brightness of the document area. */
  minBrightness: 75,
  maxBrightness: 235,
  /** Share of saturated pixels (≥ 250) in the document area = flash / reflection. */
  maxGlare: 0.015,
};

/** Width (px) of the frames analysed. */
export const DOC_ANALYSIS_WIDTH = 480;

export interface DocumentFrameStatus {
  detected: boolean;
  /** Document rectangle (analysis pixels), when detected. */
  rect: Rect | null;
  isCentered: boolean;
  cornersVisible: boolean;
  /** Share of the guide area covered by the document. */
  fillRatio: number;
  rotationDeg: number;
  /** Why the document is not framed, when that can be told: it is cut by the image, off to one side, or tilted. */
  issue: 'cut' | 'off-center' | 'tilted' | null;
}

export interface CaptureQualityState extends DocumentFrameStatus {
  sharpness: number;
  brightness: number;
  glare: number;
  isSharp: boolean;
  goodLighting: boolean;
  noGlare: boolean;
  /** Every live check passes: capture allowed. */
  overallReady: boolean;
}

export type DocHint =
  | 'place'
  | 'closer'
  | 'farther'
  | 'center'
  | 'straighten'
  | 'blurred'
  | 'soft'
  | 'dark'
  | 'bright'
  | 'glare'
  | 'ready';

/** The guide frame for a frame of w × h: 88 % of the width (at most 70 % of the height), centred, slightly above the middle. */
export function guideRect(kind: DocKind, w: number, h: number): Rect {
  const ratio = DOC_RATIO[kind];
  let gw = w * 0.88;
  let gh = gw / ratio;
  if (gh > h * 0.7) {
    gh = h * 0.7;
    gw = gh * ratio;
  }
  return { x: (w - gw) / 2, y: (h - gh) / 2 - h * 0.04, w: gw, h: gh };
}

interface Edge {
  /** Position of the border (row for top / bottom, column for left / right). */
  pos: number;
  /** Mean gradient along the border. */
  strength: number;
  /** Strength against the typical gradient of the search band. */
  contrast: number;
  /** Change of position per pixel along the border (tilt). */
  slope: number;
}

/** Finds the four borders of the document near the guide. */
export function detectDocument(grey: ArrayLike<number>, w: number, h: number, guide: Rect, kind: DocKind): DocumentFrameStatus {
  const none: DocumentFrameStatus = { detected: false, rect: null, isCentered: false, cornersVisible: false, fillRatio: 0, rotationDeg: 0, issue: null };
  if (w < 16 || h < 16) {
    return none;
  }
  // Spans along which the borders are measured (the guide shrunk, to stay clear of the corners).
  const colA = clamp(Math.round(guide.x + guide.w * 0.15), 1, w - 2);
  const colB = clamp(Math.round(guide.x + guide.w * 0.85), 1, w - 2);
  const rowA = clamp(Math.round(guide.y + guide.h * 0.2), 1, h - 2);
  const rowB = clamp(Math.round(guide.y + guide.h * 0.8), 1, h - 2);

  const top = rowEdge(grey, w, h, colA, colB, guide.y - guide.h * 0.2, guide.y + guide.h * 0.45);
  const bottom = rowEdge(grey, w, h, colA, colB, guide.y + guide.h * 0.55, guide.y + guide.h * 1.2);
  const left = colEdge(grey, w, h, rowA, rowB, guide.x - guide.w * 0.12, guide.x + guide.w * 0.4);
  const right = colEdge(grey, w, h, rowA, rowB, guide.x + guide.w * 0.6, guide.x + guide.w * 1.12);

  const found = (e: Edge | null): e is Edge => !!e && e.strength >= DOC_LIMITS.minEdge && e.contrast >= DOC_LIMITS.minEdgeContrast;
  const diagnose = (): DocumentFrameStatus => {
    if (found(top) && found(bottom)) {
      // The card reaches the left / right side of the image: too close, or moved to one side.
      const l = touchesSide(grey, w, top.pos, bottom.pos, 1);
      const r = touchesSide(grey, w, top.pos, bottom.pos, w - 2);
      if (l && r) {
        return { ...none, fillRatio: 1.2, issue: 'cut' };
      }
      if (l || r) {
        return { ...none, fillRatio: ((bottom.pos - top.pos) / guide.h) ** 2, issue: 'off-center' };
      }
    }
    // Strongly tilted: the top (or bottom) border is found, with a clear slope.
    const tilted = [top, bottom].find(e => found(e) && Math.abs((Math.atan(e.slope) * 180) / Math.PI) > DOC_LIMITS.maxRotation);
    if (tilted) {
      return { ...none, rotationDeg: Math.round(((Math.atan(tilted.slope) * 180) / Math.PI) * 10) / 10, issue: 'tilted' };
    }
    return none;
  };

  if (!found(top) || !found(bottom) || !found(left) || !found(right)) {
    return diagnose();
  }

  const rect: Rect = { x: left.pos, y: top.pos, w: right.pos - left.pos, h: bottom.pos - top.pos };
  if (rect.w <= 0 || rect.h <= 0) {
    return diagnose();
  }
  const ratio = rect.w / rect.h;
  if (Math.abs(ratio / DOC_RATIO[kind] - 1) > DOC_LIMITS.ratioTolerance) {
    return diagnose();
  }

  const fillRatio = (rect.w * rect.h) / (guide.w * guide.h);
  const dx = Math.abs(rect.x + rect.w / 2 - (guide.x + guide.w / 2)) / guide.w;
  const dy = Math.abs(rect.y + rect.h / 2 - (guide.y + guide.h / 2)) / guide.h;
  const margin = 2;
  const cornersVisible = rect.x > margin && rect.y > margin && rect.x + rect.w < w - margin && rect.y + rect.h < h - margin;

  // Tilt: mean slope of the top and bottom borders.
  const rotationDeg = (Math.atan((top.slope + bottom.slope) / 2) * 180) / Math.PI;

  return {
    detected: true,
    rect,
    isCentered: dx <= DOC_LIMITS.maxOffset && dy <= DOC_LIMITS.maxOffset,
    cornersVisible,
    fillRatio,
    rotationDeg: Math.round(rotationDeg * 10) / 10,
    issue: null,
  };
}

/** Sharpness, light and glare of the document area (or the guide, when not detected). */
export function regionStats(grey: ArrayLike<number>, w: number, h: number, area: Rect): { sharpness: number; brightness: number; glare: number } {
  // Inset 6 % so the border of the card (always sharp) does not count.
  const x0 = clamp(Math.round(area.x + area.w * 0.06), 1, w - 2);
  const x1 = clamp(Math.round(area.x + area.w * 0.94), 1, w - 2);
  const y0 = clamp(Math.round(area.y + area.h * 0.06), 1, h - 2);
  const y1 = clamp(Math.round(area.y + area.h * 0.94), 1, h - 2);
  let sum = 0;
  let bright = 0;
  let lapSum = 0;
  let lapSq = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * w + x;
      const v = grey[i];
      sum += v;
      if (v >= 250) {
        bright++;
      }
      const lap = grey[i - w] + grey[i + w] + grey[i - 1] + grey[i + 1] - 4 * v;
      lapSum += lap;
      lapSq += lap * lap;
      n++;
    }
  }
  if (!n) {
    return { sharpness: 0, brightness: 0, glare: 0 };
  }
  const mean = lapSum / n;
  return { sharpness: lapSq / n - mean * mean, brightness: sum / n, glare: bright / n };
}

/** Every live check of one frame. */
export function assessFrame(grey: ArrayLike<number>, w: number, h: number, guide: Rect, kind: DocKind): CaptureQualityState {
  const doc = detectDocument(grey, w, h, guide, kind);
  const stats = regionStats(grey, w, h, doc.rect ?? guide);
  const isSharp = stats.sharpness >= DOC_LIMITS.sharp;
  const goodLighting = stats.brightness >= DOC_LIMITS.minBrightness && stats.brightness <= DOC_LIMITS.maxBrightness;
  const noGlare = stats.glare <= DOC_LIMITS.maxGlare;
  const framed = doc.detected && doc.cornersVisible && doc.isCentered
    && doc.fillRatio >= DOC_LIMITS.minFill && doc.fillRatio <= DOC_LIMITS.maxFill
    && Math.abs(doc.rotationDeg) <= DOC_LIMITS.maxRotation;
  return { ...doc, ...stats, isSharp, goodLighting, noGlare, overallReady: framed && isSharp && goodLighting && noGlare };
}

/** The one message to show (most important problem first). */
export function hintFor(q: CaptureQualityState): DocHint {
  if (!q.detected) {
    switch (q.issue) {
      case 'cut':
        return 'farther';
      case 'off-center':
        return 'center';
      case 'tilted':
        return 'straighten';
      default:
        return 'place';
    }
  }
  if (!q.cornersVisible || q.fillRatio > DOC_LIMITS.maxFill) {
    return 'farther';
  }
  if (q.fillRatio < DOC_LIMITS.minFill) {
    return 'closer';
  }
  if (!q.isCentered) {
    return 'center';
  }
  if (Math.abs(q.rotationDeg) > DOC_LIMITS.maxRotation) {
    return 'straighten';
  }
  if (!q.goodLighting) {
    return q.brightness < DOC_LIMITS.minBrightness ? 'dark' : 'bright';
  }
  if (!q.noGlare) {
    return 'glare';
  }
  if (!q.isSharp) {
    return q.sharpness < DOC_LIMITS.blurred ? 'blurred' : 'soft';
  }
  return 'ready';
}

/** Two consecutive frames show the document at about the same place (the phone is steady). */
export function isSteady(a: Rect | null, b: Rect | null, guide: Rect): boolean {
  if (!a || !b) {
    return false;
  }
  const tol = guide.w * 0.025;
  return Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol
    && Math.abs(a.w - b.w) <= tol && Math.abs(a.h - b.h) <= tol;
}

const SEGMENTS = 8;

/** Horizontal border between rows y0 and y1, measured along columns colA..colB. */
function rowEdge(grey: ArrayLike<number>, w: number, h: number, colA: number, colB: number, y0: number, y1: number): Edge | null {
  return scanEdge(grey, w, h, 'row', colA, colB, y0, y1);
}

/** Vertical border between columns x0 and x1, measured along rows rowA..rowB. */
function colEdge(grey: ArrayLike<number>, w: number, h: number, rowA: number, rowB: number, x0: number, x1: number): Edge | null {
  return scanEdge(grey, w, h, 'col', rowA, rowB, x0, x1);
}

/**
 * Border search in SEGMENTS short pieces (so a tilted border is still sharp in each piece): each piece
 * finds its strongest line; the border is the median of the pieces that agree, and their fit gives the
 * slope. The contrast compares the border with the typical gradient of the whole band.
 */
function scanEdge(
  grey: ArrayLike<number>, w: number, h: number, dir: 'row' | 'col', spanA: number, spanB: number, from0: number, to0: number
): Edge | null {
  const limit = dir === 'row' ? h : w;
  const from = clamp(Math.round(from0), 1, limit - 2);
  const to = clamp(Math.round(to0), 1, limit - 2);
  if (to - from < 2 || spanB - spanA < SEGMENTS * 2) {
    return null;
  }
  const seg = (spanB - spanA) / SEGMENTS;
  const best: { pos: number; score: number; mid: number }[] = [];
  const all: number[] = [];
  for (let k = 0; k < SEGMENTS; k++) {
    const a = Math.round(spanA + k * seg);
    const b = Math.round(spanA + (k + 1) * seg) - 1;
    let top = -1;
    let topPos = from;
    for (let p = from; p <= to; p++) {
      let sum = 0;
      for (let q = a; q <= b; q++) {
        sum += dir === 'row'
          ? Math.abs(grey[(p + 1) * w + q] - grey[(p - 1) * w + q])
          : Math.abs(grey[q * w + p + 1] - grey[q * w + p - 1]);
      }
      const score = sum / (b - a + 1);
      all.push(score);
      if (score > top) {
        top = score;
        topPos = p;
      }
    }
    best.push({ pos: topPos, score: top, mid: (a + b) / 2 });
  }
  const med = median(best.map(b => b.pos));
  const tol = Math.max(3, (seg * 0.25) + 2);
  // Pieces on the border: near the median position, allowing more distance towards the ends (tilt).
  const centreIndex = (SEGMENTS - 1) / 2;
  const inliers = [...best]
    .sort((x, y) => x.mid - y.mid)
    .filter((b, i) => Math.abs(b.pos - med) <= tol * (1 + Math.abs(i - centreIndex)));
  if (inliers.length < SEGMENTS / 2) {
    return null;
  }
  // Least-squares line pos = c + slope × mid.
  const n = inliers.length;
  const mx = inliers.reduce((t, b) => t + b.mid, 0) / n;
  const my = inliers.reduce((t, b) => t + b.pos, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const b of inliers) {
    sxy += (b.mid - mx) * (b.pos - my);
    sxx += (b.mid - mx) ** 2;
  }
  const slope = sxx ? sxy / sxx : 0;
  const strength = inliers.reduce((t, b) => t + b.score, 0) / n;
  const centre = (spanA + spanB) / 2;
  return {
    pos: Math.round(my + slope * (centre - mx)),
    strength,
    contrast: strength / Math.max(1, median(all)),
    slope: dir === 'row' ? slope : -slope,
  };
}

/** The column at x, between rows y0 and y1, looks like the card (light, like its centre) rather than the surface. */
function touchesSide(grey: ArrayLike<number>, w: number, y0: number, y1: number, x: number): boolean {
  const mid = Math.round(w / 2);
  let side = 0;
  let card = 0;
  let n = 0;
  for (let y = y0 + 3; y < y1 - 3; y++) {
    side += grey[y * w + x];
    card += grey[y * w + mid];
    n++;
  }
  if (!n) {
    return false;
  }
  // The surface just above the card, as reference for "not card".
  let surf = 0;
  let m = 0;
  for (let y = Math.max(0, y0 - 12); y < y0 - 3; y++) {
    surf += grey[y * w + x];
    m++;
  }
  side /= n;
  card /= n;
  surf = m ? surf / m : 0;
  return Math.abs(side - card) < Math.abs(side - surf);
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
