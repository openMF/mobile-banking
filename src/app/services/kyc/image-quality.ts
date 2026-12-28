/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Quick quality checks of a photographed ID document (Anexo 71: legible, in focus, well lit).
 * Works on a downscaled grey copy, so it takes a few milliseconds.
 */

export interface ImageStats {
  width: number;
  height: number;
  /** Mean luminance 0–255. */
  brightness: number;
  /** Variance of the Laplacian of the grey image: low = blurred. */
  sharpness: number;
  /** Fraction of nearly white pixels (glare / flash reflections). */
  glare: number;
}

export type QualityIssue = 'too-small' | 'too-dark' | 'too-bright' | 'blurred' | 'glare';

export const QUALITY = {
  /** Long side of the document photo (800 px across an ID-1 card ≈ 9.3 px/mm, ~240 dpi). */
  minLongSide: 800,
  minBrightness: 55,
  maxBrightness: 215,
  /** Under this the text is not legible (calibrated on 800 px wide grey copies). */
  minSharpness: 30,
  maxGlare: 0.12,
  analysisWidth: 800,
};

/** Luminance, sharpness and glare of grey pixel data (Uint8 luminance, row-major). */
export function statsOfGrey(grey: Uint8Array | number[], width: number, height: number, original = { width, height }): ImageStats {
  let sum = 0;
  let bright = 0;
  for (let i = 0; i < grey.length; i++) {
    sum += grey[i];
    if (grey[i] >= 250) {
      bright++;
    }
  }
  // 4-neighbour Laplacian.
  let lapSum = 0;
  let lapSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = grey[i - width] + grey[i + width] + grey[i - 1] + grey[i + 1] - 4 * grey[i];
      lapSum += lap;
      lapSq += lap * lap;
      n++;
    }
  }
  const lapMean = n ? lapSum / n : 0;
  return {
    width: original.width,
    height: original.height,
    brightness: grey.length ? sum / grey.length : 0,
    sharpness: n ? lapSq / n - lapMean * lapMean : 0,
    glare: grey.length ? bright / grey.length : 0,
  };
}

/** Problems that require taking the photo again (empty = good enough). */
export function qualityIssues(s: ImageStats): QualityIssue[] {
  const issues: QualityIssue[] = [];
  if (Math.max(s.width, s.height) < QUALITY.minLongSide) {
    issues.push('too-small');
  }
  if (s.brightness < QUALITY.minBrightness) {
    issues.push('too-dark');
  } else if (s.brightness > QUALITY.maxBrightness) {
    issues.push('too-bright');
  }
  if (s.sharpness < QUALITY.minSharpness) {
    issues.push('blurred');
  }
  if (s.glare > QUALITY.maxGlare) {
    issues.push('glare');
  }
  return issues;
}

/** Draws an image downscaled to QUALITY.analysisWidth and measures it. */
export function measureImage(img: HTMLImageElement | HTMLCanvasElement): ImageStats {
  const w0 = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const h0 = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const scale = Math.min(1, QUALITY.analysisWidth / Math.max(1, w0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { width: w0, height: h0, brightness: 128, sharpness: 100, glare: 0 };
  }
  ctx.drawImage(img, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const grey = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
    grey[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  }
  return statsOfGrey(grey, w, h, { width: w0, height: h0 });
}
