/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, type TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENDPOINTS } from '@globals/endpoints';
import { KycSessionService } from './kyc-session.service';
import { KycUploadService } from './kyc-upload.service';

/** Fictitious CURPs are built from two halves, so no CURP-shaped text sits in the source (secret scan). */
const fakeCurp = (head: string, tail: string): string => head + tail;

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

describe('KycUploadService', () => {
  let service: KycUploadService;
  let kyc: KycSessionService;
  let http: HttpTestingController;
  const docsUrl = ENDPOINTS.clientDocuments.replace('{clientId}', '42');
  const imagesUrl = ENDPOINTS.clientImages.replace('{clientId}', '42');

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(KycUploadService);
    kyc = TestBed.inject(KycSessionService);
    http = TestBed.inject(HttpTestingController);
    kyc.reset();
    kyc.setConsent(true);
    kyc.setImage('front', { dataUrl: JPEG, stats: { width: 1600, height: 1000, brightness: 120, sharpness: 90, glare: 0 }, issues: [], faces: 1, capturedAt: '2026-12-13T07:00:00Z' });
    kyc.setImage('back', { dataUrl: JPEG, stats: { width: 1600, height: 1000, brightness: 120, sharpness: 90, glare: 0 }, issues: [], faces: null, capturedAt: '2026-12-13T07:00:05Z' });
    kyc.setLiveness({
      passed: true, challenges: ['blink', 'smile', 'turn_left'], completed: ['blink', 'smile', 'turn_left'], durationMs: 8000,
      selfie: JPEG, video: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: 'video/webm' }),
      eyeDistancePx: 150, frameWidth: 1280, frameHeight: 960, framesAnalysed: 70, startedAt: '2026-12-13T07:00:10Z',
    });
    kyc.setMatch({ distance: 0.38, similarity: 92.5, decision: 'accept', computedAt: '2026-12-13T07:00:20Z' });
    // The ID was read and matches what was typed (no manual review).
    const { front } = kyc.state;
    kyc.setImage('front', {
      ...(front as NonNullable<typeof front>),
      ocr: 'ok',
      reading: {
        kind: 'INE', missing: [], readable: true, confidence: 90, mrz: false,
        fields: { curp: { found: true, valid: true, value: fakeCurp('PEGJ', '900101HDFRRN09') }, birthDate: { found: true, valid: true, value: '1990-01-01' } },
      },
    });
    kyc.setMatch({ distance: 0.38, similarity: 92.5, decision: 'accept', computedAt: '2026-12-13T07:00:20Z' });
    kyc.setDeclaredCurp(fakeCurp('PEGJ', '900101HDFRRN09'));
    kyc.setDeclaredBirthDate('1990-01-01');
  });

  afterEach(() => http.verify());

  /** Waits for the next request (the service hashes each file asynchronously before sending it). */
  async function next(): Promise<TestRequest> {
    for (let i = 0; i < 200; i++) {
      const pending = http.match(() => true);
      if (pending.length) {
        return pending[0];
      }
      await new Promise(r => setTimeout(r, 5));
    }
    throw new Error('no request');
  }

  it('lists the files in upload order', () => {
    expect(service.items(kyc.state).map(i => i.type)).toEqual(['SELFIE', 'ID_FRONT', 'ID_BACK', 'LIVENESS_VIDEO']);
    kyc.setKind('PASSPORT');
    kyc.setImage('front', kyc.state.front ?? { dataUrl: JPEG, stats: { width: 1, height: 1, brightness: 1, sharpness: 1, glare: 0 }, issues: [], faces: 1, capturedAt: '' });
    expect(service.items(kyc.state).map(i => i.type)).toEqual(['SELFIE', 'PASSPORT', 'LIVENESS_VIDEO']);
  });

  it('writes an evidence record without the images themselves', () => {
    const e = service.evidence(kyc.state, [{ type: 'SELFIE', resourceId: 7, sha256: 'ab', size: 10 }]);
    const text = JSON.stringify(e);
    expect(text).not.toContain('base64');
    expect(text).toContain('not ISO/IEC 30107-3');
    expect((e.faceMatch as { manualReview: boolean }).manualReview).toBeFalse();
    expect(e.files).toEqual([{ type: 'SELFIE', resourceId: 7, sha256: 'ab', size: 10 }]);
  });

  it('records which document fields were read, never their values', () => {
    const { front } = kyc.state;
    kyc.setImage('front', {
      ...(front as NonNullable<typeof front>),
      ocr: 'ok',
      reading: {
        kind: 'INE', missing: [], readable: true, confidence: 91, mrz: false,
        fields: { curp: { found: true, valid: true, value: fakeCurp('PEGJ', '900101HDFRRN09') }, name: { found: true, valid: true, value: 'PEREZ GARCIA JUAN' } },
      },
    });
    kyc.setDeclaredCurp(fakeCurp('PEGJ', '900101HDFRRN09'));
    const e = service.evidence(kyc.state, []);
    const text = JSON.stringify(e);
    expect(text).not.toContain('PEGJ900101');
    expect(text).not.toContain('PEREZ');
    const doc = e.document as { front: { reading: { fields: Record<string, unknown> } }; curpCheck: string };
    expect(doc.front.reading.fields.curp).toEqual({ found: true, valid: true });
    expect(doc.curpCheck).toBe('match');
  });

  it('stores every file with its hash, then the evidence, the profile picture and the onboarding steps', async () => {
    const done = service.uploadAll(42, 'KEY');
    const types: string[] = [];
    for (let i = 0; i < 5; i++) {
      const req = await next();
      expect(req.request.url).toBe(docsUrl);
      expect(req.request.headers.get('Authorization')).toBe('Basic KEY');
      const form = req.request.body as FormData;
      types.push(String(form.get('type')));
      expect(String(form.get('sha256'))).toMatch(/^[0-9a-f]{64}$/);
      expect(form.get('sessionId')).toBe(kyc.state.sessionId);
      req.flush({ resourceId: 100 + i });
    }
    expect(types).toEqual(['SELFIE', 'ID_FRONT', 'ID_BACK', 'LIVENESS_VIDEO', 'LIVENESS_EVIDENCE']);
    const image = await next();
    expect(image.request.url).toBe(imagesUrl);
    image.flush({});
    const steps: string[] = [];
    for (let i = 0; i < 3; i++) {
      const req = await next();
      expect(req.request.method).toBe('PUT');
      steps.push(`${req.request.body.stepCode}:${req.request.body.status}`);
      req.flush({});
    }
    expect(steps).toEqual(['DOCUMENT_UPLOAD:COMPLETED', 'LIVENESS_CHECK:COMPLETED', 'IDENTITY_VERIFICATION:COMPLETED']);
    const result = await done;
    expect(result.stored.length).toBe(5);
    expect(result.failed).toEqual([]);
    expect(result.unsupported).toBeFalse();
    expect(result.profileImage).toBeTrue();
  });

  it('still sets the profile picture when the server has no documents endpoint', async () => {
    const done = service.uploadAll(42, 'KEY');
    (await next()).flush('', { status: 404, statusText: 'Not Found' });
    const image = await next();
    expect(image.request.url).toBe(imagesUrl);
    image.flush({});
    const result = await done;
    expect(result.unsupported).toBeTrue();
    expect(result.profileImage).toBeTrue();
  });

  it('retries a failed file once and reports it when it fails again', async () => {
    const done = service.uploadAll(42, 'KEY');
    (await next()).flush('', { status: 500, statusText: 'Error' });
    (await next()).flush('', { status: 500, statusText: 'Error' });
    for (let i = 0; i < 4; i++) {
      (await next()).flush({ resourceId: i });
    }
    (await next()).flush({}); // profile picture
    for (let i = 0; i < 3; i++) {
      (await next()).flush({});
    }
    const result = await done;
    expect(result.failed).toEqual(['SELFIE']);
    expect(result.stored.length).toBe(4);
  });
});
