/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Why a detection did not produce a face count. */
export class FaceDetectionError extends Error {
  constructor(public readonly reason: 'unavailable' | 'model' | 'image' | 'timeout' | 'detector') {
    super(`face detection failed: ${reason}`);
  }
}
