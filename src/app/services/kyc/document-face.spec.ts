/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { type Point } from '@services/biometrics/liveness-math';
import { evaluateDocumentFace } from './document-face';

function landmarks(eyeOpen = 6): Point[] {
  const pts: Point[] = Array.from({ length: 68 }, () => ({ x: 50, y: 50 }));
  const eye = (cx: number): Point[] => [
    { x: cx - 15, y: 100 }, { x: cx - 5, y: 100 - eyeOpen }, { x: cx + 5, y: 100 - eyeOpen },
    { x: cx + 15, y: 100 }, { x: cx + 5, y: 100 + eyeOpen }, { x: cx - 5, y: 100 + eyeOpen },
  ];
  pts.splice(36, 6, ...eye(100));
  pts.splice(42, 6, ...eye(200));
  return pts;
}

describe('document-face', () => {
  const face = (width: number, eyeOpen = 6) => ({ box: { x: 100, y: 200, width, height: width * 1.2 }, score: 0.9, points: landmarks(eyeOpen) });

  it('accepts a clear photo of the holder', () => {
    const r = evaluateDocumentFace(face(240), 1600, 1010, 140);
    expect(r.found).toBeTrue();
    expect(r.clear).toBeTrue();
    expect(r.box?.x).toBeCloseTo(100 / 1600, 5);
  });

  it('reports a missing, small, dark or eyes-hidden face', () => {
    expect(evaluateDocumentFace(null, 1600, 1010, 0).issues).toEqual(['no-face']);
    expect(evaluateDocumentFace(face(80), 1600, 1010, 140).issues).toEqual(['small']);
    expect(evaluateDocumentFace(face(240), 1600, 1010, 30).issues).toEqual(['dark']);
    expect(evaluateDocumentFace(face(240), 1600, 1010, 240).issues).toEqual(['bright']);
    expect(evaluateDocumentFace(face(240, 0.5), 1600, 1010, 140).issues).toEqual(['eyes']);
  });
});
