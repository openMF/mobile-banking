/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, NgZone, OnDestroy, ViewChild, inject
} from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { FaceBiometricsService } from '@services/biometrics/face-biometrics.service';
import {
  type CaptureQualityState, DOC_ANALYSIS_WIDTH, DOC_LIMITS, type DocHint, type DocKind, type Rect, assessFrame, detectDocument, guideRect, hintFor
} from '@services/kyc/document-detector';
import {
  FOCUS_PATCH_WIDTH, HoldTracker, REFOCUS_AFTER_MS, REFOCUS_COOLDOWN_MS, focusScore, sameOrientation, textBandOf, videoInPhoto
} from '@services/kyc/capture-focus';
import { firstPassArea, rereadZones, zoneScale } from '@services/kyc/ocr-preprocess';
import { type DocumentFaceCheck, type DocumentFaceIssue } from '@services/kyc/document-face';
import { type DocumentReading, type FieldKey, type OcrBox, type OcrLine, REQUIRED_FIELDS, labelLineBox, readDocument } from '@services/kyc/document-fields';
import { DocumentOcrService, OcrError } from '@services/kyc/document-ocr.service';
import { measureImage, qualityIssues } from '@services/kyc/image-quality';
import { type CaptureInfo, type CapturedImage, type IdSide } from '@services/kyc/kyc-session.service';
import { CameraError, type CameraFailure, detachVideo, openCamera, startVideo, stopStream, whenIdle } from '@services/kyc/camera-stream';
import { loadImage } from '@services/kyc/media-utils';

type Phase = 'loading' | 'permission' | 'failed' | 'scanning' | 'review';
type Grade = 'excellent' | 'acceptable' | 'retry';

/** Minimum time between analysed frames (~9 per second). */
const FRAME_MS = 110;
/** Output width of the document image. */
const OUTPUT_WIDTH = 1600;
/** Frames whose text focus is under this share of the best seen in this session wait (autofocus still hunting). */
const FOCUS_RELATIVE_MIN = 0.6;
/** Time limit of a full-resolution still photo (ImageCapture.takePhoto). */
const STILL_TIMEOUT_MS = 2500;
/** Zoom used when the camera offers it: the phone is held farther away, where it can focus (≈ 15–20 cm). */
const PREFERRED_ZOOM = 1.6;

/** Minimal typing of the Image Capture API (Chrome / Android WebView). */
interface ImageCaptureLike {
  takePhoto(settings?: Record<string, unknown>): Promise<Blob>;
  getPhotoCapabilities?(): Promise<{ imageWidth?: { max?: number }; imageHeight?: { max?: number } }>;
}

/** Capabilities of a camera track that the browser may report (not all are in lib.dom). */
type CameraCaps = MediaTrackCapabilities & {
  torch?: boolean;
  focusMode?: string[];
  zoom?: { min: number; max: number; step?: number };
  pointsOfInterest?: unknown;
};
/** OCR attempts after which the user may continue with fields not read (manual review). */
const MAX_READ_ATTEMPTS = 2;

