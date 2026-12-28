/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, ViewChild, inject
} from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { eyesOpenness } from '@services/biometrics/eye-openness';
import { FaceBiometricsService } from '@services/biometrics/face-biometrics.service';
import {
  type Baseline, type Challenge, ChallengeTracker, type FaceMetrics, LIVENESS, type Point, baselineOf, faceMetrics, pickChallenges
} from '@services/biometrics/liveness-math';
import { type LivenessResult } from '@services/kyc/kyc-session.service';
import { CameraError, detachVideo, openCamera, startVideo, stopStream } from '@services/kyc/camera-stream';
import { downscale } from '@services/kyc/media-utils';

type Phase = 'loading' | 'permission' | 'align' | 'challenge' | 'done' | 'failed';
type Hint = 'none' | 'no-face' | 'one-person' | 'center' | 'closer' | 'farther' | 'look-straight';
type FailReason = 'timeout' | 'lost' | 'many' | 'camera' | 'model';

/** Width of the frames analysed (the video itself keeps its full resolution). */
const ANALYSIS_WIDTH = 320;
/** Minimum time between analysed frames while aligning (~8 per second). */
const FRAME_MS = 120;
/** During the challenges frames are analysed as fast as the phone allows (a blink lasts 100–300 ms). */
const CHALLENGE_FRAME_MS = 30;
/** During the challenges, a full face detection every N frames; the others follow the face crop (landmarks only). */
const FULL_DETECT_EVERY = 3;
/** Width of the face crop taken from the full-resolution video (landmarks + eye pixels). */
const CROP_WIDTH = 224;
/** Face missing for longer than this during a challenge fails the check. */
const LOST_MS = 2000;
/** The whole check is limited to this. */
const MAX_TOTAL_MS = 60_000;
/** Anexo 71 quality: distance between the eyes in the selfie, in camera pixels. */
const MIN_EYE_PX = 90;

/**
 * Full-screen active liveness check (challenge–response), all on the device:
 * 1. align the face inside the oval (one face, centred, close enough, frontal) → best frame = selfie;
 * 2. three random challenges (always a blink + two of turn left / turn right / smile);
 * the whole session is recorded (MediaRecorder) as evidence. Dismisses with a LivenessResult, or null
 * when the user closes it.
 */
