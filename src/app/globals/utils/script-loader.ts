/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Loads a classic <script> on demand (once), instead of at app start from index.html.
 * Used for large libraries only some screens need: face-api (registration identity check,
 * @vladmandic/face-api with TensorFlow.js, ~1.3 MB), Tesseract.js (OCR of the ID document; its worker,
 * WASM core and Spanish model are loaded by the library itself from assets/js/vendor/tesseract and
 * assets/models/tesseract) and dom-to-image (receipt / payment-order images).
 */
const loading = new Map<string, Promise<void>>();

export function loadScript(src: string): Promise<void> {
  if (!loading.has(src)) {
    const promise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loading.delete(src); // allow a retry
        script.remove();
        reject(new Error(`Could not load ${src}`));
      };
      document.head.appendChild(script);
    });
    loading.set(src, promise);
  }
  return loading.get(src);
}

export const FACE_API_SRC = 'assets/js/vendor/face-api.js';
export const TESSERACT_SRC = 'assets/js/vendor/tesseract/tesseract.min.js';
export const DOM_TO_IMAGE_SRC = 'assets/js/dom-to-image.min.js';
