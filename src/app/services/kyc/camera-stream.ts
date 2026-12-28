/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Camera access for the KYC screens (document camera, liveness) with the guarantees the WebView does not give:
 *
 * - Never waits forever: `getUserMedia` and the first video frame have time limits. On Android a camera still
 *   held by another screen can leave `getUserMedia` pending with no answer.
 * - Never leaks a camera: a stream that arrives after the screen was closed (or after a newer attempt started)
 *   is stopped at once, and every stream opened here is tracked so the next screen can release a leftover one
 *   before asking for the camera again.
 * - One lighter retry: when the high-resolution request times out or the device refuses it.
 */

export type CameraFailure = 'permission' | 'timeout' | 'busy' | 'unavailable' | 'cancelled';

export class CameraError extends Error {
  constructor(readonly reason: CameraFailure) {
    super(`camera:${reason}`);
    this.name = 'CameraError';
  }
}

export interface OpenCameraOptions {
  /** Preferred constraints, then the lighter fallback (tried once if the first times out or is refused). */
  video: MediaTrackConstraints;
  fallback?: MediaTrackConstraints;
  /** Time limit of each getUserMedia attempt. */
  timeoutMs?: number;
  /** True when the caller no longer wants the camera (screen closed, newer attempt). */
  cancelled?: () => boolean;
}

export const CAMERA_TIMEOUT_MS = 6000;
export const FIRST_FRAME_TIMEOUT_MS = 6000;

/** Streams opened through this module and not stopped yet. */
const active = new Set<MediaStream>();

export function activeCameraCount(): number {
  return active.size;
}

export function stopStream(stream: MediaStream | null | undefined): void {
  if (!stream) {
    return;
  }
  active.delete(stream);
  for (const t of stream.getTracks()) {
    try {
      t.stop();
    } catch {
      // already stopped
    }
  }
}

/** Stops every camera opened here (a screen that went away without releasing it blocks the next one on Android). */
export function releaseAllCameras(): void {
  for (const s of [...active]) {
    stopStream(s);
  }
}

/** Detaches a stream from its video element so the WebView lets the camera go. */
export function detachVideo(video: HTMLVideoElement | null | undefined): void {
  if (!video) {
    return;
  }
  try {
    video.pause();
  } catch {
    // ignore
  }
  video.srcObject = null;
}

function classify(e: unknown): CameraFailure {
  if (e instanceof CameraError) {
    return e.reason;
  }
  const name = (e as DOMException)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'permission';
  }
  if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') {
    return 'busy';
  }
  return 'unavailable';
}

/**
 * getUserMedia with a time limit. A stream that arrives late (after the limit or after `cancelled()`) is stopped
 * as soon as it shows up, so it never stays open in the background.
 */
function requestOnce(video: MediaTrackConstraints, timeoutMs: number, cancelled: () => boolean): Promise<MediaStream> {
  return new Promise<MediaStream>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new CameraError('timeout'));
    }, timeoutMs);
    navigator.mediaDevices.getUserMedia({ video, audio: false }).then(stream => {
      clearTimeout(timer);
      if (settled || cancelled()) {
        stopStream(stream);
        if (!settled) {
          settled = true;
          reject(new CameraError('cancelled'));
        }
        return;
      }
      settled = true;
      active.add(stream);
      resolve(stream);
    }, err => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

/** Opens the camera, releasing any camera left open by another screen first. */
export async function openCamera(options: OpenCameraOptions): Promise<MediaStream> {
  const cancelled = options.cancelled ?? (() => false);
  const timeoutMs = options.timeoutMs ?? CAMERA_TIMEOUT_MS;
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('unavailable');
  }
  releaseAllCameras();
  try {
    return await requestOnce(options.video, timeoutMs, cancelled);
  } catch (e) {
    const reason = classify(e);
    const retry = !!options.fallback && !cancelled()
      && (reason === 'timeout' || reason === 'busy' || (e as DOMException)?.name === 'OverconstrainedError');
    if (!retry) {
      throw new CameraError(cancelled() ? 'cancelled' : reason);
    }
  }
  try {
    return await requestOnce(options.fallback as MediaTrackConstraints, timeoutMs, cancelled);
  } catch (e) {
    throw new CameraError(cancelled() ? 'cancelled' : classify(e));
  }
}

/**
 * Plays the stream in the video element and waits for the first frame (with a time limit). `play()` alone may
 * stay pending on some WebViews when the camera never delivers a frame.
 */
export function startVideo(video: HTMLVideoElement, stream: MediaStream, timeoutMs = FIRST_FRAME_TIMEOUT_MS): Promise<void> {
  video.muted = true;
  video.setAttribute('playsinline', 'true');
  video.srcObject = stream;
  return new Promise<void>((resolve, reject) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) {
        return;
      }
      done = true;
      clearTimeout(timer);
      clearInterval(poll);
      video.removeEventListener('loadeddata', onData);
      if (ok) {
        resolve();
      } else {
        reject(new CameraError('timeout'));
      }
    };
    const onData = () => video.videoWidth > 0 && finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    const poll = setInterval(onData, 150);
    video.addEventListener('loadeddata', onData);
    video.play().catch(() => undefined); // a muted inline video may autoplay; the frame wait decides
    onData();
  });
}

/** Runs `task` when the main thread is idle (after the camera is up), so heavy warm-ups do not slow its start. */
export function whenIdle(task: () => void, timeoutMs = 2500): () => void {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(task, { timeout: timeoutMs });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = setTimeout(task, 600);
  return () => clearTimeout(id);
}
