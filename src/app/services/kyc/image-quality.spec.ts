/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { type ImageStats, QUALITY, qualityIssues, statsOfGrey } from './image-quality';

const good: ImageStats = { width: 1600, height: 1000, brightness: 130, sharpness: 200, glare: 0.01 };

describe('image-quality', () => {
  it('measures a flat image as unsharp', () => {
    const grey = new Uint8Array(20 * 20).fill(128);
    const s = statsOfGrey(grey, 20, 20);
    expect(s.brightness).toBe(128);
    expect(s.sharpness).toBe(0);
    expect(s.glare).toBe(0);
    expect(s.width).toBe(20);
  });

  it('measures a checkerboard as sharp and counts saturated pixels as glare', () => {
    const w = 20;
    const grey = new Uint8Array(w * w);
    for (let i = 0; i < grey.length; i++) {
      grey[i] = ((i % w) + Math.floor(i / w)) % 2 ? 255 : 0;
    }
    const s = statsOfGrey(grey, w, w, { width: 2000, height: 1200 });
    expect(s.sharpness).toBeGreaterThan(QUALITY.minSharpness);
    expect(s.glare).toBeCloseTo(0.5, 5);
    expect(s.width).toBe(2000);
    expect(s.height).toBe(1200);
  });

  it('accepts a good photo', () => {
    expect(qualityIssues(good)).toEqual([]);
  });

  it('reports each problem', () => {
    expect(qualityIssues({ ...good, width: 700, height: 500 })).toEqual(['too-small']);
    expect(qualityIssues({ ...good, brightness: 30 })).toEqual(['too-dark']);
    expect(qualityIssues({ ...good, brightness: 240 })).toEqual(['too-bright']);
    expect(qualityIssues({ ...good, sharpness: 5 })).toEqual(['blurred']);
    expect(qualityIssues({ ...good, glare: 0.3 })).toEqual(['glare']);
  });
});
