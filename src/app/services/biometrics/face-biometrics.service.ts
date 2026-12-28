/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { FACE_API_SRC, loadScript } from '@globals/utils/script-loader';
import { FaceDetectionError } from './face-detection-error';
import { type Point, euclidean } from './liveness-math';
import { type DocumentFaceCheck, evaluateDocumentFace } from '@services/kyc/document-face';
import { downscale, loadImage } from '@services/kyc/media-utils';

export { FaceDetectionError } from './face-detection-error';

type Net = 'detector' | 'landmarks' | 'recognition';

/** Minimal typing of the face-api global (@vladmandic/face-api, loaded on demand). */
interface FaceApi {
  nets: Record<'tinyFaceDetector' | 'faceLandmark68Net' | 'faceRecognitionNet', { isLoaded: boolean; loadFromUri(uri: string): Promise<void> }>;
  TinyFaceDetectorOptions: new (o: { inputSize: number; scoreThreshold: number }) => unknown;
  detectAllFaces(input: unknown, options: unknown): {
    withFaceLandmarks(): Promise<FaceApiResult[]> & {
      withFaceDescriptors(): Promise<(FaceApiResult & { descriptor: Float32Array })[]>;
    };
  } & Promise<{ box: FaceApiBox; score: number }[]>;
  /** 68 landmarks of an image that is already a face crop (no detector: much faster). */
  detectFaceLandmarks(input: unknown): Promise<{ positions: Point[] }>;
}
interface FaceApiBox { x: number; y: number; width: number; height: number }
interface FaceApiResult { detection: { box: FaceApiBox; score: number }; landmarks: { positions: Point[] } }

declare let faceapi: FaceApi;

const MODELS = '/assets/models/face-api';
const NETS: Record<Net, keyof FaceApi['nets']> = {
  detector: 'tinyFaceDetector',
  landmarks: 'faceLandmark68Net',
  recognition: 'faceRecognitionNet',
};
export const MODEL_TIMEOUT_MS = 30_000;
export const DETECT_TIMEOUT_MS = 15_000;

/** One face found in a frame or photo. */
export interface DetectedFace {
  box: { x: number; y: number; width: number; height: number };
  score: number;
  /** 68 landmarks (in pixels of the analysed image). */
  points: Point[];
}

/**
 * On-device face analysis for remote identification (face-api / TensorFlow.js, models bundled in the
 * app, nothing is sent to third parties):
 * - tiny face detector + 68 landmarks: liveness challenges (blink, head turn, smile) and face count;
 * - recognition model: 128-d descriptors to compare the selfie with the ID photo (indicative match).
 * Libraries and models load once, on demand, with time limits: nothing can hang the UI.
 */
@Injectable({ providedIn: 'root' })
export class FaceBiometricsService {
  private script?: Promise<void>;

  private readonly loading = new Map<Net, Promise<void>>();

  /** False on devices reporting under 1 GB of memory. */
  get supported(): boolean {
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    return memory === undefined || memory >= 1;
  }

  isLoaded(nets: Net[]): boolean {
    return typeof faceapi !== 'undefined' && nets.every(n => faceapi.nets[NETS[n]].isLoaded);
  }

  /** Starts loading in the background (errors are kept for the real call). */
  warmUp(nets: Net[] = ['detector', 'landmarks']): void {
    if (this.supported) {
      this.load(nets).catch(() => undefined);
    }
  }

  async load(nets: Net[]): Promise<void> {
    if (!this.supported) {
      throw new FaceDetectionError('unavailable');
    }
    await withTimeout(Promise.all(nets.map(n => this.loadNet(n))).then(() => undefined), MODEL_TIMEOUT_MS, 'model');
  }

