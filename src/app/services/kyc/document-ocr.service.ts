/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { TESSERACT_SRC, loadScript } from '@globals/utils/script-loader';
import { type Rect } from './document-detector';
import { type OcrLine } from './document-fields';
import { PSM, type RereadZone, enhanceForOcr } from './ocr-preprocess';
import { OcrError } from './ocr-error';

export { OcrError } from './ocr-error';

/** Minimal typing of the Tesseract.js global (tesseract.min.js) used here. */
interface TesseractBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface TesseractLine {
  text: string;
  confidence: number;
  bbox: TesseractBox;
  words?: { text: string; confidence: number; bbox: TesseractBox }[];
}

interface TesseractWorker {
  recognize(
    image: HTMLCanvasElement | string,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>
  ): Promise<{ data: { blocks?: { paragraphs: { lines: TesseractLine[] }[] }[] | null } }>;
  setParameters?(params: Record<string, string>): Promise<unknown>;
  terminate(): Promise<unknown>;
}

/** How to read an image. */
export interface ReadOptions {
  /** Part of the image to read (fractions); the whole image when absent. */
  area?: Rect;
  /** Tesseract page segmentation mode (PSM.AUTO by default). */
  psm?: string;
  /** Only these characters (coded fields). */
  whitelist?: string;
  /** Scale factor applied to the cropped area; by default the WHOLE image is brought to READ_WIDTH. */
  scale?: number;
}

interface TesseractGlobal {
  createWorker(lang: string, oem: number, options: Record<string, unknown>): Promise<TesseractWorker>;
}

declare const Tesseract: TesseractGlobal | undefined;

const LOAD_TIMEOUT_MS = 60_000;
const RECOGNIZE_TIMEOUT_MS = 45_000;
/** The worker (~40 MB of memory) is closed after this long without use. */
const IDLE_MS = 90_000;
/** Images are read at this width (small text of the INE ≈ 20 px high): larger ones are reduced, smaller ones enlarged. */
const READ_WIDTH = 1400;

/** Spanish LSTM model (copy of @tesseract.js-data/spa 4.0.0_best_int, gzip bytes) in assets/models/tesseract. */
const MODEL_FILE = 'spa.traineddata';

/**
 * The model is reachable and looks like a model (gzip or raw traineddata): fails in about a second with
 * a clear reason instead of letting the worker wait. Only the first bytes are read.
 */
