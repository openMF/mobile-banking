/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Eye openness from the pixels of the eye (pure functions, unit-tested).
 *
 * Why: the 68-landmark model of face-api barely moves the eyelid points when the eyes close (its eye
 * aspect ratio drops only ~10–20 %), so a blink cannot be told from noise with landmarks alone. The
 * pixels can: with the eye open, the iris, pupil and lashes fill a large part of the eye box with
 * pixels much darker than the skin; with the eye closed, the box is skin with one thin lash line.
 *
 * Openness = share of pixels of the eye box darker than OPENNESS.darkFactor × the median of the skin
 * just under the eye (so it adapts to skin tone and light). Typical: open ≈ 0.4–0.7, closed ≈ 0–0.15.
 */
import { type Point } from './liveness-math';

export const OPENNESS = {
  /** A pixel is "dark" under this fraction of the skin reference. */
  darkFactor: 0.62,
  /** Eye box half-width / half-height, as fractions of the eye width (corner to corner). */
  boxHalfWidth: 0.42,
  boxHalfHeight: 0.2,
  /** Skin reference: band under the eye, as fractions of the eye width below its centre. */
  skinFrom: 0.45,
  skinTo: 0.75,
  /** Eyes narrower than this (pixels) are too small to measure. */
  minEyeWidth: 8,
  /** Skin darker than this cannot give a reference (very dark image). */
  minSkin: 25,
};

/** Openness (0–1) of one eye from its 6 landmarks, on grey pixels w × h; null when it cannot be measured. */
export function eyeOpenness(grey: ArrayLike<number>, w: number, h: number, eye: Point[]): number | null {
  if (eye.length < 6) {
    return null;
  }
  const width = Math.hypot(eye[3].x - eye[0].x, eye[3].y - eye[0].y);
  if (width < OPENNESS.minEyeWidth) {
    return null;
  }
  const cx = eye.reduce((s, p) => s + p.x, 0) / eye.length;
  const cy = eye.reduce((s, p) => s + p.y, 0) / eye.length;
  const x0 = Math.round(cx - width * OPENNESS.boxHalfWidth);
  const x1 = Math.round(cx + width * OPENNESS.boxHalfWidth);
  const y0 = Math.round(cy - width * OPENNESS.boxHalfHeight);
  const y1 = Math.round(cy + width * OPENNESS.boxHalfHeight);
  const s0 = Math.round(cy + width * OPENNESS.skinFrom);
  const s1 = Math.round(cy + width * OPENNESS.skinTo);
  if (x0 < 0 || y0 < 0 || x1 >= w || s1 >= h || y1 <= y0 || x1 <= x0) {
    return null;
  }

  const skin: number[] = [];
  for (let y = s0; y <= s1; y++) {
    for (let x = x0; x <= x1; x++) {
      skin.push(grey[y * w + x]);
    }
  }
  skin.sort((a, b) => a - b);
  const reference = skin[Math.floor(skin.length / 2)];
  if (reference < OPENNESS.minSkin) {
    return null;
  }

  const limit = reference * OPENNESS.darkFactor;
  let dark = 0;
  let n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (grey[y * w + x] < limit) {
        dark++;
      }
      n++;
    }
  }
  return n ? dark / n : null;
}

/** Mean openness of both eyes (68 landmarks); null when either eye cannot be measured. */
export function eyesOpenness(grey: ArrayLike<number>, w: number, h: number, points: Point[]): number | null {
  if (points.length < 48) {
    return null;
  }
  const left = eyeOpenness(grey, w, h, points.slice(36, 42));
  const right = eyeOpenness(grey, w, h, points.slice(42, 48));
  return left === null || right === null ? null : (left + right) / 2;
}
