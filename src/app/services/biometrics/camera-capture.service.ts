/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { Camera, CameraDirection, CameraResultType, CameraSource } from '@capacitor/camera';

/** Result of asking the device camera for a photo. */
export type CaptureResult =
  | { status: 'ok'; dataUrl: string }
  | { status: 'cancelled' }
  | { status: 'error'; reason: 'permission' | 'unknown' };

export interface CaptureOptions {
  /** Front (selfie) or rear (documents) camera, where the platform lets the app choose. */
  direction: 'front' | 'rear';
  /** Longest side of the returned photo. */
  maxSide: number;
  /** JPEG quality 0–100. */
  quality: number;
}

/** Still photos from the device camera (ID documents). The liveness check uses the live camera instead. */
@Injectable({ providedIn: 'root' })
export class CameraCaptureService {
  async capture(options: CaptureOptions): Promise<CaptureResult> {
    try {
      const photo = await Camera.getPhoto({
        source: CameraSource.Camera,
        direction: options.direction === 'front' ? CameraDirection.Front : CameraDirection.Rear,
        resultType: CameraResultType.Base64,
        quality: options.quality,
        width: options.maxSide,
        height: options.maxSide,
        correctOrientation: true,
        allowEditing: false,
        saveToGallery: false,
      });
      if (!photo?.base64String) {
        return { status: 'error', reason: 'unknown' };
      }
      const format = (photo.format || 'jpeg').toLowerCase();
      return { status: 'ok', dataUrl: `data:image/${format === 'jpg' ? 'jpeg' : format};base64,${photo.base64String}` };
    } catch (e) {
      const message = String((e as Error)?.message || e).toLowerCase();
      if (message.includes('cancel')) {
        return { status: 'cancelled' };
      }
      if (message.includes('permission') || message.includes('denied')) {
        return { status: 'error', reason: 'permission' };
      }
      return { status: 'error', reason: 'unknown' };
    }
  }
}
