/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Pure maths of the active liveness check and the face match (no DOM, no face-api): easy to test.
 * Landmarks follow the 68-point model (iBUG 300-W): jaw 0-16, nose 27-35 (tip 30), eyes 36-41 / 42-47,
 * mouth 48-67 (corners 48 and 54).
 */

export interface Point {
  x: number;
  y: number;
}

export type Challenge = 'blink' | 'turn_left' | 'turn_right' | 'smile';

/** Measurements of one video frame with exactly one face. */
export interface FaceMetrics {
  /**
   * Eye aspect ratio from the landmarks, average of both eyes (open ≈ 0.25–0.35). With face-api's
   * 68-point model it drops only ~10–20 % when the eyes close, so it is a secondary blink cue.
   */
  ear: number;
  /** Eye openness from the eye pixels (eye-openness.ts; open ≈ 0.4–0.7, closed ≈ 0–0.15); null = not measured. */
  openness?: number | null;
  /**
   * Horizontal head turn, in units of the distance between the eyes, measured on the camera image
   * (not mirrored). Positive: the nose moved to the image's right = the person turned to THEIR left.
   */
  yaw: number;
  /** Mouth width divided by the distance between the eyes (grows when smiling). */
  mouth: number;
  /** Distance between the eye centres, in pixels of the analysed image. */
  interocular: number;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mean = (pts: Point[]): Point => ({
  x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
  y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
});

/** Eye aspect ratio (Soukupová & Čech, 2016) of the 6 points of one eye. */
export function eyeAspectRatio(eye: Point[]): number {
  const [p1, p2, p3, p4, p5, p6] = eye;
  const horizontal = dist(p1, p4);
  return horizontal === 0 ? 0 : (dist(p2, p6) + dist(p3, p5)) / (2 * horizontal);
}

/** Metrics from the 68 landmarks of a face. */
export function faceMetrics(points: Point[]): FaceMetrics {
  const leftEye = points.slice(36, 42);
  const rightEye = points.slice(42, 48);
  const l = mean(leftEye);
  const r = mean(rightEye);
  const interocular = dist(l, r);
  const mid = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 };
  const nose = points[30];
  return {
    ear: (eyeAspectRatio(leftEye) + eyeAspectRatio(rightEye)) / 2,
    yaw: interocular === 0 ? 0 : (nose.x - mid.x) / interocular,
    mouth: interocular === 0 ? 0 : dist(points[48], points[54]) / interocular,
    interocular,
  };
}

/** Thresholds of the challenges (relative to the user's own neutral face, measured while aligning). */
export const LIVENESS = {
  /** |yaw| below this while aligning = looking straight at the camera. */
  frontalYaw: 0.12,
  /** Head turn needed for turn_left / turn_right. */
  turnYaw: 0.22,
  /** Blink, pixel cue: eyes closed under this fraction of the open-eye openness… */
  blinkClosedOpenness: 0.45,
  /** …and open again above this fraction. */
  blinkReopenOpenness: 0.7,
  /** The pixel cue is used when the open-eye openness reaches this (enough contrast iris / skin). */
  minOpennessSignal: 0.1,
  /** Blink, landmark cue (secondary): EAR under this fraction of the open-eye EAR, confirmed by the pixels… */
  blinkClosedEar: 0.88,
  /** …the pixels must at least drop under this fraction to confirm it. */
  blinkConfirmOpenness: 0.75,
  /** Landmark cue alone (pixels not measurable): stricter, and reopening above blinkReopenEar. */
  blinkClosedEarOnly: 0.82,
  blinkReopenEar: 0.94,
  /** Frames allowed between closing and reopening (a blink, not a long eye closure). */
  blinkMaxClosedFrames: 20,
  /** Mouth must widen this much over neutral to count as a smile. */
  smileGain: 1.12,
  /** Frames the pose must be held (at ~8 analysed frames per second). */
  holdFrames: 2,
  /** Frames needed while aligning before the selfie is taken. */
  alignFrames: 6,
  /** Seconds per challenge. */
  challengeSeconds: 10,
};

/** Neutral face of the user, averaged over the aligned frames. */
export interface Baseline {
  ear: number;
  mouth: number;
  /** Open-eye openness (pixels); null when it could not be measured while aligning. */
  openness: number | null;
}

export function baselineOf(frames: FaceMetrics[]): Baseline {
  const n = Math.max(1, frames.length);
  const open = frames.map(f => f.openness).filter((v): v is number => typeof v === 'number');
  return {
    ear: frames.reduce((s, f) => s + f.ear, 0) / n,
    mouth: frames.reduce((s, f) => s + f.mouth, 0) / n,
    // Upper median: the open-eye level even if the person blinked while aligning.
    openness: open.length ? [...open].sort((a, b) => a - b)[Math.floor(open.length * 0.6)] : null,
  };
}

