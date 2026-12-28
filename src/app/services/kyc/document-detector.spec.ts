/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOC_LIMITS, DOC_RATIO, type Rect, assessFrame, detectDocument, guideRect, hintFor, isSteady } from './document-detector';

const W = 480;
const H = 853;

/** Synthetic camera frame: dark textured surface with a light card (fake text lines) placed at `card`. */
function frame(card: Rect | null, opts: { tilt?: number; blur?: boolean; light?: number; glare?: boolean } = {}): Uint8Array {
  const g = new Uint8Array(W * H);
  const light = opts.light ?? 1;
  const cos = Math.cos(((opts.tilt ?? 0) * Math.PI) / 180);
  const sin = Math.sin(((opts.tilt ?? 0) * Math.PI) / 180);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 40 + ((y * 7) % 11); // wood-like stripes
      if (card) {
        const cx = card.x + card.w / 2;
        const cy = card.y + card.h / 2;
        const u = (x - cx) * cos + (y - cy) * sin + card.w / 2;
        const t = -(x - cx) * sin + (y - cy) * cos + card.h / 2;
        if (u >= 0 && u < card.w && t >= 0 && t < card.h) {
          v = 215;
          const row = Math.floor(t / 9);
          const inText = u > card.w * 0.35 && u < card.w * 0.9 && row % 2 === 1 && row > 2 && row < 22;
          if (inText) {
            // Text strokes; out of focus they become a soft wave.
            v = opts.blur ? 185 + 12 * Math.sin(u / 4) : (Math.floor(u / 3) % 2 ? 40 : 200);
          }
          if (opts.glare && Math.hypot(u - card.w / 2, t - card.h / 2) < card.h * 0.3) {
            v = 255;
          }
        }
      }
      g[y * W + x] = Math.min(255, Math.round(v * light));
    }
  }
  return g;
}

function cardAt(guide: Rect, fill = 0.85, dx = 0): Rect {
  const k = Math.sqrt(fill);
  const w = guide.w * k;
  const h = guide.h * k;
  return { x: guide.x + (guide.w - w) / 2 + dx, y: guide.y + (guide.h - h) / 2, w, h };
}

describe('document-detector', () => {
  const guide = guideRect('INE', W, H);

  it('places a guide frame with the document ratio', () => {
    expect(guide.w / guide.h).toBeCloseTo(DOC_RATIO.INE, 5);
    expect(guide.w).toBeCloseTo(W * 0.88, 5);
    const p = guideRect('PASSPORT', W, H);
    expect(p.w / p.h).toBeCloseTo(DOC_RATIO.PASSPORT, 5);
  });

  it('finds a well framed card and allows the capture', () => {
    const q = assessFrame(frame(cardAt(guide)), W, H, guide, 'INE');
    expect(q.detected).toBeTrue();
    expect(q.cornersVisible).toBeTrue();
    expect(q.isCentered).toBeTrue();
    expect(q.fillRatio).toBeGreaterThan(0.75);
    expect(q.overallReady).withContext(JSON.stringify(q)).toBeTrue();
    expect(hintFor(q)).toBe('ready');
  });

  it('asks to place the document when there is none', () => {
    const q = assessFrame(frame(null), W, H, guide, 'INE');
    expect(q.detected).toBeFalse();
    expect(q.overallReady).toBeFalse();
    expect(hintFor(q)).toBe('place');
  });

  it('asks to come closer when the card is small', () => {
    const q = assessFrame(frame(cardAt(guide, 0.45)), W, H, guide, 'INE');
    expect(q.detected).toBeTrue();
    expect(hintFor(q)).toBe('closer');
  });

  it('asks to move back when the card is cut by the image', () => {
    const big: Rect = { x: -30, y: guide.y - 20, w: W + 60, h: (W + 60) / DOC_RATIO.INE };
    expect(hintFor(assessFrame(frame(big), W, H, guide, 'INE'))).toBe('farther');
  });

  it('asks to center an off-centre card', () => {
    expect(hintFor(assessFrame(frame(cardAt(guide, 0.85, W * 0.13)), W, H, guide, 'INE'))).toBe('center');
  });

  it('asks to straighten a tilted card', () => {
    const q = assessFrame(frame(cardAt(guide, 0.8), { tilt: 8 }), W, H, guide, 'INE');
    expect(hintFor(q)).toBe('straighten');
    expect(Math.abs(q.rotationDeg)).toBeGreaterThan(DOC_LIMITS.maxRotation);
  });

  it('measures a slight tilt', () => {
    const q = detectDocument(frame(cardAt(guide), { tilt: 2 }), W, H, guide, 'INE');
    expect(q.detected).toBeTrue();
    expect(Math.abs(q.rotationDeg)).toBeGreaterThan(1);
    expect(Math.abs(q.rotationDeg)).toBeLessThan(3);
  });

  it('rejects blur, darkness and glare', () => {
    expect(hintFor(assessFrame(frame(cardAt(guide), { blur: true }), W, H, guide, 'INE'))).toMatch(/blurred|soft/);
    expect(hintFor(assessFrame(frame(cardAt(guide), { light: 0.3 }), W, H, guide, 'INE'))).toBe('dark');
    expect(hintFor(assessFrame(frame(cardAt(guide), { glare: true }), W, H, guide, 'INE'))).toBe('glare');
  });

  it('tells a steady document from a moving one', () => {
    const a = cardAt(guide);
    expect(isSteady(a, { ...a, x: a.x + 2 }, guide)).toBeTrue();
    expect(isSteady(a, { ...a, x: a.x + 40 }, guide)).toBeFalse();
    expect(isSteady(null, a, guide)).toBeFalse();
  });
});
