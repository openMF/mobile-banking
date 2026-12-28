/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { eyeOpenness, eyesOpenness } from './eye-openness';
import { LIVENESS, type Point } from './liveness-math';

const W = 224;
const H = 224;

/** Six landmarks of an eye centred at (cx, cy), `width` px from corner to corner. */
function eyeAt(cx: number, cy: number, width: number): Point[] {
  const h = width * 0.15;
  return [
    { x: cx - width / 2, y: cy }, { x: cx - width / 6, y: cy - h }, { x: cx + width / 6, y: cy - h },
    { x: cx + width / 2, y: cy }, { x: cx + width / 6, y: cy + h }, { x: cx - width / 6, y: cy + h },
  ];
}

/** Grey face crop: skin everywhere; an open eye has a dark iris, a closed eye only a thin lash line. */
function face(state: 'open' | 'closed', skin = 180, eyes: [number, number][] = [[75, 100], [149, 100]], width = 40): Uint8Array {
  const g = new Uint8Array(W * H).fill(skin);
  for (const [cx, cy] of eyes) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (state === 'open') {
          if (Math.hypot(x - cx, y - cy) < width * 0.22) {
            g[i] = 35; // iris + pupil
          } else if (Math.abs(x - cx) < width / 2 && Math.abs(y - cy) < width * 0.12) {
            g[i] = 230; // white of the eye
          }
        } else if (Math.abs(x - cx) < width * 0.45 && Math.abs(y - (cy + width * 0.08)) < 1) {
          g[i] = 50; // lash line
        }
      }
    }
  }
  return g;
}

function points(eyes: [number, number][] = [[75, 100], [149, 100]], width = 40): Point[] {
  const p: Point[] = Array.from({ length: 68 }, () => ({ x: 112, y: 150 }));
  p.splice(36, 6, ...eyeAt(eyes[0][0], eyes[0][1], width));
  p.splice(42, 6, ...eyeAt(eyes[1][0], eyes[1][1], width));
  return p;
}

describe('eye-openness', () => {
  it('is high with the eyes open and near zero with them closed', () => {
    const open = eyesOpenness(face('open'), W, H, points()) as number;
    const closed = eyesOpenness(face('closed'), W, H, points()) as number;
    expect(open).toBeGreaterThan(0.35);
    expect(closed).toBeLessThan(open * LIVENESS.blinkClosedOpenness);
  });

  it('adapts to the skin tone (relative to the skin under the eye)', () => {
    const open = eyesOpenness(face('open', 95), W, H, points()) as number;
    const closed = eyesOpenness(face('closed', 95), W, H, points()) as number;
    expect(open).toBeGreaterThan(0.3);
    expect(closed).toBeLessThan(open * LIVENESS.blinkClosedOpenness);
  });

  it('cannot measure tiny eyes, eyes at the border or a very dark image', () => {
    expect(eyeOpenness(face('open'), W, H, eyeAt(75, 100, 6))).toBeNull();
    expect(eyeOpenness(face('open'), W, H, eyeAt(5, 100, 40))).toBeNull();
    expect(eyeOpenness(new Uint8Array(W * H).fill(10), W, H, eyeAt(75, 100, 40))).toBeNull();
    expect(eyesOpenness(face('open'), W, H, [])).toBeNull();
  });
});
