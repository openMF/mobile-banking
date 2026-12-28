/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChallengeTracker,
  type FaceMetrics,
  LIVENESS,
  type Point,
  baselineOf,
  euclidean,
  eyeAspectRatio,
  faceMetrics,
  matchDecision,
  pickChallenges,
  similarityFromDistance,
} from './liveness-math';

const metrics = (change: Partial<FaceMetrics> = {}): FaceMetrics => ({ ear: 0.3, yaw: 0, mouth: 1, interocular: 100, ...change });

/** 68 landmarks with the eyes at (100,100) / (200,100), nose tip at noseX and mouth corners at ±mouthHalf. */
function landmarks(noseX = 150, mouthHalf = 40, eyeOpen = 6): Point[] {
  const pts: Point[] = Array.from({ length: 68 }, () => ({ x: 150, y: 150 }));
  const eye = (cx: number): Point[] => [
    { x: cx - 15, y: 100 }, { x: cx - 5, y: 100 - eyeOpen }, { x: cx + 5, y: 100 - eyeOpen },
    { x: cx + 15, y: 100 }, { x: cx + 5, y: 100 + eyeOpen }, { x: cx - 5, y: 100 + eyeOpen },
  ];
  pts.splice(36, 6, ...eye(100));
  pts.splice(42, 6, ...eye(200));
  pts[30] = { x: noseX, y: 140 };
  pts[48] = { x: 150 - mouthHalf, y: 180 };
  pts[54] = { x: 150 + mouthHalf, y: 180 };
  return pts;
}