@Component({
  selector: 'app-liveness-modal',
  templateUrl: './liveness-modal.component.html',
  styleUrls: ['./liveness-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class LivenessModalComponent implements AfterViewInit, OnDestroy {
  @ViewChild('video', { static: true }) videoRef!: ElementRef<HTMLVideoElement>;

  phase: Phase = 'loading';

  hint: Hint = 'none';

  failReason: FailReason | null = null;

  challenges: Challenge[] = [];

  index = 0;

  /** 0–1 progress of the alignment. */
  alignProgress = 0;

  secondsLeft = LIVENESS.challengeSeconds;

  /** The current challenge was just completed (short check-mark animation). */
  flash = false;

  /** No blink seen after a few seconds: an extra, clearer instruction is shown. */
  blinkHelp = false;

  readonly challengeText: Record<Challenge, string> = {
    blink: 'Blink slowly',
    turn_left: 'Turn your head to your left',
    turn_right: 'Turn your head to your right',
    smile: 'Smile',
  };

  readonly challengeIcon: Record<Challenge, string> = {
    blink: 'eye-outline',
    turn_left: 'arrow-back',
    turn_right: 'arrow-forward',
    smile: 'happy-outline',
  };

  readonly hintText: Record<Hint, string> = {
    'none': 'Place your face inside the oval',
    'no-face': 'We cannot see your face',
    'one-person': 'Only you should appear',
    'center': 'Center your face in the oval',
    'closer': 'Come a little closer',
    'farther': 'Move a little away',
    'look-straight': 'Look straight at the camera',
  };

  readonly failText: Record<FailReason, string> = {
    timeout: 'Time ran out for an instruction.',
    lost: 'Your face left the oval.',
    many: 'More than one person appeared.',
    camera: 'We could not open the front camera.',
    model: 'The check could not start on this device.',
  };

  private readonly modalCtrl = inject(ModalController);

  private readonly biometrics = inject(FaceBiometricsService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly zone = inject(NgZone);

  private stream: MediaStream | null = null;

  private recorder: MediaRecorder | null = null;

  private chunks: Blob[] = [];

  private running = false;

  /** The screen was closed: a camera that answers late is released at once. */
  private closed = false;

  /** Each begin() gets a number; an older attempt that finishes late gives its camera back. */
  private beginId = 0;

  private canvas = document.createElement('canvas');

  private aligned: FaceMetrics[] = [];

  private baseline: Baseline = { ear: 0.3, mouth: 1, openness: null };

  /** Face region in video pixels (from the last detection / landmarks), followed frame to frame. */
  private faceRegion: { x: number; y: number; w: number; h: number } | null = null;

  private readonly crop = document.createElement('canvas');

  private tracker: ChallengeTracker | null = null;

  private completed: Challenge[] = [];

  private selfie: string | null = null;

  private eyePx = 0;

  private frames = 0;

  private startedAt = 0;

  private challengeStart = 0;

  private lostSince = 0;

  private timer: ReturnType<typeof setTimeout> | null = null;

  /** Video of a failed attempt (kept if the user leaves with the failed result). */
  private failedVideo: Blob | null = null;

  get current(): Challenge | null {
    return this.phase === 'challenge' ? this.challenges[this.index] ?? null : null;
  }

  ngAfterViewInit(): void {
    this.begin();
  }

  ngOnDestroy(): void {
    this.closed = true;
    this.beginId++;
    this.stopAll();
  }

  async begin(): Promise<void> {
    this.stopAll();
    Object.assign(this, {
      phase: 'loading', hint: 'none', failReason: null, index: 0, alignProgress: 0, aligned: [], completed: [],
      selfie: null, eyePx: 0, frames: 0, tracker: null, chunks: [], lostSince: 0, faceRegion: null,
    });
    this.challenges = pickChallenges();
    this.update();

    const id = ++this.beginId;
    const gone = () => this.closed || id !== this.beginId;
    // Camera (time-limited, lighter retry) and face models in parallel; whichever fails, the camera is given back.
    const [cam, models] = await Promise.allSettled([
      openCamera({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        fallback: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        cancelled: gone,
      }),
      this.biometrics.load(['detector', 'landmarks']),
    ]);
    if (gone()) {
      if (cam.status === 'fulfilled') {
        stopStream(cam.value);
      }
      return;
    }
    if (cam.status === 'rejected' || models.status === 'rejected') {
      if (cam.status === 'fulfilled') {
        stopStream(cam.value);
      }
      const reason = cam.status === 'rejected' && cam.reason instanceof CameraError ? cam.reason.reason : null;
      this.phase = reason === 'permission' ? 'permission' : 'failed';
      this.failReason = this.phase === 'failed' ? (cam.status === 'rejected' ? 'camera' : 'model') : null;
      this.update();
      return;
    }
    this.stream = cam.value;

    try {
      await startVideo(this.videoRef.nativeElement, this.stream);
    } catch {
      if (!gone()) {
        this.stopCamera();
        this.phase = 'failed';
        this.failReason = 'camera';
        this.update();
      }
      return;
    }
    if (gone()) {
      return;
    }
    this.startRecording();
    this.startedAt = Date.now();
    this.phase = 'align';
    this.running = true;
    this.update();
    this.zone.runOutsideAngular(() => this.loop());
  }

  /** Always closes, whatever the camera is doing. */
  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.beginId++;
    this.stopAll();
    this.modalCtrl.dismiss(null, 'cancel').catch(() => undefined);
  }

  /** Leaves with the failed result (counts as an attempt). */
  leaveFailed(): void {
    this.modalCtrl.dismiss(this.result(false), 'failed');
  }

  private loop(): void {
    if (!this.running) {
      return;
    }
    const t0 = performance.now();
    this.analyse()
      .catch(() => undefined)
      .finally(() => {
        if (this.running) {
          const gap = this.phase === 'challenge' ? CHALLENGE_FRAME_MS : FRAME_MS;
          const wait = Math.max(0, gap - (performance.now() - t0));
          this.timer = setTimeout(() => this.loop(), wait);
        }
      });
  }

  private async analyse(): Promise<void> {
    const video = this.videoRef.nativeElement;
    if (!video.videoWidth) {
      return;
    }
    if (Date.now() - this.startedAt > MAX_TOTAL_MS) {
      return this.fail('timeout');
    }
    const scale = ANALYSIS_WIDTH / video.videoWidth;
    // During the challenges most frames only follow the face crop (landmarks, no detector): faster.
    const followOnly = this.phase === 'challenge' && !!this.faceRegion && this.frames % FULL_DETECT_EVERY !== 0;
    let points: Point[];
    let box: { x: number; y: number; width: number; height: number } | null = null;
    if (followOnly) {
      const region = this.faceRegion as NonNullable<typeof this.faceRegion>;
      this.drawCrop(video, region);
      const local = await this.biometrics.landmarksOfCrop(this.crop);
      if (!this.running) {
        return;
      }
      const k = region.w / this.crop.width;
      points = local.map(p => ({ x: region.x + p.x * k, y: region.y + p.y * k }));
      this.frames++;
    } else {
      this.canvas.width = ANALYSIS_WIDTH;
      this.canvas.height = Math.round(video.videoHeight * scale);
      this.canvas.getContext('2d', { willReadFrequently: true })?.drawImage(video, 0, 0, this.canvas.width, this.canvas.height);
      const faces = await this.biometrics.analyze(this.canvas, 224);
      if (!this.running) {
        return;
      }
      this.frames++;
      if (faces.length !== 1) {
        this.faceRegion = null;
        return this.noSingleFace(faces.length);
      }
      const [face] = faces;
      ({ box } = face);
      points = face.points.map(p => ({ x: p.x / scale, y: p.y / scale })); // video pixels
    }
    this.lostSince = 0;

    // Follow the face; the eye pixels are read on a sharp crop of the full-resolution video.
    const region = this.regionOf(points, video);
    if (!region) {
      this.faceRegion = null;
      return;
    }
    if (this.faceRegion && followOnly && region.w > this.faceRegion.w * 1.6) {
      this.faceRegion = null; // landmarks lost the face: detect again on the next frame
      return;
    }
    this.faceRegion = region;
    this.drawCrop(video, region);
    const k = this.crop.width / region.w;
    const cropPoints = points.map(p => ({ x: (p.x - region.x) * k, y: (p.y - region.y) * k }));
    const data = this.crop.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, this.crop.width, this.crop.height).data;
    let openness: number | null = null;
    if (data) {
      const grey = new Uint8Array(this.crop.width * this.crop.height);
      for (let i = 0, j = 0; j < grey.length; i += 4, j++) {
        grey[j] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
      }
      openness = eyesOpenness(grey, this.crop.width, this.crop.height, cropPoints);
    }
    const m: FaceMetrics = { ...faceMetrics(points), openness };
    const W = this.canvas.width;
    const H = this.canvas.height;

    if (this.phase === 'align' && box) {
      const cx = (box.x + box.width / 2) / W;
      const cy = (box.y + box.height / 2) / H;
      // Relative to the short side, so it works for portrait and landscape camera frames alike.
      const size = box.width / Math.min(W, H);
      const eyePx = m.interocular; // landmarks are in video pixels
      const minEye = video.videoWidth >= 960 ? MIN_EYE_PX : MIN_EYE_PX * (video.videoWidth / 960);
      let hint: Hint = 'none';
      if (Math.abs(cx - 0.5) > 0.16 || Math.abs(cy - 0.47) > 0.2) {
        hint = 'center';
      } else if (size < 0.28 || eyePx < minEye) {
        hint = 'closer';
      } else if (size > 0.85) {
        hint = 'farther';
      } else if (Math.abs(m.yaw) > LIVENESS.frontalYaw) {
        hint = 'look-straight';
      }
      if (hint !== 'none') {
        this.aligned = [];
        this.setUi({ hint, alignProgress: 0 });
        return;
      }
      this.aligned.push(m);
      this.setUi({ hint: 'none', alignProgress: this.aligned.length / LIVENESS.alignFrames });
      if (this.aligned.length >= LIVENESS.alignFrames) {
        // Best frontal frame at full camera resolution: the selfie.
        this.selfie = downscale(video, 1280).toDataURL('image/jpeg', 0.92);
        this.eyePx = Math.round(eyePx);
        this.baseline = baselineOf(this.aligned);
        this.nextChallenge(0);
      }
      return;
    }

    if (this.phase === 'challenge' && this.tracker) {
      const elapsed = (Date.now() - this.challengeStart) / 1000;
      const left = Math.max(0, Math.ceil(LIVENESS.challengeSeconds - elapsed));
      if (left !== this.secondsLeft) {
        this.setUi({ secondsLeft: left, blinkHelp: this.tracker.challenge === 'blink' && elapsed > 4 });
      }
      if (this.tracker.update(m)) {
        this.completed.push(this.tracker.challenge);
        this.tracker = null;
        this.setUi({ flash: true });
        setTimeout(() => this.setUi({ flash: false }), 500);
        if (this.index + 1 < this.challenges.length) {
          this.nextChallenge(this.index + 1);
        } else {
          await this.finish();
        }
      } else if (elapsed > LIVENESS.challengeSeconds) {
        this.fail('timeout');
      }
    }
  }

  /** Square region around the landmarks (brows to chin, with margin), in video pixels, kept inside the frame. */
  private regionOf(points: Point[], video: HTMLVideoElement): { x: number; y: number; w: number; h: number } | null {
    const xs = points.map(p => p.x);
    const ys = points.map(p => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const size = Math.max(maxX - minX, maxY - minY) * 1.45;
    if (!Number.isFinite(size) || size < 24) {
      return null;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2 - (maxY - minY) * 0.08; // a little up: the landmarks start at the brows
    const w = Math.min(size, video.videoWidth, video.videoHeight);
    const x = Math.max(0, Math.min(video.videoWidth - w, cx - w / 2));
    const y = Math.max(0, Math.min(video.videoHeight - w, cy - w / 2));
    return { x, y, w, h: w };
  }

  private drawCrop(video: HTMLVideoElement, region: { x: number; y: number; w: number; h: number }): void {
    if (this.crop.width !== CROP_WIDTH) {
      this.crop.width = CROP_WIDTH;
      this.crop.height = CROP_WIDTH;
    }
    this.crop.getContext('2d', { willReadFrequently: true })?.drawImage(video, region.x, region.y, region.w, region.h, 0, 0, CROP_WIDTH, CROP_WIDTH);
  }

  private noSingleFace(count: number): void {
    if (this.phase === 'challenge') {
      if (count > 1) {
        return this.fail('many');
      }
      this.lostSince = this.lostSince || Date.now();
      if (Date.now() - this.lostSince > LOST_MS) {
        return this.fail('lost');
      }
      return;
    }
    this.aligned = [];
    this.setUi({ hint: count > 1 ? 'one-person' : 'no-face', alignProgress: 0 });
  }

  private nextChallenge(i: number): void {
    this.tracker = new ChallengeTracker(this.challenges[i], this.baseline);
    this.challengeStart = Date.now();
    this.setUi({ phase: 'challenge', index: i, secondsLeft: LIVENESS.challengeSeconds, hint: 'none', blinkHelp: false });
  }

  private async finish(): Promise<void> {
    this.running = false;
    const video = await this.stopRecording();
    this.stopCamera();
    const result = this.result(true, video);
    this.setUi({ phase: 'done' });
    setTimeout(() => this.zone.run(() => this.modalCtrl.dismiss(result, 'done')), 900);
  }

  private fail(reason: FailReason): void {
    if (!this.running) {
      return;
    }
    this.running = false;
    this.stopRecording().then(v => (this.failedVideo = v));
    this.stopCamera();
    this.setUi({ phase: 'failed', failReason: reason });
  }

  private result(passed: boolean, video: Blob | null = this.failedVideo): LivenessResult {
    const v = this.videoRef?.nativeElement;
    return {
      passed,
      challenges: this.challenges,
      completed: [...this.completed],
      failedChallenge: passed ? undefined : this.challenges[this.completed.length],
      durationMs: this.startedAt ? Date.now() - this.startedAt : 0,
      selfie: this.selfie,
      video,
      eyeDistancePx: this.eyePx,
      frameWidth: v?.videoWidth || 0,
      frameHeight: v?.videoHeight || 0,
      framesAnalysed: this.frames,
      startedAt: new Date(this.startedAt || Date.now()).toISOString(),
    };
  }

  private startRecording(): void {
    if (!this.stream || typeof MediaRecorder === 'undefined') {
      return;
    }
    const type = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported?.(t));
    try {
      this.recorder = new MediaRecorder(this.stream, { mimeType: type, videoBitsPerSecond: 700_000 });
      this.chunks = [];
      this.recorder.ondataavailable = e => e.data?.size && this.chunks.push(e.data);
      this.recorder.start(1000);
    } catch {
      this.recorder = null; // the check still works; the evidence says there is no video
    }
  }

  private stopRecording(): Promise<Blob | null> {
    const { recorder } = this;
    this.recorder = null;
    if (!recorder || recorder.state === 'inactive') {
      return Promise.resolve(null);
    }
    return new Promise(resolve => {
      recorder.onstop = () => {
        const base = (recorder.mimeType || 'video/webm').split(';')[0];
        resolve(this.chunks.length ? new Blob(this.chunks, { type: base }) : null);
      };
      try {
        recorder.stop();
      } catch {
        resolve(null);
      }
    });
  }

  private stopCamera(): void {
    stopStream(this.stream);
    this.stream = null;
    detachVideo(this.videoRef?.nativeElement);
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private stopAll(): void {
    this.running = false;
    try {
      this.recorder?.stop();
    } catch {
      // ignore
    }
    this.recorder = null;
    this.stopCamera();
  }

  private setUi(change: Partial<LivenessModalComponent>): void {
    this.zone.run(() => {
      Object.assign(this, change);
      this.cdr.markForCheck();
    });
  }

  private update(): void {
    this.cdr.markForCheck();
  }
}