export async function checkModel(url: string): Promise<void> {
  let resp: Response;
  try {
    resp = await fetch(url, { cache: 'no-store' });
  } catch {
    throw new OcrError('model');
  }
  if (!resp.ok || !resp.body) {
    throw new OcrError('model');
  }
  const reader = resp.body.getReader();
  try {
    const { value } = await reader.read();
    // gzip (1F 8B) or a raw traineddata header (entry count, little endian); never an HTML page that a
    // server may answer for a missing file.
    const gzip = !!value && value.length >= 2 && value[0] === 0x1f && value[1] === 0x8b;
    const raw = !!value && value.length >= 4 && value[0] < 0x40 && value[1] === 0 && value[2] === 0 && value[3] === 0;
    if (!gzip && !raw) {
      throw new OcrError('model');
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

/** WebAssembly SIMD support (the same probe as wasm-feature-detect). */
function simdSupported(): boolean {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch {
    return false;
  }
}

/**
 * Offline OCR of the ID document (Tesseract.js, Spanish LSTM model, everything bundled in the app:
 * nothing is sent to third parties). Loaded on demand; every step has a time limit.
 */
@Injectable({ providedIn: 'root' })
export class DocumentOcrService {
  private worker: Promise<TesseractWorker> | null = null;

  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  /** After a failed start with the SIMD core, the plain core is used (some Android WebViews fail with SIMD). */
  private forcePlainCore = false;

  /** Starts loading in the background (errors are kept for the real call). */
  warmUp(): void {
    this.getWorker().catch(() => undefined);
  }

  /**
   * Text lines (top to bottom) with their boxes, in the pixels of the image given. The area read is cropped,
   * scaled and cleaned (brightest channel + contrast stretch: the security background fades, the text stays).
   */
  async read(image: HTMLCanvasElement, options: ReadOptions = {}): Promise<OcrLine[]> {
    const worker = await this.readyWorker();
    const area = options.area ?? { x: 0, y: 0, w: 1, h: 1 };
    const crop = {
      x: Math.round(area.x * image.width),
      y: Math.round(area.y * image.height),
      w: Math.max(1, Math.round(area.w * image.width)),
      h: Math.max(1, Math.round(area.h * image.height)),
    };
    const scale = options.scale ?? READ_WIDTH / image.width;
    return this.recognize(worker, image, crop, scale, options.psm ?? PSM.AUTO, options.whitelist ?? '');
  }

  /** Second, targeted readings of single fields (code lines with a whitelist, blocks): lines in image pixels. */
  async readZones(image: HTMLCanvasElement, zones: (RereadZone & { scale: number })[]): Promise<(OcrLine & { zone: string })[]> {
    const worker = await this.readyWorker();
    const out: (OcrLine & { zone: string })[] = [];
    for (const z of zones) {
      const crop = { x: Math.round(z.rect.x), y: Math.round(z.rect.y), w: Math.round(z.rect.w), h: Math.round(z.rect.h) };
      const lines = await this.recognize(worker, image, crop, z.scale, z.psm, z.whitelist ?? '');
      out.push(...lines.map(l => ({ ...l, zone: z.key })));
    }
    return out;
  }

  private async readyWorker(): Promise<TesseractWorker> {
    let worker: TesseractWorker;
    try {
      worker = await this.getWorker();
    } catch (e) {
      if (this.forcePlainCore || !simdSupported()) {
        throw e;
      }
      this.forcePlainCore = true; // retry once with the plain WebAssembly core
      worker = await this.getWorker();
    }
    return worker;
  }

  private async recognize(
    worker: TesseractWorker, image: HTMLCanvasElement, crop: { x: number; y: number; w: number; h: number },
    scale: number, psm: string, whitelist: string
  ): Promise<OcrLine[]> {
    this.touch();
    const input = prepared(image, crop, scale);
    const factor = 1 / scale;
    try {
      await worker.setParameters?.({
        tessedit_pageseg_mode: psm,
        tessedit_char_whitelist: whitelist,
        // Inverted text does not exist on these documents: skipping that retry saves time on every word.
        tessedit_do_invert: '0',
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });
      const { data } = await withTimeout(worker.recognize(input, {}, { blocks: true, text: false }), RECOGNIZE_TIMEOUT_MS);
      const lines = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines));
      const scale = (b: TesseractBox) => ({
        x0: crop.x + b.x0 * factor, y0: crop.y + b.y0 * factor, x1: crop.x + b.x1 * factor, y1: crop.y + b.y1 * factor,
      });
      return lines
        .map(l => ({
          text: (l.text ?? '').trim(),
          confidence: l.confidence,
          bbox: scale(tightBox(l)),
          words: (l.words ?? []).map(w => ({ text: w.text, confidence: w.confidence, bbox: scale(w.bbox) })),
        }))
        .filter(l => l.text.length > 0);
    } catch (e) {
      if (e instanceof OcrError && e.reason === 'timeout') {
        this.dispose(); // a stuck worker is not reused
      }
      throw e instanceof OcrError ? e : new OcrError('failed');
    } finally {
      this.touch();
    }
  }

  dispose(): void {
    const w = this.worker;
    this.worker = null;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    w?.then(x => x.terminate()).catch(() => undefined);
  }

  private getWorker(): Promise<TesseractWorker> {
    if (!this.worker) {
      const base = new URL('assets/', document.baseURI).href;
      const core = simdSupported() && !this.forcePlainCore ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js';
      const langPath = `${base}models/tesseract`;
      // A failure inside the worker (e.g. a model that cannot be fetched) only rejects one internal job
      // and leaves createWorker pending: the error handler ends the start at once instead.
      let failStart: (e: OcrError) => void = () => undefined;
      const failed = new Promise<never>((_, reject) => {
        failStart = reject;
      });
      this.worker = withTimeout(
        Promise.race([
          checkModel(`${langPath}/${MODEL_FILE}`)
            .then(() => loadScript(TESSERACT_SRC))
            .then(() => {
              if (typeof Tesseract === 'undefined') {
                throw new OcrError('load');
              }
              return Tesseract.createWorker('spa', 1 /* LSTM only */, {
                workerPath: `${base}js/vendor/tesseract/worker.min.js`,
                corePath: `${base}js/vendor/tesseract/core/${core}`,
                langPath,
                // The model is served as «spa.traineddata» (gzip content, no .gz extension: Android's
                // packaging drops «.gz» assets); Tesseract detects the compression by its magic bytes.
                gzip: false,
                cacheMethod: 'none',
                errorHandler: () => failStart(new OcrError('failed')),
              });
            }),
          failed,
        ]),
        LOAD_TIMEOUT_MS
      ).catch(e => {
        this.worker = null; // retry next time
        throw e instanceof OcrError ? e : new OcrError('load');
      });
      this.touch();
    }
    return this.worker;
  }

  private touch(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    this.idleTimer = setTimeout(() => this.dispose(), IDLE_MS);
  }
}

/** Box of the confident words of a line (stray marks at the edges, e.g. from the photo, are left out). */
function tightBox(line: TesseractLine): TesseractBox {
  const good = (line.words ?? []).filter(w => w.confidence >= 60 && /[A-Za-zÑñ0-9]{2,}/.test(w.text));
  if (!good.length) {
    return line.bbox;
  }
  return {
    x0: Math.min(...good.map(w => w.bbox.x0)),
    y0: Math.min(...good.map(w => w.bbox.y0)),
    x1: Math.max(...good.map(w => w.bbox.x1)),
    y1: Math.max(...good.map(w => w.bbox.y1)),
  };
}

/** The area cropped, scaled and cleaned for the OCR (see enhanceForOcr). */
function prepared(src: HTMLCanvasElement, crop: { x: number; y: number; w: number; h: number }, scale: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(crop.w * scale));
  c.height = Math.max(1, Math.round(crop.h * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, c.width, c.height);
    try {
      const img = ctx.getImageData(0, 0, c.width, c.height);
      enhanceForOcr(img.data);
      ctx.putImageData(img, 0, 0);
    } catch {
      // a canvas that cannot be read is sent as it is
    }
  }
  return c;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new OcrError('timeout')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
