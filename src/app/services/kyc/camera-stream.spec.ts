/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CameraError, activeCameraCount, openCamera, releaseAllCameras, startVideo } from './camera-stream';

interface FakeStream extends MediaStream {
  stopped: () => boolean;
}

function fakeStream(): FakeStream {
  let stopped = false;
  const track = { stop: () => (stopped = true), kind: 'video' } as unknown as MediaStreamTrack;
  return {
    getTracks: () => [track],
    getVideoTracks: () => [track],
    stopped: () => stopped,
  } as unknown as FakeStream;
}

const later = <T>(ms: number, value: T) => new Promise<T>(resolve => setTimeout(() => resolve(value), ms));
const fail = (name: string) => Promise.reject(Object.assign(new Error(name), { name }));
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('camera-stream', () => {
  let gum: jasmine.Spy;

  beforeEach(() => {
    releaseAllCameras();
    gum = spyOn(navigator.mediaDevices, 'getUserMedia');
  });

  afterEach(() => releaseAllCameras());

  it('opens the camera and tracks the stream until it is released', async () => {
    const s = fakeStream();
    gum.and.returnValue(Promise.resolve(s));
    const got = await openCamera({ video: { facingMode: 'environment' }, timeoutMs: 200 });
    expect(got).toBe(s);
    expect(activeCameraCount()).toBe(1);
    releaseAllCameras();
    expect(s.stopped()).toBeTrue();
    expect(activeCameraCount()).toBe(0);
  });

  it('never waits forever: times out, and a stream that arrives late is stopped at once', async () => {
    const late = fakeStream();
    gum.and.returnValue(later(80, late));
    await expectAsync(openCamera({ video: {}, timeoutMs: 20 })).toBeRejectedWith(new CameraError('timeout'));
    await wait(120);
    expect(late.stopped()).toBeTrue();
    expect(activeCameraCount()).toBe(0);
  });

  it('retries once with the lighter constraints after a timeout', async () => {
    const light = fakeStream();
    gum.and.returnValues(later(200, fakeStream()), Promise.resolve(light));
    const got = await openCamera({ video: { width: { ideal: 2560 } }, fallback: { width: { ideal: 1920 } }, timeoutMs: 20 });
    expect(got).toBe(light);
    expect(gum.calls.count()).toBe(2);
    expect(gum.calls.argsFor(1)[0].video).toEqual({ width: { ideal: 1920 } });
  });

  it('a screen closed while waiting gets nothing, and the camera is given back', async () => {
    const s = fakeStream();
    let closed = false;
    gum.and.returnValue(later(40, s));
    const pending = openCamera({ video: {}, timeoutMs: 500, cancelled: () => closed });
    closed = true;
    await expectAsync(pending).toBeRejectedWith(new CameraError('cancelled'));
    expect(s.stopped()).toBeTrue();
    expect(activeCameraCount()).toBe(0);
  });

  it('releases a camera left open by another screen before opening a new one', async () => {
    const leftover = fakeStream();
    const next = fakeStream();
    gum.and.returnValues(Promise.resolve(leftover), Promise.resolve(next));
    await openCamera({ video: { facingMode: 'user' } });
    await openCamera({ video: { facingMode: 'environment' } });
    expect(leftover.stopped()).toBeTrue();
    expect(next.stopped()).toBeFalse();
    expect(activeCameraCount()).toBe(1);
  });

  it('maps a denied permission and does not retry it', async () => {
    gum.and.returnValue(fail('NotAllowedError'));
    await expectAsync(openCamera({ video: {}, fallback: {} })).toBeRejectedWith(new CameraError('permission'));
    expect(gum.calls.count()).toBe(1);
  });

  it('startVideo waits for the first frame, with a time limit', async () => {
    const video = document.createElement('video');
    spyOn(video, 'play').and.returnValue(new Promise(() => undefined)); // play() that never settles
    await expectAsync(startVideo(video, new MediaStream(), 60)).toBeRejectedWith(new CameraError('timeout'));

    const ready = document.createElement('video');
    spyOn(ready, 'play').and.returnValue(new Promise(() => undefined));
    Object.defineProperty(ready, 'videoWidth', { get: () => 1280 });
    await expectAsync(startVideo(ready, new MediaStream(), 500)).toBeResolved();
  });
});
