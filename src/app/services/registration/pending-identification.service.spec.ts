/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ToastController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { KycSessionService } from '@services/kyc/kyc-session.service';
import { KycUploadService } from '@services/kyc/kyc-upload.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { CompanyDocumentsService } from './company-documents.service';
import { readFiles } from './pending-files.store';
import {
  ID_FILE_WARNING, PENDING_IDENTIFICATION_KEY, PENDING_IDENTIFICATION_MAX_AGE_MS, type PendingIdentification,
  PendingIdentificationService,
} from './pending-identification.service';

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const USER = '5500000001';
const STATS = { width: 1600, height: 1000, brightness: 120, sharpness: 90, glare: 0 };

describe('PendingIdentificationService', () => {
  let service: PendingIdentificationService;
  let kyc: KycSessionService;
  let store: SecureStoreService;
  let companyDocs: CompanyDocumentsService;
  let upload: jasmine.SpyObj<KycUploadService>;
  let toasts: string[];

  beforeEach(async () => {
    upload = jasmine.createSpyObj<KycUploadService>('KycUploadService', ['uploadAll', 'uploadDocuments']);
    upload.uploadAll.and.resolveTo({ stored: [{ type: 'SELFIE', resourceId: 1, sha256: '', size: 1 }], failed: [], unsupported: false, profileImage: true });
    upload.uploadDocuments.and.resolveTo({ stored: [], failed: [], unsupported: false });
    toasts = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: KycUploadService, useValue: upload },
        { provide: TranslateService, useValue: { get: (key: string) => of(key) } },
        { provide: ToastController, useValue: { create: async (o: { message: string }) => { toasts.push(o.message); return { present: async () => undefined }; } } },
      ],
    });
    service = TestBed.inject(PendingIdentificationService);
    kyc = TestBed.inject(KycSessionService);
    store = TestBed.inject(SecureStoreService);
    companyDocs = TestBed.inject(CompanyDocumentsService);
    await service.remove();
    capture();
  });

  afterEach(() => service.remove());

  function capture(): void {
    kyc.reset();
    kyc.setConsent(true);
    kyc.setImage('front', { dataUrl: JPEG, stats: STATS, issues: [], faces: 1, capturedAt: '2026-12-25T07:00:00Z' });
    kyc.setLiveness({
      passed: true, challenges: ['blink'], completed: ['blink'], durationMs: 8000, selfie: JPEG,
      video: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/webm' }),
      eyeDistancePx: 150, frameWidth: 1280, frameHeight: 960, framesAnalysed: 70, startedAt: '2026-12-25T07:00:10Z',
    });
    kyc.setMatch({ distance: 0.38, similarity: 92.5, decision: 'accept', computedAt: '2026-12-25T07:00:20Z' });
  }

  async function signIn(username = USER): Promise<void> {
    await store.set('login-info', { username, clients: [42] });
    await store.set('token', 'session-token');
    await service.sendAfterSignIn();
  }

  it('sends the files at the first sign-in after the app forgot them, and deletes the copy', async () => {
    const before = kyc.state;
    expect(await service.save(USER, false)).toBeTrue();
    kyc.reset(); // back to «Registrarme», or the app was closed
    let sent = kyc.state;
    let video: number[] = [];
    upload.uploadAll.and.callFake(async () => {
      sent = kyc.state;
      video = [...new Uint8Array(await (sent.liveness?.video as Blob).arrayBuffer())];
      return { stored: [{ type: 'SELFIE', resourceId: 1, sha256: '', size: 1 }], failed: [], unsupported: false, profileImage: true };
    });

    await signIn();

    expect(upload.uploadAll).toHaveBeenCalledOnceWith(42, 'session-token', undefined, { profilePicture: true });
    expect(sent.sessionId).toBe(before.sessionId);
    expect(sent.front).toEqual(before.front);
    expect(sent.liveness?.video?.type).toBe('video/webm');
    expect(video).toEqual([1, 2, 3, 4]);
    expect(toasts).toEqual(['We saved your identification file.']);
    expect(await service.find()).toBeNull();
    expect(await readFiles()).toEqual([]);
    expect(kyc.state.front).toBeNull();
  });

  it('keeps only encrypted data on the phone', async () => {
    await service.save(USER, false);
    const files = await readFiles();
    expect(files.map(f => f.name).sort()).toEqual(['manifest', 'video']);
    const text = files.map(f => new TextDecoder().decode(f.data)).join('');
    expect(text).not.toContain('image/jpeg');
    expect(text).not.toContain('sessionId');
  });

  it('keeps the documents of a company and does not use the selfie as its picture', async () => {
    companyDocs.set('PROOF_OF_ADDRESS', new Blob(['deed'], { type: 'application/pdf' }), 'proof.pdf');
    await service.save(USER, true);
    companyDocs.reset();
    await signIn();
    expect(upload.uploadAll.calls.mostRecent().args[3]).toEqual({ profilePicture: false });
    const [, , items] = upload.uploadDocuments.calls.mostRecent().args;
    expect(items.map(i => [i.type, i.fileName, i.blob.size, i.blob.type])).toEqual([['PROOF_OF_ADDRESS', 'proof.pdf', 4, 'application/pdf']]);
  });

  it('does not send them with the session of another user', async () => {
    await service.save(USER, false);
    await signIn('5500000002');
    expect(upload.uploadAll).not.toHaveBeenCalled();
    expect(await service.find(USER)).not.toBeNull();
  });

  it('tries again at the next sign-in when nothing could be sent', async () => {
    await service.save(USER, false);
    upload.uploadAll.and.resolveTo({ stored: [], failed: ['SELFIE'], unsupported: false, profileImage: false });
    await signIn();
    expect(toasts).toEqual([]);
    expect(await service.find(USER)).not.toBeNull();
  });

  it('tells the person when a file was refused, and deletes the copy', async () => {
    await service.save(USER, false);
    upload.uploadAll.and.resolveTo({ stored: [{ type: 'SELFIE', resourceId: 1, sha256: '', size: 1 }], failed: ['LIVENESS_VIDEO'], unsupported: false, profileImage: true });
    await signIn();
    expect(toasts).toEqual([ID_FILE_WARNING]);
    expect(await service.find()).toBeNull();
  });

  it('deletes them after 7 days', async () => {
    await service.save(USER, false);
    const { createdAt } = await store.get<PendingIdentification>(PENDING_IDENTIFICATION_KEY) as PendingIdentification;
    expect(await service.find(USER, Date.parse(createdAt) + PENDING_IDENTIFICATION_MAX_AGE_MS - 1)).not.toBeNull();
    expect(await service.find(USER, Date.parse(createdAt) + PENDING_IDENTIFICATION_MAX_AGE_MS)).toBeNull();
    expect(await readFiles()).toEqual([]);
  });

  it('keeps nothing when the identity check is not complete', async () => {
    kyc.reset();
    expect(await service.save(USER, false)).toBeFalse();
    expect(await readFiles()).toEqual([]);
  });
});
