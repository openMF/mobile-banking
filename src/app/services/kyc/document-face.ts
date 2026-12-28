/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Quality of the holder's photo printed on the ID (identification guide), needed later for the face match:
 * minimum size, not too dark / washed out, eyes visible. Pure function over a face detection.
 */
import { type Point, eyeAspectRatio } from '@services/biometrics/liveness-math';

export type DocumentFaceIssue = 'no-face' | 'small' | 'dark' | 'bright' | 'eyes';

export interface DocumentFaceCheck {
  found: boolean;
  /** No issue: usable for the face match. */
  clear: boolean;
  issues: DocumentFaceIssue[];
  /** Face box as fractions of the image (for the highlight on the confirmation screen). */
  box: { x: number; y: number; w: number; h: number } | null;
  score: number;
}

export const DOC_FACE = {
  /** Face width / document width (the INE photo is ~25 % of the card; the face inside ~15 %). */
  minWidth: 0.09,
  minBrightness: 55,
  maxBrightness: 225,
  /** Mean eye aspect ratio under this = eyes not visible (closed, covered or unreadable). */
  minEar: 0.12,
};

export interface FaceInput {
  box: { x: number; y: number; width: number; height: number };
  score: number;
  points: Point[];
}

export function evaluateDocumentFace(face: FaceInput | null, imageWidth: number, imageHeight: number, brightness: number): DocumentFaceCheck {
  if (!face || !imageWidth || !imageHeight) {
    return { found: false, clear: false, issues: ['no-face'], box: null, score: 0 };
  }
  const issues: DocumentFaceIssue[] = [];
  if (face.box.width / imageWidth < DOC_FACE.minWidth) {
    issues.push('small');
  }
  if (brightness < DOC_FACE.minBrightness) {
    issues.push('dark');
  } else if (brightness > DOC_FACE.maxBrightness) {
    issues.push('bright');
  }
  if (face.points.length >= 48) {
    const ear = (eyeAspectRatio(face.points.slice(36, 42)) + eyeAspectRatio(face.points.slice(42, 48))) / 2;
    if (ear < DOC_FACE.minEar) {
      issues.push('eyes');
    }
  }
  return {
    found: true,
    clear: issues.length === 0,
    issues,
    box: { x: face.box.x / imageWidth, y: face.box.y / imageHeight, w: face.box.width / imageWidth, h: face.box.height / imageHeight },
    score: Math.round(face.score * 100) / 100,
  };
}