/**
 * Follows one challenge frame by frame. `update` returns true once the challenge is completed.
 * Blink: eyes closed and then open again within blinkMaxClosedFrames, judged mainly by the eye pixels
 * (openness) against the person's own open-eye level, which keeps adapting while the eyes are open;
 * the landmark EAR helps when the pixels confirm it, or alone (stricter) when the pixels cannot be measured.
 * Turns and smile: the pose held for holdFrames consecutive frames.
 */
export class ChallengeTracker {
  private held = 0;

  private closedFor = -1;

  private refEar: number;

  private refOpen: number | null;

  constructor(readonly challenge: Challenge, private readonly baseline: Baseline) {
    this.refEar = baseline.ear;
    this.refOpen = baseline.openness;
  }

  update(m: FaceMetrics): boolean {
    switch (this.challenge) {
      case 'blink':
        return this.blink(m);
      case 'turn_left':
        return this.hold(m.yaw > LIVENESS.turnYaw);
      case 'turn_right':
        return this.hold(m.yaw < -LIVENESS.turnYaw);
      case 'smile':
        return this.hold(m.mouth > this.baseline.mouth * LIVENESS.smileGain);
    }
  }

  private blink(m: FaceMetrics): boolean {
    const open = typeof m.openness === 'number' ? m.openness : null;
    if (this.refOpen === null && open !== null) {
      this.refOpen = open; // first measurable frame
    }
    const pixels = open !== null && this.refOpen !== null && this.refOpen >= LIVENESS.minOpennessSignal;
    const ref = this.refOpen ?? 0;

    let closed: boolean;
    let reopened: boolean;
    if (pixels) {
      const o = open as number;
      closed = o < ref * LIVENESS.blinkClosedOpenness
        || (m.ear < this.refEar * LIVENESS.blinkClosedEar && o < ref * LIVENESS.blinkConfirmOpenness);
      reopened = o > ref * LIVENESS.blinkReopenOpenness;
    } else {
      closed = m.ear < this.refEar * LIVENESS.blinkClosedEarOnly;
      reopened = m.ear > this.refEar * LIVENESS.blinkReopenEar;
    }

    if (this.closedFor >= 0) {
      this.closedFor++;
      if (reopened && !closed) {
        return true;
      }
      if (this.closedFor > LIVENESS.blinkMaxClosedFrames) {
        this.closedFor = -1; // eyes kept closed: not a blink, start again
      }
      return false;
    }
    if (closed) {
      this.closedFor = 0;
      return false;
    }
    // Eyes open: follow slow changes of the open-eye level (light, distance).
    if (reopened || !pixels) {
      this.refEar = this.refEar * 0.9 + m.ear * 0.1;
      if (open !== null && this.refOpen !== null) {
        this.refOpen = Math.max(this.refOpen * 0.9 + open * 0.1, open > this.refOpen ? open : 0);
      }
    }
    return false;
  }

  private hold(ok: boolean): boolean {
    this.held = ok ? this.held + 1 : 0;
    return this.held >= LIVENESS.holdFrames;
  }
}

/**
 * Three challenges in random order: always a blink, plus two of turn left / turn right / smile.
 * `random` is injectable for tests.
 */
export function pickChallenges(random: () => number = secureRandom): Challenge[] {
  const pool: Challenge[] = ['turn_left', 'turn_right', 'smile'];
  const picked = shuffle(pool, random).slice(0, 2);
  return shuffle<Challenge>(['blink', ...picked], random);
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function secureRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
}

/**
 * Indicative similarity (0–100) from the euclidean distance of two face descriptors (face-api
 * recognition model; the same person is usually below 0.5, the library's default cut is 0.6).
 * Piecewise-linear calibration: 0.40 → 92 %, 0.45 → 89 %, 0.55 → 80 %, 0.60 → 75 %, 0.80 → 40 %.
 * PROVISIONAL: to be calibrated with real INE/selfie pairs, or replaced by the backend / a
 * certified engine (Anexo 71 CUB asks for ≥ 90 % against official records).
 */
export function similarityFromDistance(distance: number): number {
  const anchors: [number, number][] = [[0, 100], [0.4, 92], [0.45, 89], [0.55, 80], [0.6, 75], [0.8, 40], [1.2, 0]];
  const d = Math.max(0, distance);
  for (let i = 1; i < anchors.length; i++) {
    const [d1, s1] = anchors[i];
    if (d <= d1) {
      const [d0, s0] = anchors[i - 1];
      return Math.round((s0 + ((d - d0) / (d1 - d0)) * (s1 - s0)) * 10) / 10;
    }
  }
  return 0;
}

export type MatchDecision = 'accept' | 'review' | 'retry';

/** CNBV guide: ≥ 90 % accept · 80–89.9 % manual review · < 80 % new capture. */
export function matchDecision(similarity: number): MatchDecision {
  if (similarity >= 90) {
    return 'accept';
  }
  return similarity >= 80 ? 'review' : 'retry';
}

export function euclidean(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}
