/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Focus and steadiness for the document capture. Pure functions, no DOM: unit-tested.
 *
 * Why: the live checks run on a 480 px copy of the frame, where a slightly soft image still looks sharp,
 * and the automatic capture waited for 9 frames in a row with every border within ±2.5 % — a hand never
 * holds that still, so «Perfect! Hold the position» could stay on screen for many seconds. Here:
 * - the focus of the TEXT is measured at the camera's own resolution, on a fixed-size patch;
 * - the hold is measured in time and tolerates small hand movements and a single bad frame;
 * - while holding, the sharpest frame is kept (the capture uses the best one, not the last one).
 */
import { type DocKind, type Rect } from './document-detector';

/** Time the document must stay ready before the automatic capture. */
export const HOLD_MS = 800;
/** Movement allowed between frames (centre and width), as a share of the guide width. */
export const STEADY_TOLERANCE = 0.04;
/** Time lost (not reset) on one unsteady frame. */
export const UNSTEADY_PENALTY_MS = 250;
/** Non-ready frames in a row tolerated before the hold starts over (one flickering frame does not reset it). */
export const NOT_READY_GRACE = 2;
/** Width of the patch where the text focus is measured. */
export const FOCUS_PATCH_WIDTH = 480;
/** Framed and lit but not sharp for this long: ask the camera to focus again. */
export const REFOCUS_AFTER_MS = 1200;
/** Minimum time between two refocus requests. */
export const REFOCUS_COOLDOWN_MS = 2500;

/**
 * Area of the card where most of the small text is (fractions of the card): the right column of an INE
 * front (name, address, voter key, CURP) and the data block of a passport. Its border, the photo and the
 * hologram are left out, so the score follows the focus of the text, not of the card's edge.
 */
export function textBand(kind: DocKind): Rect {
  return kind === 'INE'
    ? { x: 0.3, y: 0.25, w: 0.62, h: 0.5 }
    : { x: 0.3, y: 0.15, w: 0.62, h: 0.6 };
}

/** The text band of a detected card, in the same pixels as `card`. */
export function textBandOf(card: Rect, kind: DocKind): Rect {
  const b = textBand(kind);
  return { x: card.x + card.w * b.x, y: card.y + card.h * b.y, w: card.w * b.w, h: card.h * b.h };
}

/**
 * Focus score of a grey patch: variance of the Laplacian divided by the patch's contrast (standard deviation),
 * so a dim but sharp card is not mistaken for a blurred one. Only comparable between patches of the same size.
 */
export function focusScore(grey: ArrayLike<number>, w: number, h: number): number {
  if (w < 3 || h < 3) {
    return 0;
  }
  let sum = 0;
  let sq = 0;
  let lapSum = 0;
  let lapSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = grey[i];
      sum += v;
      sq += v * v;
      const lap = grey[i - w] + grey[i + w] + grey[i - 1] + grey[i + 1] - 4 * v;
      lapSum += lap;
      lapSq += lap * lap;
      n++;
    }
  }
  if (!n) {
    return 0;
  }
  const mean = sum / n;
  const sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
  const lapMean = lapSum / n;
  const lapVar = lapSq / n - lapMean * lapMean;
  return lapVar / Math.max(8, sd);
}

/** Result of one frame for the automatic capture. */
export interface HoldState {
  /** 0–1 progress of the hold (drives the ring of the shutter). */
  progress: number;
  /** The hold is complete: capture now. */
  done: boolean;
  /** The phone moved too much on this frame. */
  moved: boolean;
}

/**
 * Time-based hold before the automatic capture: the document must stay ready for HOLD_MS. Small
 * movements are measured against a smoothed position (centre and width only: one border detected a
 * few pixels off no longer counts as movement); an unsteady frame costs UNSTEADY_PENALTY_MS instead
 * of starting over; one non-ready frame is tolerated.
 */
export class HoldTracker {
  private elapsed = 0;

  private lastAt: number | null = null;

  private smooth: { cx: number; cy: number; w: number } | null = null;

  private notReady = 0;

  constructor(private readonly holdMs = HOLD_MS) {}

  reset(): void {
    this.elapsed = 0;
    this.lastAt = null;
    this.smooth = null;
    this.notReady = 0;
  }

  update(ready: boolean, rect: Rect | null, guideW: number, now: number): HoldState {
    const dt = this.lastAt === null ? 0 : Math.min(250, Math.max(0, now - this.lastAt));
    this.lastAt = now;
    if (!ready || !rect) {
      this.notReady++;
      if (this.notReady > NOT_READY_GRACE - 1) {
        this.elapsed = 0;
        this.smooth = null;
      }
      return { progress: this.progress(), done: false, moved: false };
    }
    this.notReady = 0;
    const pos = { cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2, w: rect.w };
    const tol = guideW * STEADY_TOLERANCE;
    const moved = !!this.smooth && (Math.abs(pos.cx - this.smooth.cx) > tol
      || Math.abs(pos.cy - this.smooth.cy) > tol || Math.abs(pos.w - this.smooth.w) > tol);
    this.smooth = this.smooth
      ? { cx: this.smooth.cx * 0.6 + pos.cx * 0.4, cy: this.smooth.cy * 0.6 + pos.cy * 0.4, w: this.smooth.w * 0.6 + pos.w * 0.4 }
      : pos;
    this.elapsed = moved ? Math.max(0, this.elapsed - UNSTEADY_PENALTY_MS) : this.elapsed + dt;
    return { progress: this.progress(), done: this.elapsed >= this.holdMs, moved };
  }

  private progress(): number {
    return Math.min(1, this.elapsed / this.holdMs);
  }
}

/**
 * Where the video frame sits inside a still photo of the same camera: both are centred crops of the same
 * sensor area, so the video is the photo scaled down until it fits (on Android, a 9:16 stream inside a
 * 3:4 photo shares the long side). Returns the scale (video px → photo px) and the offset.
 */
export function videoInPhoto(videoW: number, videoH: number, photoW: number, photoH: number): { scale: number; dx: number; dy: number } {
  const scale = Math.min(photoW / videoW, photoH / videoH);
  return { scale, dx: (photoW - videoW * scale) / 2, dy: (photoH - videoH * scale) / 2 };
}

/** A rectangle of the video frame, in the pixels of the still photo. */
export function videoRectInPhoto(r: Rect, videoW: number, videoH: number, photoW: number, photoH: number): Rect {
  const { scale, dx, dy } = videoInPhoto(videoW, videoH, photoW, photoH);
  return { x: dx + r.x * scale, y: dy + r.y * scale, w: r.w * scale, h: r.h * scale };
}

/** Same orientation (both portrait or both landscape): otherwise the photo cannot be matched to the video. */
export function sameOrientation(aW: number, aH: number, bW: number, bH: number): boolean {
  return (aW >= aH) === (bW >= bH);
}
