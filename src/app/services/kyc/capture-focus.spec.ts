/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HOLD_MS, HoldTracker, focusScore, sameOrientation, textBandOf, videoInPhoto, videoRectInPhoto } from './capture-focus';

/** A w × h grey patch of vertical stripes (sharp) or a smooth ramp (blurred). */
function patch(w: number, h: number, sharp: boolean, contrast = 1): number[] {
  const out: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = sharp ? (x % 4 < 2 ? 40 : 200) : 40 + (160 * x) / w;
      out.push(128 + (v - 128) * contrast);
    }
  }
  return out;
}

describe('capture-focus', () => {
  it('focusScore: sharp text scores far above a blurred patch, and does not depend on contrast much', () => {
    const sharp = focusScore(patch(60, 30, true), 60, 30);
    const blurred = focusScore(patch(60, 30, false), 60, 30);
    expect(sharp).toBeGreaterThan(blurred * 50);
    const dim = focusScore(patch(60, 30, true, 0.4), 60, 30);
    expect(dim).toBeGreaterThan(sharp * 0.25);
    expect(focusScore([1, 2], 2, 1)).toBe(0);
  });

  describe('HoldTracker', () => {
    const rect = { x: 50, y: 80, w: 380, h: 240 };
    const guideW = 420;

    it('captures after HOLD_MS of steady, ready frames', () => {
      const t = new HoldTracker();
      let s = t.update(true, rect, guideW, 0);
      for (let ms = 110; ms < HOLD_MS; ms += 110) {
        s = t.update(true, rect, guideW, ms);
        expect(s.done).toBeFalse();
      }
      s = t.update(true, rect, guideW, HOLD_MS + 110);
      expect(s.done).toBeTrue();
    });

    it('tolerates the small jitter of a handheld phone', () => {
      const t = new HoldTracker();
      let s = t.update(true, rect, guideW, 0);
      for (let i = 1; i <= 9; i++) {
        const j = i % 2 ? 6 : -6; // ±6 px ≈ 1.4 % of the guide
        s = t.update(true, { ...rect, x: rect.x + j, w: rect.w - j }, guideW, i * 110);
      }
      expect(s.done).toBeTrue();
    });

    it('a real movement costs time but does not start over', () => {
      const t = new HoldTracker();
      for (let i = 0; i <= 5; i++) {
        t.update(true, rect, guideW, i * 110);
      }
      const before = t.update(true, rect, guideW, 660).progress;
      const moved = t.update(true, { ...rect, x: rect.x + 60 }, guideW, 770);
      expect(moved.moved).toBeTrue();
      expect(moved.progress).toBeLessThan(before);
      expect(moved.progress).toBeGreaterThan(0);
    });

    it('one non-ready frame is tolerated, two in a row start over', () => {
      const t = new HoldTracker();
      for (let i = 0; i <= 4; i++) {
        t.update(true, rect, guideW, i * 110);
      }
      expect(t.update(false, null, guideW, 550).progress).toBeGreaterThan(0);
      expect(t.update(false, null, guideW, 660).progress).toBe(0);
    });
  });

  it('textBandOf: the text column of the card', () => {
    const b = textBandOf({ x: 100, y: 200, w: 1000, h: 600 }, 'INE');
    expect(b.x).toBe(400);
    expect(b.w).toBeCloseTo(620);
  });

  it('maps the video frame into a still photo that shares its long side', () => {
    // 9:16 video inside a 3:4 photo (Android: same sensor area, different crops).
    const m = videoInPhoto(1080, 1920, 3000, 4000);
    expect(m.scale).toBeCloseTo(4000 / 1920);
    expect(m.dy).toBeCloseTo(0);
    expect(m.dx).toBeCloseTo((3000 - 1080 * m.scale) / 2);
    const r = videoRectInPhoto({ x: 0, y: 0, w: 1080, h: 1920 }, 1080, 1920, 3000, 4000);
    expect(r.h).toBeCloseTo(4000);
    expect(sameOrientation(1080, 1920, 3000, 4000)).toBeTrue();
    expect(sameOrientation(1080, 1920, 4000, 3000)).toBeFalse();
  });
});