  /** Faces in a frame (video or canvas) with their landmarks; largest first. */
  async analyze(input: HTMLVideoElement | HTMLCanvasElement, inputSize = 224): Promise<DetectedFace[]> {
    await this.load(['detector', 'landmarks']);
    const options = new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.5 });
    const results = await withTimeout(faceapi.detectAllFaces(input, options).withFaceLandmarks(), DETECT_TIMEOUT_MS, 'detector');
    return results
      .map(r => ({ box: r.detection.box, score: r.detection.score, points: r.landmarks.positions.map(p => ({ x: p.x, y: p.y })) }))
      .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
  }

  /**
   * The holder's photo on the ID: the largest face of the document image, with its quality (size,
   * light, eyes visible). The small "ghost" photo of the INE is ignored (largest face only).
   */
  async documentFace(canvas: HTMLCanvasElement, maxSide = 1280, inputSize = 608): Promise<DocumentFaceCheck> {
    await this.load(['detector', 'landmarks']);
    const input = downscale(canvas, maxSide);
    const options = new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.4 });
    const found = await withTimeout(faceapi.detectAllFaces(input, options).withFaceLandmarks(), DETECT_TIMEOUT_MS, 'detector');
    if (!found.length) {
      return evaluateDocumentFace(null, input.width, input.height, 0);
    }
    const best = found.reduce((a, b) =>
      a.detection.box.width * a.detection.box.height >= b.detection.box.width * b.detection.box.height ? a : b);
    const { box } = best.detection;
    return evaluateDocumentFace(
      { box: { x: box.x, y: box.y, width: box.width, height: box.height }, score: best.detection.score, points: best.landmarks.positions },
      input.width,
      input.height,
      meanBrightness(input, box)
    );
  }

  /**
   * 68 landmarks of a face crop (no detection step), in the crop's pixels. Used to follow the face
   * between full detections during the liveness challenges, so short movements (a blink) are not missed.
   */
  async landmarksOfCrop(crop: HTMLCanvasElement): Promise<Point[]> {
    await this.load(['landmarks']);
    const r = await withTimeout(faceapi.detectFaceLandmarks(crop), DETECT_TIMEOUT_MS, 'detector');
    return r.positions.map(p => ({ x: p.x, y: p.y }));
  }

  /** Number of faces in a photo (e.g. the front of the ID must show the holder's photo). */
  async countFaces(dataUrl: string, maxSide = 960, inputSize = 512): Promise<number> {
    await this.load(['detector']);
    const img = await withTimeout(loadImage(dataUrl), DETECT_TIMEOUT_MS, 'image');
    const canvas = downscale(img, maxSide);
    const options = new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.45 });
    const found = await withTimeout(faceapi.detectAllFaces(canvas, options), DETECT_TIMEOUT_MS, 'detector');
    return found.length;
  }

  /** Descriptor of the largest face of a photo, or null when there is no face. */
  /**
   * Descriptor of the largest face of a photo, or null when there is no face. Tries the detector
   * settings in order (input size, minimum score) until a face is found: small or worn photos
   * (the holder's photo on an ID) need a lower score or another scale.
   */
  async descriptor(source: string | HTMLCanvasElement, maxSide = 960, attempts: [number, number][] = [[512, 0.45], [416, 0.3]]): Promise<Float32Array | null> {
    await this.load(['detector', 'landmarks', 'recognition']);
    const img = typeof source === 'string' ? await withTimeout(loadImage(source), DETECT_TIMEOUT_MS, 'image') : source;
    const canvas = downscale(img, maxSide);
    for (const [inputSize, scoreThreshold] of attempts) {
      const options = new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold });
      const results = await withTimeout(
        faceapi.detectAllFaces(canvas, options).withFaceLandmarks().withFaceDescriptors(),
        DETECT_TIMEOUT_MS * 2,
        'detector'
      );
      if (results.length) {
        const largest = results.reduce((a, b) =>
          a.detection.box.width * a.detection.box.height >= b.detection.box.width * b.detection.box.height ? a : b);
        return largest.descriptor;
      }
    }
    return null;
  }

  /**
   * Euclidean distance between the selfie face and the holder's photo on the ID; null when one has no
   * face. When the confirmation screen already located the holder's photo (`idFaceBox`, fractions of the
   * image), the match runs on that region enlarged — far more reliable than searching the whole card.
   */
  async compare(selfie: string, idPhoto: string, idFaceBox?: { x: number; y: number; w: number; h: number } | null): Promise<number | null> {
    const a = await this.descriptor(selfie, 800, [[416, 0.45], [320, 0.3]]);
    if (!a) {
      return null;
    }
    let b: Float32Array | null = null;
    if (idFaceBox) {
      const img = await withTimeout(loadImage(idPhoto), DETECT_TIMEOUT_MS, 'image');
      b = await this.descriptor(cropAround(img, idFaceBox, 2.2, 400), 400, [[320, 0.3], [416, 0.25], [224, 0.2]]);
    }
    if (!b) {
      b = await this.descriptor(idPhoto, 1280, [[608, 0.4], [416, 0.3], [320, 0.25]]);
    }
    return b ? euclidean(a, b) : null;
  }

  private loadScript(): Promise<void> {
    if (!this.script) {
      this.script = loadScript(FACE_API_SRC).then(() => {
        if (typeof faceapi === 'undefined') {
          throw new FaceDetectionError('model');
        }
      }).catch(err => {
        this.script = undefined;
        throw err instanceof FaceDetectionError ? err : new FaceDetectionError('model');
      });
    }
    return this.script;
  }

  private loadNet(net: Net): Promise<void> {
    if (!this.loading.has(net)) {
      const p = this.loadScript()
        .then(() => (faceapi.nets[NETS[net]].isLoaded ? undefined : faceapi.nets[NETS[net]].loadFromUri(MODELS)))
        .catch(err => {
          this.loading.delete(net); // retry next time
          throw err instanceof FaceDetectionError ? err : new FaceDetectionError('model');
        });
      this.loading.set(net, p);
    }
    return this.loading.get(net);
  }
}

/** Square crop around a box (fractions of the image), `factor` times its size, scaled to `size` px. */
function cropAround(img: HTMLImageElement, box: { x: number; y: number; w: number; h: number }, factor: number, size: number): HTMLCanvasElement {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const side = Math.min(Math.max(box.w * W, box.h * H) * factor, W, H);
  const cx = (box.x + box.w / 2) * W;
  const cy = (box.y + box.h / 2) * H;
  const x = Math.max(0, Math.min(W - side, cx - side / 2));
  const y = Math.max(0, Math.min(H - side, cy - side / 2));
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x, y, side, side, 0, 0, size, size);
  }
  return c;
}

/**
 * Mean brightness of a box of a canvas. The box is copied into its own small canvas created for reading
 * (`willReadFrequently`): the source canvas already has a plain 2D context (downscale / document crop),
 * where the flag would be ignored and Chrome warns about slow readbacks.
 */
function meanBrightness(canvas: HTMLCanvasElement, box: { x: number; y: number; width: number; height: number }): number {
  const x = Math.max(0, Math.round(box.x));
  const y = Math.max(0, Math.round(box.y));
  const w = Math.max(1, Math.min(canvas.width - x, Math.round(box.width)));
  const h = Math.max(1, Math.min(canvas.height - y, Math.round(box.height)));
  const patch = document.createElement('canvas');
  patch.width = w;
  patch.height = h;
  const ctx = patch.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return 0;
  }
  ctx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / (data.length / 4);
}

function withTimeout<T>(work: Promise<T>, ms: number, reason: FaceDetectionError['reason']): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new FaceDetectionError('timeout')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer)).catch(err => {
    throw err instanceof FaceDetectionError ? err : new FaceDetectionError(reason);
  });
}
