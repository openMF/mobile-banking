/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** OCR could not run: the library did not load, the language model is missing, it took too long, or it failed. */
export class OcrError extends Error {
  constructor(readonly reason: 'load' | 'model' | 'timeout' | 'failed') {
    super(`OCR ${reason}`);
    this.name = 'OcrError';
  }
}
