/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CODE_WHITELIST, MRZ_WHITELIST, PSM, enhanceForOcr, firstPassArea, rereadZones } from './ocr-preprocess';
import { readDocument } from './document-fields';

describe('ocr-preprocess', () => {
  it('turns a pastel security background almost white and keeps black text black, with full contrast', () => {
    // pixels: black text, pink guilloche, light blue guilloche, beige paper
    const px = new Uint8ClampedArray([
      20, 20, 25, 255, 236, 180, 200, 255, 170, 205, 240, 255, 230, 220, 190, 255,
    ]);
    enhanceForOcr(px);
    const grey = [px[0], px[4], px[8], px[12]];
    expect(grey[0]).toBe(0);
    expect(Math.min(grey[1], grey[2], grey[3])).toBeGreaterThan(200);
    expect(px[1]).toBe(px[0]);
    expect(px[3]).toBe(255);
  });

  it('does not amplify noise on a flat image', () => {
    const px = new Uint8ClampedArray([120, 120, 120, 255, 124, 124, 124, 255]);
    enhanceForOcr(px);
    expect(Math.abs(px[0] - px[4])).toBeLessThan(60);
  });

  it('first pass: the text column of an INE, the whole passport page', () => {
    const ine = firstPassArea('INE');
    expect(ine.x).toBeGreaterThan(0.2);
    expect(ine.x + ine.w).toBeLessThanOrEqual(1);
    expect(firstPassArea('PASSPORT')).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('rereads only the missing fields; code lines as one line with a whitelist', () => {
    const reading = readDocument('INE', [{ text: 'NOMBRE' }, { text: 'PEREZ GARCIA' }]);
    const zones = rereadZones('INE', reading, 1600, 1010);
    const keys = zones.map(z => z.key).sort();
    expect(keys).toEqual(['address', 'curp', 'voterKey']);
    const vk = zones.find(z => z.key === 'voterKey');
    expect(vk?.psm).toBe(PSM.LINE);
    expect(vk?.whitelist).toBe(CODE_WHITELIST);
    expect(zones.find(z => z.key === 'address')?.whitelist).toBeUndefined();
  });

  it('a code line found by its label is read from that line', () => {
    const reading = readDocument('INE', [{ text: 'NOMBRE' }]);
    const zones = rereadZones('INE', reading, 1600, 1010, { voterKey: { x0: 480, y0: 640, x1: 800, y1: 670 } });
    const vk = zones.find(z => z.key === 'voterKey');
    expect(vk?.rect.x).toBeLessThan(480);
    expect(vk?.rect.y).toBeLessThan(640);
    expect((vk?.rect.x ?? 0) + (vk?.rect.w ?? 0)).toBeLessThanOrEqual(1600);
  });

  it('passport without a readable MRZ: the MRZ is read again with its own characters', () => {
    const reading = readDocument('PASSPORT', [{ text: 'PASAPORTE' }]);
    const mrz = rereadZones('PASSPORT', reading, 1600, 1130).find(z => z.key === 'mrz');
    expect(mrz?.whitelist).toBe(MRZ_WHITELIST);
  });
});