describe('liveness-math', () => {
  it('computes the eye aspect ratio', () => {
    const eye = landmarks().slice(36, 42);
    expect(eyeAspectRatio(eye)).toBeCloseTo(24 / 60, 5);
    expect(eyeAspectRatio(landmarks(150, 40, 0).slice(36, 42))).toBe(0);
  });

  it('measures yaw, mouth width and interocular distance', () => {
    const frontal = faceMetrics(landmarks());
    expect(frontal.interocular).toBeCloseTo(100, 5);
    expect(frontal.yaw).toBeCloseTo(0, 5);
    expect(frontal.mouth).toBeCloseTo(0.8, 5);
    expect(faceMetrics(landmarks(180)).yaw).toBeCloseTo(0.3, 5);
    expect(faceMetrics(landmarks(120)).yaw).toBeCloseTo(-0.3, 5);
  });

  it('averages the neutral face', () => {
    const b = baselineOf([metrics({ ear: 0.2, mouth: 1 }), metrics({ ear: 0.4, mouth: 2 })]);
    expect(b.ear).toBeCloseTo(0.3, 6);
    expect(b.mouth).toBeCloseTo(1.5, 6);
    expect(baselineOf([])).toEqual({ ear: 0, mouth: 0, openness: null });
    // Open-eye openness: upper median, so a blink while aligning does not lower it.
    const o = baselineOf([0.6, 0.62, 0.05, 0.58, 0.61].map(v => metrics({ openness: v })));
    expect(o.openness).toBe(0.61);
  });

  describe('blink', () => {
    const open = (change: Partial<FaceMetrics> = {}) => metrics({ ear: 0.29, openness: 0.6, ...change });
    const base = { ear: 0.29, mouth: 1, openness: 0.6 };

    it('is seen in the eye pixels: open, closed, open again', () => {
      const t = new ChallengeTracker('blink', base);
      expect(t.update(open())).toBeFalse();
      expect(t.update(open({ openness: 0.3 }))).toBeFalse(); // half closed
      expect(t.update(open({ openness: 0.04, ear: 0.256 }))).toBeFalse(); // closed (EAR barely moves)
      expect(t.update(open({ openness: 0.55 }))).toBeTrue();
    });

    it('is seen even when it lasts a single analysed frame', () => {
      const t = new ChallengeTracker('blink', base);
      t.update(open());
      expect(t.update(open({ openness: 0.1 }))).toBeFalse();
      expect(t.update(open())).toBeTrue();
    });

    it('does not count the small landmark changes alone (noise) when the pixels say open', () => {
      const t = new ChallengeTracker('blink', base);
      for (let i = 0; i < 30; i++) {
        expect(t.update(open({ ear: 0.29 * (i % 2 ? 0.86 : 1.05), openness: 0.6 * (i % 3 ? 0.92 : 1.08) }))).toBeFalse();
      }
    });

    it('accepts a landmark drop confirmed by the pixels', () => {
      const t = new ChallengeTracker('blink', base);
      t.update(open());
      expect(t.update(open({ ear: 0.29 * 0.84, openness: 0.6 * 0.7 }))).toBeFalse();
      expect(t.update(open())).toBeTrue();
    });

    it('falls back to the landmarks (stricter) when the pixels cannot be measured', () => {
      const t = new ChallengeTracker('blink', { ear: 0.29, mouth: 1, openness: null });
      expect(t.update(metrics({ ear: 0.29 * 0.88, openness: null }))).toBeFalse();
      expect(t.update(metrics({ ear: 0.29, openness: null }))).toBeFalse();
      expect(t.update(metrics({ ear: 0.29 * 0.78, openness: null }))).toBeFalse();
      expect(t.update(metrics({ ear: 0.29, openness: null }))).toBeTrue();
    });

    it('does not count eyes kept closed as a blink', () => {
      const t = new ChallengeTracker('blink', base);
      t.update(open());
      for (let i = 0; i <= LIVENESS.blinkMaxClosedFrames + 1; i++) {
        expect(t.update(open({ openness: 0.03 }))).toBeFalse();
      }
      expect(t.update(open())).toBeFalse();
      // a real blink afterwards still counts
      expect(t.update(open({ openness: 0.03 }))).toBeFalse();
      expect(t.update(open())).toBeTrue();
    });

    it('uses the first measurable frame when the pixels were not measured while aligning', () => {
      const t = new ChallengeTracker('blink', { ear: 0.29, mouth: 1, openness: null });
      expect(t.update(open())).toBeFalse();
      expect(t.update(open({ openness: 0.05 }))).toBeFalse();
      expect(t.update(open())).toBeTrue();
    });
  });

  it('needs a head turn held for several frames, in the right direction', () => {
    const left = new ChallengeTracker('turn_left', { ear: 0.3, mouth: 1, openness: null });
    expect(left.update(metrics({ yaw: 0.3 }))).toBeFalse();
    expect(left.update(metrics({ yaw: 0 }))).toBeFalse();
    let done = false;
    for (let i = 0; i < LIVENESS.holdFrames; i++) {
      done = left.update(metrics({ yaw: 0.3 }));
    }
    expect(done).toBeTrue();

    const right = new ChallengeTracker('turn_right', { ear: 0.3, mouth: 1, openness: null });
    for (let i = 0; i < 5; i++) {
      expect(right.update(metrics({ yaw: 0.3 }))).toBeFalse();
    }
    right.update(metrics({ yaw: -0.3 }));
    expect(right.update(metrics({ yaw: -0.3 }))).toBeTrue();
  });

  it('detects a smile relative to the neutral mouth', () => {
    const t = new ChallengeTracker('smile', { ear: 0.3, mouth: 0.8, openness: null });
    expect(t.update(metrics({ mouth: 0.85 }))).toBeFalse();
    t.update(metrics({ mouth: 0.8 * LIVENESS.smileGain + 0.02 }));
    expect(t.update(metrics({ mouth: 0.8 * LIVENESS.smileGain + 0.02 }))).toBeTrue();
  });

  it('picks three different challenges, always including a blink', () => {
    for (let i = 0; i < 25; i++) {
      const c = pickChallenges();
      expect(c.length).toBe(3);
      expect(new Set(c).size).toBe(3);
      expect(c).toContain('blink');
    }
    let seed = 0.1;
    const fixed = () => (seed = (seed * 7.3) % 1);
    expect(pickChallenges(fixed).length).toBe(3);
  });

  it('maps descriptor distance to an indicative similarity', () => {
    expect(similarityFromDistance(0)).toBe(100);
    expect(similarityFromDistance(0.4)).toBe(92);
    expect(similarityFromDistance(0.45)).toBe(89);
    expect(similarityFromDistance(0.5)).toBe(84.5);
    expect(similarityFromDistance(0.55)).toBe(80);
    expect(similarityFromDistance(2)).toBe(0);
    expect(similarityFromDistance(-1)).toBe(100);
  });

  it('applies the guide thresholds (90 accept, 80 review)', () => {
    expect(matchDecision(95)).toBe('accept');
    expect(matchDecision(90)).toBe('accept');
    expect(matchDecision(89.9)).toBe('review');
    expect(matchDecision(80)).toBe('review');
    expect(matchDecision(79.9)).toBe('retry');
  });

  it('computes the euclidean distance', () => {
    expect(euclidean([0, 0], [3, 4])).toBe(5);
    expect(euclidean(new Float32Array([1, 1]), new Float32Array([1, 1]))).toBe(0);
  });
});