/** Zones of the confirmation screen, as fractions of the document (used when OCR gives no box). */
interface Zone {
  key: FieldKey | 'photo' | 'mrz';
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where each field sits on the captured photo (fractions; the photo includes a 2.5 % margin around the
 * card). INE values measured on a real «Credencial para votar» (models E–H): the name block is the
 * label plus up to three lines, the CURP is its own line under the voter key. Used when OCR gives no box,
 * anchored to the holder's photo found on the card (the layout is fixed relative to it).
 */
const LAYOUT: Record<DocKind, Zone[]> = {
  INE: [
    { key: 'photo', label: 'Photo', x: 0.075, y: 0.37, w: 0.225, h: 0.41 },
    { key: 'name', label: 'Name', x: 0.31, y: 0.25, w: 0.3, h: 0.19 },
    { key: 'address', label: 'Address', x: 0.31, y: 0.44, w: 0.31, h: 0.175 },
    { key: 'voterKey', label: 'Voter key', x: 0.31, y: 0.628, w: 0.44, h: 0.048 },
    { key: 'curp', label: 'CURP', x: 0.31, y: 0.681, w: 0.34, h: 0.054 },
  ],
  PASSPORT: [
    { key: 'photo', label: 'Photo', x: 0.03, y: 0.18, w: 0.28, h: 0.55 },
    { key: 'passportNumber', label: 'Passport number', x: 0.6, y: 0.1, w: 0.36, h: 0.12 },
    { key: 'name', label: 'Name', x: 0.32, y: 0.24, w: 0.5, h: 0.24 },
    { key: 'birthDate', label: 'Date of birth', x: 0.32, y: 0.55, w: 0.4, h: 0.12 },
    { key: 'mrz', label: 'Machine-readable zone', x: 0.02, y: 0.78, w: 0.96, h: 0.2 },
  ],
};

/** Where the holder's face usually is on an INE capture (centre, fractions of the photo). */
const INE_FACE_CENTER = { x: 0.187, y: 0.575 };

/** State of a zone: read (ok), not read (missing), still reading (pending), or only located because OCR could not run (area). */
type ZoneState = 'ok' | 'missing' | 'pending' | 'area';

/** What the dialog returns (the card stores it in the KYC session). */
export interface DocumentCaptureResult {
  image: CapturedImage;
}

/**
 * Full-screen capture of the ID document (guide): rear camera with a guide frame of the
 * document's ratio, dark mask, live corners and quality checks (framing, focus, light, glare);
 * the shutter only works — and the automatic capture only fires — when every check passes.
 * The photo is cropped to the document and straightened, then the confirmation screen reads the
 * key fields (offline OCR) and checks the holder's photo before it can be used.
 */
@Component({
  selector: 'app-document-camera',
  templateUrl: './document-camera.component.html',
  styleUrls: ['./document-camera.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class DocumentCameraComponent implements AfterViewInit, OnDestroy {
  @Input() kind: DocKind = 'INE';

  @Input() side: IdSide = 'front';

  /** Photo taken with the system camera (fallback): opens directly on the confirmation screen. */
  @Input() photo: string | null = null;

  /** Earlier attempts at this side (for the «continue anyway» rule). */
  @Input() attempt = 0;

  @ViewChild('video', { static: true }) videoRef!: ElementRef<HTMLVideoElement>;

  @ViewChild('stage', { static: true }) stageRef!: ElementRef<HTMLElement>;

  phase: Phase = 'loading';

  hint: DocHint | 'capturing' = 'place';

  quality: CaptureQualityState | null = null;

  /** 0–1 progress of the automatic capture. */
  hold = 0;

  /** Screen size and guide frame (CSS pixels). */
  stageW = 360;

  stageH = 640;

  guide: Rect = { x: 0, y: 0, w: 0, h: 0 };

  /** Where the camera image is shown on screen (whole frame, full width: every camera pixel counts for the card). */
  view: Rect = { x: 0, y: 0, w: 360, h: 640 };

  /** Document outline found in the frame (CSS pixels). */
  outline: Rect | null = null;

  torchAvailable = false;

  torchOn = false;

  // Confirmation screen
  shot: string | null = null;

  shotW = 1;

  shotH = 1;

  reading: DocumentReading | null = null;

  faceCheck: DocumentFaceCheck | null = null;

  ocrState: 'idle' | 'reading' | 'done' | 'unavailable' | 'skipped' = 'idle';

  faceState: 'idle' | 'checking' | 'done' | 'unavailable' | 'skipped' = 'idle';

  /** Why the OCR could not run on this phone (shown as a short code for support). */
  ocrError: string | null = null;

  /** Why the camera could not be opened (timeout / busy get their own advice). */
  cameraFailure: CameraFailure | null = null;

  readonly hintText: Record<DocHint, string> = {
    place: 'Place your ID on a dark surface and fit it inside the frame',
    closer: 'Bring the document closer',
    farther: 'Move back a little to see the four corners',
    center: 'Center the document inside the frame',
    straighten: 'Straighten the document',
    blurred: 'The image is blurred. Hold the phone steady and avoid moving',
    soft: 'Slightly blurred, hold still a moment',
    dark: 'Find a place with more natural light. Avoid direct flash',
    bright: 'Too much light. Move away from the direct light',
    glare: 'Tilt the document slightly to remove the reflection',
    ready: 'Perfect! Hold the position',
  };

  readonly capturingText = 'Taking the photo, hold still…';

  readonly fieldText: Record<FieldKey, string> = {
    name: 'Name',
    curp: 'CURP',
    voterKey: 'Voter key',
    address: 'Address',
    birthDate: 'Date of birth',
    passportNumber: 'Passport number',
    nationality: 'Nationality',
  };

  readonly missingText: Record<FieldKey, string> = {
    name: 'We could not read your name clearly.',
    curp: 'We could not read the CURP clearly.',
    voterKey: 'We could not read the voter key clearly.',
    address: 'We could not read the address clearly.',
    birthDate: 'We could not read the date of birth clearly.',
    passportNumber: 'We could not read the passport number clearly.',
    nationality: 'We could not read the nationality clearly.',
  };

  readonly faceIssueText: Record<DocumentFaceIssue, string> = {
    'no-face': 'We could not find the photo of your face on the document.',
    small: 'The photo of your face on the document looks too small. Bring the document closer.',
    dark: 'The photo of your face on the document is too dark.',
    bright: 'The photo of your face on the document has too much light.',
    eyes: 'The eyes in the photo of the document are not visible.',
  };

  private readonly modalCtrl = inject(ModalController);

  private readonly ocr = inject(DocumentOcrService);

  private readonly biometrics = inject(FaceBiometricsService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly zone = inject(NgZone);

  private stream: MediaStream | null = null;

  private running = false;

  private timer: ReturnType<typeof setTimeout> | null = null;

  private readonly canvas = document.createElement('canvas');

  private grey = new Uint8Array(0);

  /** Time-based hold before the automatic capture (tolerates small hand movements). */
  private readonly holdTracker = new HoldTracker();

  /** Sharpest ready frame seen during the hold (full-resolution copy of the video frame). */
  private best: { canvas: HTMLCanvasElement; q: CaptureQualityState; score: number } | null = null;

  /** Best text focus seen in this session (relative focus check). */
  private sessionFocus = 0;

  /** Since when the card is framed and lit but not sharp (to ask for a refocus). */
  private softSince: number | null = null;

  private lastRefocusAt = 0;

  private readonly focusCanvas = document.createElement('canvas');

  private capturing = false;

  private captureInfo: CaptureInfo | null = null;

  private shotCanvas: HTMLCanvasElement | null = null;

  private resizeObserver?: ResizeObserver;

  private orientationLocked = false;

  /** Quality problems of the cropped photo (resolution, light, focus, glare). */
  private shotIssues: string[] = [];

  /** The screen was closed: late camera answers are dropped and released. */
  private closed = false;

  /** Each start() gets a number; an older attempt that finishes late gives its camera back. */
  private startId = 0;

  private cancelWarmUp: (() => void) | null = null;

  private pausedByBackground = false;

  /** Camera paused while the app is in the background (Android takes it away anyway). */
  private readonly onVisibility = () => this.zone.run(() => {
    if (document.hidden) {
      if (this.phase === 'scanning' || this.phase === 'loading') {
        this.stopCamera();
        this.pausedByBackground = true;
      }
    } else if (this.pausedByBackground && !this.closed) {
      this.pausedByBackground = false;
      this.start();
    }
  });

  get title(): string {
    if (this.kind === 'PASSPORT') {
      return 'Passport · Photo page';
    }
    return this.side === 'front' ? 'INE · Front' : 'INE · Back';
  }

  get requiredOrder(): FieldKey[] {
    return REQUIRED_FIELDS[this.kind];
  }

  get ready(): boolean {
    return !!this.quality?.overallReady;
  }

  /** Mask path: the whole screen minus the rounded guide frame (even-odd). */
  get maskPath(): string {
    const { x, y, w, h } = this.guide;
    const r = Math.min(18, h * 0.08);
    return `M0 0H${this.stageW}V${this.stageH}H0Z `
      + `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}`
      + `H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
  }

  /** The four L-shaped corners of the guide. */
  get cornerPaths(): string[] {
    const { x, y, w, h } = this.guide;
    const l = Math.min(34, w * 0.12);
    const r = Math.min(18, h * 0.08);
    return [
      `M${x} ${y + l}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + l}`,
      `M${x + w - l} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + l}`,
      `M${x + w} ${y + h - l}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + w - l}`,
      `M${x + l} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + h - l}`,
    ];
  }

  get zones(): (Zone & { state: ZoneState })[] {
    return (this.side === 'front' ? LAYOUT[this.kind] : [])
      .map(z => {
        const box = this.zoneBox(z);
        return { ...z, ...box, state: this.zoneState(z) };
      });
  }

  /** Critical zones (name, CURP / passport number, photo): highlighted on the photo and zoomed in below it. */
  get zoomZones(): (Zone & { state: ZoneState })[] {
    const keys = this.kind === 'INE' ? ['photo', 'name', 'curp'] : ['photo', 'name', 'passportNumber'];
    return keys.map(k => this.zones.find(z => z.key === k)).filter((z): z is Zone & { state: ZoneState } => !!z);
  }

  get grade(): Grade | null {
    if (!this.shot) {
      return null;
    }
    if (this.side === 'back') {
      return this.shotIssues.length ? 'retry' : 'excellent';
    }
    if (this.ocrState === 'reading' || this.faceState === 'checking') {
      return null;
    }
    const readOk = this.ocrState === 'unavailable' || !!this.reading?.readable;
    const faceOk = this.faceState === 'unavailable' || !!this.faceCheck?.clear;
    if (!readOk || !faceOk || this.shotIssues.length) {
      return 'retry';
    }
    const sharp = (this.captureInfo?.sharpness ?? 0) >= DOC_LIMITS.sharp * 2;
    const confident = this.ocrState === 'done' && (this.reading?.confidence ?? 0) >= 80;
    return sharp && confident ? 'excellent' : 'acceptable';
  }

  get busy(): boolean {
    return this.ocrState === 'reading' || this.faceState === 'checking';
  }

  /** «Use this photo» is allowed: everything passed, or the retries are used up (manual review). */
  get canUse(): boolean {
    if (this.busy || !this.shot || this.shotIssues.length) {
      return false;
    }
    return this.grade !== 'retry' || this.canContinueAnyway;
  }

  get canContinueAnyway(): boolean {
    return this.grade === 'retry' && !this.shotIssues.length && this.attempt + 1 >= MAX_READ_ATTEMPTS
      && (this.faceCheck?.found !== false || this.faceState === 'unavailable');
  }

  get problems(): string[] {
    const list: string[] = [];
    if (this.side === 'front') {
      for (const k of this.reading?.missing ?? []) {
        list.push(this.missingText[k]);
      }
      for (const i of this.faceCheck?.issues ?? []) {
        list.push(this.faceIssueText[i]);
      }
    }
    return list;
  }

  ngAfterViewInit(): void {
    this.measureStage();
    this.resizeObserver = new ResizeObserver(() => this.zone.run(() => {
      this.measureStage();
      this.cdr.markForCheck();
    }));
    this.resizeObserver.observe(this.stageRef.nativeElement);
    this.lockPortrait();
    document.addEventListener('visibilitychange', this.onVisibility);
    if (this.photo) {
      this.reviewPhoto(this.photo);
    } else {
      this.start();
    }
  }

  ngOnDestroy(): void {
    this.closed = true;
    this.startId++;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.cancelWarmUp?.();
    this.stopCamera();
    this.resizeObserver?.disconnect();
    if (this.orientationLocked) {
      try {
        screen.orientation?.unlock?.();
      } catch {
        // not supported
      }
    }
  }

  async start(): Promise<void> {
    if (this.closed) {
      return;
    }
    const id = ++this.startId;
    const gone = () => this.closed || id !== this.startId;
    this.stopCamera();
    Object.assign(this, {
      phase: 'loading', hint: 'place', quality: null, hold: 0, outline: null, shot: null, reading: null, faceCheck: null,
      ocrState: 'idle', faceState: 'idle', ocrError: null, torchOn: false, shotIssues: [],
      cameraFailure: null, best: null, sessionFocus: 0, softSince: null, capturing: false,
    });
    this.holdTracker.reset();
    this.cdr.markForCheck();
    let stream: MediaStream;
    try {
      // Time-limited, with a lighter retry; a camera left open by another screen is released first.
      // As many pixels as the camera gives (4K where available): the card's small text needs them. «zoom: true»
      // asks Chrome for the zoom control (ignored where it does not exist).
      stream = await openCamera({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 }, zoom: true } as MediaTrackConstraints,
        fallback: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        cancelled: gone,
      });
    } catch (e) {
      if (!gone()) {
        const reason = e instanceof CameraError ? e.reason : 'unavailable';
        this.setUi({ phase: reason === 'permission' ? 'permission' : 'failed', cameraFailure: reason });
      }
      return;
    }
    if (gone()) {
      stopStream(stream);
      return;
    }
    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    const caps = (track?.getCapabilities?.() ?? {}) as CameraCaps;
    this.torchAvailable = !!caps.torch;
    this.setUpFocus(track, caps);

    try {
      await startVideo(this.videoRef.nativeElement, stream);
    } catch {
      if (!gone()) {
        this.stopCamera();
        this.setUi({ phase: 'failed', cameraFailure: 'timeout' });
      }
      return;
    }
    if (gone()) {
      return; // whoever cancelled already released the camera
    }
    this.running = true;
    this.setUi({ phase: 'scanning' });
    this.zone.runOutsideAngular(() => this.loop());
    this.scheduleWarmUp();
  }

  /**
   * OCR worker and face models are loaded once the camera is showing and the main thread is idle: loading them
   * while the camera starts slowed (or blocked) it on modest phones. They are only needed after the capture.
   */
  private scheduleWarmUp(): void {
    if (this.side !== 'front' || this.cancelWarmUp) {
      return;
    }
    this.cancelWarmUp = whenIdle(() => this.zone.runOutsideAngular(() => {
      if (this.closed) {
        return;
      }
      this.ocr.warmUp();
      this.biometrics.warmUp(['detector', 'landmarks']);
    }));
  }

  async toggleTorch(): Promise<void> {
    const track = this.stream?.getVideoTracks()[0];
    if (!track) {
      return;
    }
    const next = !this.torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      this.torchOn = next;
    } catch {
      this.torchAvailable = false;
    }
    this.cdr.markForCheck();
  }

  /** Manual capture (only when every live check passes). */
  shoot(): void {
    if (this.phase === 'scanning' && this.ready) {
      this.capture('manual');
    }
  }

  /** Tap on the camera image: focus there (where the camera supports points of interest). */
  focusAt(event: MouseEvent): void {
    if (this.phase !== 'scanning' || !this.view.w || !this.view.h) {
      return;
    }
    const rect = this.stageRef.nativeElement.getBoundingClientRect();
    const x = (event.clientX - rect.left - this.view.x) / this.view.w;
    const y = (event.clientY - rect.top - this.view.y) / this.view.h;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) {
      this.refocus({ x, y }, true);
    }
  }

  /**
   * Focus set-up: continuous autofocus aimed at the guide; a moderate zoom when the camera has
   * one, so the phone is held farther away — many phones cannot focus closer than 10–12 cm, which is where
   * a card filling the frame without zoom forces them. Nothing is awaited: some devices never answer.
   */
  private setUpFocus(track: MediaStreamTrack | undefined, caps: CameraCaps): void {
    if (!track?.applyConstraints) {
      return;
    }
    const centre = { x: 0.5, y: 0.46 };
    const set: Record<string, unknown> = {};
    if (!caps.focusMode || caps.focusMode.includes('continuous')) {
      set['focusMode'] = 'continuous';
    }
    if (caps.pointsOfInterest !== undefined) {
      set['pointsOfInterest'] = [centre];
    }
    if (caps.zoom && caps.zoom.max >= 2 && caps.zoom.min <= 1) {
      set['zoom'] = Math.min(PREFERRED_ZOOM, caps.zoom.max);
    }
    track.applyConstraints({ advanced: [set as MediaTrackConstraintSet] }).catch(() => {
      // Some cameras refuse the set as a whole: at least the continuous focus.
      track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined);
    });
  }

  /** Asks the camera to focus again (a single autofocus sweep, then back to continuous). */
  private refocus(point = { x: 0.5, y: 0.46 }, manual = false): void {
    const track = this.stream?.getVideoTracks()[0];
    const now = performance.now();
    if (!track?.applyConstraints || (!manual && now - this.lastRefocusAt < REFOCUS_COOLDOWN_MS)) {
      return;
    }
    this.lastRefocusAt = now;
    const caps = (track.getCapabilities?.() ?? {}) as CameraCaps;
    const poi = caps.pointsOfInterest !== undefined ? { pointsOfInterest: [point] } : {};
    const single = caps.focusMode?.includes('single-shot') ? 'single-shot' : 'continuous';
    track.applyConstraints({ advanced: [{ focusMode: single, ...poi } as unknown as MediaTrackConstraintSet] })
      .then(() => {
        if (single !== 'continuous') {
          setTimeout(() => {
            if (this.running) {
              track.applyConstraints({ advanced: [{ focusMode: 'continuous', ...poi } as unknown as MediaTrackConstraintSet] }).catch(() => undefined);
            }
          }, 900);
        }
      })
      .catch(() => undefined);
    // The sharpness reference starts over: the new focus may be better than anything seen so far.
    this.sessionFocus = 0;
  }

  retake(): void {
    this.attempt++;
    if (this.photo) {
      // Came from the system camera: let the card open it again.
      this.leave(null, 'retake-system');
      return;
    }
    this.start();
  }

  use(): void {
    if (!this.canUse || !this.shot) {
      return;
    }
    this.measureShot().then(stats => {
      const ocr = this.side === 'back' ? 'skipped'
        : this.ocrState === 'unavailable' ? 'unavailable'
          : this.reading?.readable ? 'ok' : 'incomplete';
      const image: CapturedImage = {
        dataUrl: this.shot as string,
        stats,
        issues: qualityIssues(stats),
        faces: this.side === 'front' ? (this.faceCheck ? (this.faceCheck.found ? 1 : 0) : null) : null,
        capturedAt: new Date().toISOString(),
        capture: this.captureInfo ?? undefined,
        reading: this.side === 'front' ? this.reading : null,
        ocr,
        faceCheck: this.side === 'front' ? this.faceCheck : null,
        acceptedIncomplete: this.grade === 'retry',
        ocrError: this.ocrError,
      };
      this.leave({ image } satisfies DocumentCaptureResult, 'done');
    });
  }

  /** Always closes, whatever the camera is doing (a pending camera request is dropped and released when it answers). */
  close(): void {
    this.leave(null, 'cancel');
  }

  /** The system camera instead (camera not available here). */
  useSystemCamera(): void {
    this.leave(null, 'system');
  }

  private leave(data: DocumentCaptureResult | null, role: string): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.startId++;
    this.cancelWarmUp?.();
    this.stopCamera();
    this.modalCtrl.dismiss(data, role).catch(() => undefined);
  }

  pct(v: number): string {
    return `${(v * 100).toFixed(2)}%`;
  }

  /**
   * Background zoom of a zone of the photo: the zone fills the tile's width; very wide zones (a code line)
   * show some context above and below so the tile keeps a readable height.
   */
  zoomStyle(z: Zone): Record<string, string> {
    const v = this.zoomView(z);
    return {
      'background-image': `url(${this.shot})`,
      'background-size': `${100 / v.w}% auto`,
      'background-position': `${v.w < 1 ? (z.x / (1 - v.w)) * 100 : 0}% ${v.visibleH < 1 ? (v.top / (1 - v.visibleH)) * 100 : 0}%`,
      'aspect-ratio': `${v.aspect}`,
    };
  }

  /** The field's frame inside its zoom tile (the tile may show a little context above and below). */
  zoomFrame(z: Zone): Record<string, string> {
    const v = this.zoomView(z);
    const top = (z.y - v.top) / v.visibleH;
    const height = Math.min(z.h, 1) / v.visibleH;
    return { top: `${Math.max(0, top) * 100}%`, height: `${Math.min(1, height) * 100}%` };
  }

  private zoomView(z: Zone): { w: number; aspect: number; visibleH: number; top: number } {
    const w = Math.min(1, Math.max(0.05, z.w));
    const h = Math.min(1, Math.max(0.03, z.h));
    const aspect = Math.min((w * this.shotW) / (h * this.shotH), z.key === 'photo' ? 1.1 : 6);
    const visibleH = Math.min(1, (w * this.shotW) / aspect / this.shotH); // share of the photo height shown
    const top = Math.max(0, Math.min(1 - visibleH, z.y + h / 2 - visibleH / 2));
    return { w, aspect, visibleH, top };
  }

  private loop(): void {
    if (!this.running) {
      return;
    }
    const t0 = performance.now();
    try {
      this.analyse();
    } catch {
      // a frame that cannot be read is skipped
    }
    if (this.running) {
      this.timer = setTimeout(() => this.loop(), Math.max(0, FRAME_MS - (performance.now() - t0)));
    }
  }

  private analyse(): void {
    const v = this.videoRef.nativeElement;
    if (!v.videoWidth) {
      return;
    }
    this.fitView(v.videoWidth, v.videoHeight);
    const aw = DOC_ANALYSIS_WIDTH;
    const ah = Math.round((aw * v.videoHeight) / v.videoWidth);
    if (this.canvas.width !== aw || this.canvas.height !== ah) {
      this.canvas.width = aw;
      this.canvas.height = ah;
      this.grey = new Uint8Array(aw * ah);
    }
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return;
    }
    ctx.drawImage(v, 0, 0, aw, ah);
    const rgba = ctx.getImageData(0, 0, aw, ah).data;
    for (let i = 0, j = 0; j < this.grey.length; i += 4, j++) {
      this.grey[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    }
    const guide = guideRect(this.kind, aw, ah);
    const q = assessFrame(this.grey, aw, ah, guide, this.kind);
    const now = performance.now();

    // Focus of the TEXT at the camera's own resolution (the 480 px copy hides a soft image).
    if (q.rect && q.goodLighting) {
      const score = this.textFocus(v, q.rect, aw);
      this.sessionFocus = Math.max(this.sessionFocus, score);
      const focusOk = score >= this.sessionFocus * FOCUS_RELATIVE_MIN;
      q.isSharp = q.isSharp && focusOk;
      q.overallReady = q.overallReady && focusOk;
      // Framed and lit, still not sharp: ask the camera to focus again.
      const framedLit = q.detected && q.goodLighting && q.noGlare;
      if (framedLit && !q.isSharp) {
        this.softSince = this.softSince ?? now;
        if (now - this.softSince >= REFOCUS_AFTER_MS) {
          this.softSince = null;
          this.refocus();
        }
      } else {
        this.softSince = null;
      }
      if (q.overallReady && (!this.best || score > this.best.score)) {
        this.keepBest(v, q, score);
      }
    }

    const held = this.holdTracker.update(q.overallReady, q.rect, guide.w, now);
    if (!q.overallReady && held.progress === 0) {
      this.best = null;
    }

    const k = this.view.w / aw;
    const outline = q.rect ? { x: this.view.x + q.rect.x * k, y: this.view.y + q.rect.y * k, w: q.rect.w * k, h: q.rect.h * k } : null;
    const hint = hintFor(q);
    this.setUi({ quality: q, hint, outline, hold: held.progress });

    if (held.done) {
      this.capture('auto');
    }
  }

  /** Text focus score: the text band of the card, read from the video at (up to) native resolution. */
  private textFocus(v: HTMLVideoElement, rect: Rect, aw: number): number {
    const f = v.videoWidth / aw;
    const band = textBandOf({ x: rect.x * f, y: rect.y * f, w: rect.w * f, h: rect.h * f }, this.kind);
    const pw = Math.min(FOCUS_PATCH_WIDTH, Math.round(band.w));
    const ph = Math.max(8, Math.round((band.h * pw) / band.w));
    if (this.focusCanvas.width !== pw || this.focusCanvas.height !== ph) {
      this.focusCanvas.width = pw;
      this.focusCanvas.height = ph;
    }
    const ctx = this.focusCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || pw < 16) {
      return 0;
    }
    ctx.drawImage(v, band.x, band.y, band.w, band.h, 0, 0, pw, ph);
    const rgba = ctx.getImageData(0, 0, pw, ph).data;
    const grey = new Uint8Array(pw * ph);
    for (let i = 0, j = 0; j < grey.length; i += 4, j++) {
      grey[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    }
    return focusScore(grey, pw, ph);
  }

  /** Copies the current video frame at full resolution (the sharpest one of the hold is captured). */
  private keepBest(v: HTMLVideoElement, q: CaptureQualityState, score: number): void {
    const c = this.best?.canvas ?? document.createElement('canvas');
    if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
      c.width = v.videoWidth;
      c.height = v.videoHeight;
    }
    c.getContext('2d')?.drawImage(v, 0, 0);
    this.best = { canvas: c, q: { ...q }, score };
  }

  /**
   * Capture: the sharpest frame kept during the hold and, where the WebView supports it, a
   * full-resolution still photo (the camera's own photo pipeline: more pixels, its own focus and noise
   * reduction). The still is used only when the card is found on it again and it is at least as sharp.
   */
  private async capture(mode: 'auto' | 'manual'): Promise<void> {
    const q = this.quality;
    if (!q?.rect || this.capturing) {
      return;
    }
    this.capturing = true;
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const v = this.videoRef.nativeElement;
    const aw = this.canvas.width;
    const ah = this.canvas.height;
    const videoW = v.videoWidth;
    const videoH = v.videoHeight;
    // The sharpest kept frame, or the current one.
    const frame = this.best ?? (() => {
      const c = document.createElement('canvas');
      c.width = videoW;
      c.height = videoH;
      c.getContext('2d')?.drawImage(v, 0, 0);
      return { canvas: c, q, score: 0 };
    })();
    const fromVideo = cropCard(frame.canvas, frame.q.rect as Rect, frame.q.rotationDeg, frame.canvas.width / aw);

    this.setUi({ hint: 'capturing', hold: 1 });
    let out = fromVideo;
    let source: 'video' | 'still' = 'video';
    const still = await this.takeStill(frame.q, aw, ah, videoW, videoH).catch(() => null);
    if (still && cardSharpness(still) >= cardSharpness(fromVideo) * 0.95) {
      out = still;
      source = 'still';
    }

    this.captureInfo = {
      source: 'document-camera',
      mode,
      sharpness: Math.round(frame.q.sharpness),
      brightness: Math.round(frame.q.brightness),
      glare: Math.round(frame.q.glare * 10000) / 10000,
      fillRatio: Math.round(frame.q.fillRatio * 100) / 100,
      rotationDeg: frame.q.rotationDeg,
      frameWidth: source === 'still' ? out.width : videoW,
      frameHeight: source === 'still' ? out.height : videoH,
      attempt: this.attempt + 1,
    };
    this.best = null;
    this.stopCamera();
    this.capturing = false;
    if (navigator.vibrate) {
      try {
        navigator.vibrate(30);
      } catch {
        // optional
      }
    }
    if (!this.closed) {
      this.zone.run(() => this.review(out));
    }
  }

  /**
   * Full-resolution still (ImageCapture.takePhoto) cropped to the card, or null when not supported, too slow,
   * rotated differently from the video or when the card cannot be found on it again.
   */
  private async takeStill(q: CaptureQualityState, aw: number, ah: number, videoW: number, videoH: number): Promise<HTMLCanvasElement | null> {
    const track = this.stream?.getVideoTracks()[0];
    const Ctor = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => ImageCaptureLike }).ImageCapture;
    if (!track || !Ctor || !q.rect) {
      return null;
    }
    const blob = await withTimeout(new Ctor(track).takePhoto(), STILL_TIMEOUT_MS);
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    try {
      if (!sameOrientation(bitmap.width, bitmap.height, videoW, videoH) || bitmap.width < videoW) {
        return null;
      }
      // The card on the still: the video's rectangle mapped onto the photo, then found again there.
      const { scale, dx, dy } = videoInPhoto(videoW, videoH, bitmap.width, bitmap.height);
      const toPhoto = videoW / aw * scale; // analysis px → photo px
      const sw = Math.round(bitmap.width / toPhoto);
      const sh = Math.round(bitmap.height / toPhoto);
      const small = document.createElement('canvas');
      small.width = sw;
      small.height = sh;
      const sctx = small.getContext('2d', { willReadFrequently: true });
      if (!sctx) {
        return null;
      }
      sctx.drawImage(bitmap, 0, 0, sw, sh);
      const rgba = sctx.getImageData(0, 0, sw, sh).data;
      const grey = new Uint8Array(sw * sh);
      for (let i = 0, j = 0; j < grey.length; i += 4, j++) {
        grey[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
      }
      const offX = dx / toPhoto;
      const offY = dy / toPhoto;
      const expected = { x: q.rect.x + offX, y: q.rect.y + offY, w: q.rect.w, h: q.rect.h };
      const found = detectDocument(grey, sw, sh, expected, this.kind);
      if (!found.detected || !found.rect || Math.abs(found.fillRatio - 1) > 0.25) {
        return null;
      }
      const full = document.createElement('canvas');
      full.width = bitmap.width;
      full.height = bitmap.height;
      full.getContext('2d')?.drawImage(bitmap, 0, 0);
      return cropCard(full, found.rect, found.rotationDeg, toPhoto);
    } finally {
      bitmap.close?.();
    }
  }

  private async reviewPhoto(dataUrl: string): Promise<void> {
    try {
      const img = await loadImage(dataUrl);
      const c = document.createElement('canvas');
      const scale = Math.min(1, OUTPUT_WIDTH / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      this.captureInfo = {
        source: 'system-camera', mode: 'photo', sharpness: null, brightness: null, glare: null, fillRatio: null, rotationDeg: null,
        frameWidth: img.naturalWidth, frameHeight: img.naturalHeight, attempt: this.attempt + 1,
      };
      this.review(c);
    } catch {
      this.setUi({ phase: 'failed' });
    }
  }

  /** Confirmation screen: quality of the crop, OCR of the key fields and the holder's photo. */
  private review(canvas: HTMLCanvasElement): void {
    this.shotCanvas = canvas;
    this.shot = canvas.toDataURL('image/jpeg', 0.92);
    this.shotW = canvas.width;
    this.shotH = canvas.height;
    this.phase = 'review';
    this.shotIssues = qualityIssues(measureImage(canvas));
    this.cdr.markForCheck();
    if (this.side === 'back') {
      this.ocrState = 'skipped';
      this.faceState = 'skipped';
      this.cdr.markForCheck();
      return;
    }
    this.ocrState = 'reading';
    this.faceState = 'checking';
    this.cdr.markForCheck();
    // Face and OCR at the same time (the OCR runs in its own worker), both off the Angular zone.
    this.zone.runOutsideAngular(() => {
      this.biometrics.documentFace(canvas)
        .then(face => this.setUi({ faceCheck: face, faceState: 'done' }))
        .catch(() => this.setUi({ faceCheck: null, faceState: 'unavailable' }));
      this.readFields(canvas)
        .then(reading => this.setUi({ reading, ocrState: 'done' }))
        .catch(e => this.setUi({ reading: null, ocrState: 'unavailable', ocrError: e instanceof OcrError ? e.reason : 'failed' }));
    });
  }

  /**
   * OCR in two passes: first the text area of the card (cleaned of its security background);
   * then, only for the required fields still missing, a second reading of each field's zone on its own,
   * enlarged — code lines (voter key, CURP, MRZ) with only the characters they can contain.
   */
  private async readFields(canvas: HTMLCanvasElement): Promise<DocumentReading> {
    const first = await this.ocr.read(canvas, { area: firstPassArea(this.kind) });
    let reading = readDocument(this.kind, first);
    if (reading.readable && (this.kind === 'INE' || reading.mrz)) {
      return reading;
    }
    const labels = {
      voterKey: labelLineBox(first, 'CLAVE'),
      curp: labelLineBox(first, 'CURP'),
    };
    const zones = rereadZones(this.kind, reading, canvas.width, canvas.height, labels)
      .map(z => ({ ...z, scale: zoneScale(z, this.kind) }));
    if (!zones.length) {
      return reading;
    }
    let extra: OcrLine[] = [];
    try {
      extra = await this.ocr.readZones(canvas, zones);
    } catch {
      return reading; // the first reading stands
    }
    const merged = [...first, ...extra].sort((a, b) => (a.bbox?.y0 ?? 0) - (b.bbox?.y0 ?? 0));
    const second = readDocument(this.kind, merged);
    // Keep every field read by either pass (the first pass's boxes for the fields it already had).
    for (const k of Object.keys(second.fields) as FieldKey[]) {
      if (!reading.fields[k]?.found && second.fields[k]?.found) {
        reading.fields[k] = second.fields[k];
      }
    }
    if (second.mrz && !reading.mrz) {
      reading = { ...reading, mrz: true, fields: { ...reading.fields, ...second.fields } };
    }
    const missing = REQUIRED_FIELDS[this.kind].filter(k => !reading.fields[k]?.found);
    return { ...reading, missing, readable: missing.length === 0 };
  }

  private async measureShot() {
    return measureImage(this.shotCanvas ?? (await loadImage(this.shot as string)));
  }

  private zoneBox(z: Zone): { x: number; y: number; w: number; h: number } {
    const photo = this.photoBox();
    if (z.key === 'photo' && photo) {
      return photo;
    }
    const box: OcrBox | undefined = z.key !== 'photo' && z.key !== 'mrz' ? this.reading?.fields[z.key]?.bbox : undefined;
    if (box) {
      // The words read, with a comfortable margin (more around a code line, less across a block).
      const padX = 0.014;
      const padY = (box.y1 - box.y0) / this.shotH < 0.06 ? 0.016 : 0.012;
      return clampBox({
        x: box.x0 / this.shotW - padX,
        y: box.y0 / this.shotH - padY,
        w: (box.x1 - box.x0) / this.shotW + padX * 2,
        h: (box.y1 - box.y0) / this.shotH + padY * 2,
      });
    }
    return this.anchored(z);
  }

  /** The holder's photo on the card: the face box enlarged to the printed photo. */
  private photoBox(): { x: number; y: number; w: number; h: number } | null {
    const b = this.faceCheck?.box;
    if (!b) {
      return null;
    }
    return clampBox({ x: b.x - b.w * 0.35, y: b.y - b.h * 0.45, w: b.w * 1.7, h: b.h * 1.9 });
  }

  /**
   * Template zone nudged by where the holder's face actually is (the crop is already aligned to the
   * card's edges, so only a small correction: ±4 %, no scaling — face size varies from person to person).
   */
  private anchored(z: Zone): { x: number; y: number; w: number; h: number } {
    const face = this.faceCheck?.box;
    if (!face || this.kind !== 'INE') {
      return { x: z.x, y: z.y, w: z.w, h: z.h };
    }
    const clamp = (v: number) => Math.max(-0.04, Math.min(0.04, v));
    const dx = clamp(face.x + face.w / 2 - INE_FACE_CENTER.x);
    const dy = clamp(face.y + face.h / 2 - INE_FACE_CENTER.y);
    return clampBox({ x: z.x + dx, y: z.y + dy, w: z.w, h: z.h });
  }

  private zoneState(z: Zone): ZoneState {
    if (z.key === 'photo') {
      if (this.faceState === 'checking') {
        return 'pending';
      }
      return this.faceState === 'unavailable' || this.faceCheck?.clear ? 'ok' : 'missing';
    }
    if (this.ocrState === 'reading') {
      return 'pending';
    }
    if (this.ocrState === 'unavailable') {
      return 'area';
    }
    if (z.key === 'mrz') {
      return this.reading?.mrz ? 'ok' : 'area';
    }
    return this.reading?.missing.includes(z.key) ? 'missing' : 'ok';
  }

  private measureStage(): void {
    const el = this.stageRef.nativeElement;
    this.stageW = el.clientWidth || window.innerWidth;
    this.stageH = el.clientHeight || window.innerHeight;
    const v = this.videoRef?.nativeElement;
    this.fitView(v?.videoWidth || 1080, v?.videoHeight || 1920, true);
  }

  /** Camera image shown whole (object-fit: contain) and the guide placed on it. */
  private fitView(vw: number, vh: number, force = false): void {
    const scale = Math.min(this.stageW / vw, this.stageH / vh);
    const w = vw * scale;
    const h = vh * scale;
    const view = { x: (this.stageW - w) / 2, y: (this.stageH - h) / 2, w, h };
    if (!force && Math.abs(view.w - this.view.w) < 0.5 && Math.abs(view.h - this.view.h) < 0.5) {
      return;
    }
    this.view = view;
    const g = guideRect(this.kind, w, h);
    this.guide = { x: view.x + g.x, y: view.y + g.y, w: g.w, h: g.h };
    this.zone.run(() => this.cdr.markForCheck());
  }

  private lockPortrait(): void {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    o?.lock?.('portrait').then(() => (this.orientationLocked = true)).catch(() => undefined);
  }

  private stopCamera(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    stopStream(this.stream);
    this.stream = null;
    detachVideo(this.videoRef?.nativeElement);
  }

  private setUi(change: Partial<DocumentCameraComponent>): void {
    this.zone.run(() => {
      Object.assign(this, change);
      this.cdr.markForCheck();
    });
  }
}

function clampBox(b: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const x = Math.max(0, Math.min(1, b.x));
  const y = Math.max(0, Math.min(1, b.y));
  return { x, y, w: Math.max(0.01, Math.min(1 - x, b.w + Math.min(0, b.x))), h: Math.max(0.01, Math.min(1 - y, b.h + Math.min(0, b.y))) };
}

/** The card cropped from a source image (with a 2.5 % margin) and straightened, at most OUTPUT_WIDTH wide. */
function cropCard(src: HTMLCanvasElement, rect: Rect, rotationDeg: number, factor: number): HTMLCanvasElement {
  const m = 0.025;
  const cx = (rect.x + rect.w / 2) * factor;
  const cy = (rect.y + rect.h / 2) * factor;
  const cw = rect.w * factor * (1 + 2 * m);
  const ch = rect.h * factor * (1 + 2 * m);
  const scale = Math.min(1, OUTPUT_WIDTH / cw);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(cw * scale));
  out.height = Math.max(1, Math.round(ch * scale));
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(out.width / 2, out.height / 2);
    ctx.rotate((-rotationDeg * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(src, -cx, -cy);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  return out;
}

/** Text focus of a cropped card, measured at a fixed width so two crops can be compared. */
function cardSharpness(card: HTMLCanvasElement): number {
  const w = 1000;
  const h = Math.max(8, Math.round((card.height * w) / card.width));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return 0;
  }
  ctx.drawImage(card, 0, 0, w, h);
  const band = { x: Math.round(w * 0.3), y: Math.round(h * 0.25), w: Math.round(w * 0.62), h: Math.round(h * 0.5) };
  const rgba = ctx.getImageData(band.x, band.y, band.w, band.h).data;
  const grey = new Uint8Array(band.w * band.h);
  for (let i = 0, j = 0; j < grey.length; i += 4, j++) {
    grey[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  }
  return focusScore(grey, band.w, band.h);
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}
