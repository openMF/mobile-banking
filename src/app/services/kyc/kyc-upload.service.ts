/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpBackend, HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env';
import { ENDPOINTS } from '@globals/endpoints';
import { APP_VERSION } from '@globals/constants/app-info';
import { LIVENESS } from '@services/biometrics/liveness-math';
import { type CapturedImage, KycSessionService, type KycState } from './kyc-session.service';
import { dataUrlToBlob, sha256Hex } from './media-utils';

/** Types accepted by the plugin's /self/clients/{id}/documents (KycDocumentType). */
export type KycDocumentType = 'SELFIE' | 'ID_FRONT' | 'ID_BACK' | 'PASSPORT' | 'LIVENESS_VIDEO' | 'LIVENESS_EVIDENCE'
  | 'PROOF_OF_ADDRESS' | 'INCORPORATION_DEED';

export interface StoredKycDocument {
  type: KycDocumentType;
  resourceId: number | null;
  sha256: string;
  size: number;
}

export interface KycUploadResult {
  /** Files stored as Fineract client documents. */
  stored: StoredKycDocument[];
  /** Files that could not be stored (after one retry). */
  failed: KycDocumentType[];
  /** The server does not have the KYC documents endpoint yet (older plugin). */
  unsupported: boolean;
  /** The selfie was also set as the client's profile picture. */
  profileImage: boolean;
}

export interface UploadItem {
  type: KycDocumentType;
  blob: Blob;
  fileName: string;
}

/**
 * Stores the identification file of a new client in Apache Fineract, right after the user is created:
 * selfie, ID document images, liveness video and a JSON evidence record (hashes, scores, challenges,
 * consent, device). Each file carries its SHA-256, which the server recomputes. Then it marks the
 * onboarding steps and clears the in-memory session.
 */
@Injectable({ providedIn: 'root' })
export class KycUploadService {
  private readonly http = new HttpClient(inject(HttpBackend));

  private readonly session = inject(KycSessionService);

  /**
   * @param options.profilePicture set the selfie as the client's picture (default true; false for a company,
   *   whose selfie is the legal representative's).
   */
  async uploadAll(clientId: number | string, authKey: string, onProgress?: (done: number, total: number) => void,
    options: { profilePicture?: boolean } = {}): Promise<KycUploadResult> {
    const { state } = this.session;
    const headers = new HttpHeaders({
      'Fineract-Platform-TenantId': environment.TENANT_ID,
      Authorization: `Basic ${authKey}`,
    });
    const items = this.items(state);
    const total = items.length + 2; // + evidence + profile picture
    const result: KycUploadResult = { stored: [], failed: [], unsupported: false, profileImage: false };
    let done = 0;
    const tick = () => onProgress?.(++done, total);

    for (const item of items) {
      const outcome = await this.send(clientId, item, state.sessionId, headers);
      if (outcome === 'unsupported') {
        result.unsupported = true;
        break;
      }
      if (outcome) {
        result.stored.push(outcome);
      } else {
        result.failed.push(item.type);
      }
      tick();
    }

    if (!result.unsupported) {
      const evidence = new Blob([JSON.stringify(this.evidence(state, result.stored), null, 2)], { type: 'application/json' });
      const outcome = await this.send(clientId, { type: 'LIVENESS_EVIDENCE', blob: evidence, fileName: 'evidence.json' }, state.sessionId, headers);
      if (outcome && outcome !== 'unsupported') {
        result.stored.push(outcome);
      } else {
        result.failed.push('LIVENESS_EVIDENCE');
      }
    }
    tick();

    result.profileImage = options.profilePicture === false ? false : await this.setProfilePicture(clientId, state, headers);
    tick();

    if (!result.unsupported) {
      await this.markOnboarding(state, result, headers);
    }
    return result;
  }

  /**
   * Extra documents of the client (e.g. a company's acta constitutiva and proof of address), with the same
   * SHA-256 check and retry as the identity files.
   */
  async uploadDocuments(clientId: number | string, authKey: string, items: UploadItem[]): Promise<Pick<KycUploadResult, 'stored' | 'failed' | 'unsupported'>> {
    const headers = new HttpHeaders({
      'Fineract-Platform-TenantId': environment.TENANT_ID,
      Authorization: `Basic ${authKey}`,
    });
    const result: Pick<KycUploadResult, 'stored' | 'failed' | 'unsupported'> = { stored: [], failed: [], unsupported: false };
    for (const item of items) {
      const outcome = await this.send(clientId, item, this.session.state.sessionId, headers);
      if (outcome === 'unsupported') {
        result.unsupported = true;
        break;
      }
      if (outcome) {
        result.stored.push(outcome);
      } else {
        result.failed.push(item.type);
      }
    }
    return result;
  }

  /** Files of the session, in upload order. */
  items(state: KycState): UploadItem[] {
    const items: UploadItem[] = [];
    if (state.liveness?.selfie) {
      items.push({ type: 'SELFIE', blob: dataUrlToBlob(state.liveness.selfie), fileName: 'selfie.jpg' });
    }
    if (state.front) {
      items.push({ type: state.kind === 'PASSPORT' ? 'PASSPORT' : 'ID_FRONT', blob: dataUrlToBlob(state.front.dataUrl), fileName: 'id-front.jpg' });
    }
    if (state.kind === 'INE' && state.back) {
      items.push({ type: 'ID_BACK', blob: dataUrlToBlob(state.back.dataUrl), fileName: 'id-back.jpg' });
    }
    if (state.liveness?.video && state.liveness.video.size > 0) {
      const ext = state.liveness.video.type.includes('mp4') ? 'mp4' : 'webm';
      items.push({ type: 'LIVENESS_VIDEO', blob: state.liveness.video, fileName: `liveness.${ext}` });
    }
    return items;
  }

  /** Evidence record (stored as LIVENESS_EVIDENCE): what was checked, with which result and how. */
  evidence(state: KycState, stored: StoredKycDocument[]): Record<string, unknown> {
    const l = state.liveness;
    return {
      sessionId: state.sessionId,
      createdAt: new Date().toISOString(),
      app: { version: APP_VERSION, platform: 'android-webview' },
      consent: state.consent,
      document: {
        kind: state.kind,
        front: state.front && this.documentEvidence(state.front),
        back: state.back && this.documentEvidence(state.back),
        backProvided: state.kind === 'INE' ? !!state.back : null,
        curpCheck: this.session.curpCheck,
        birthDateCheck: this.session.birthDateCheck,
      },
      liveness: l && {
        type: 'active',
        method: 'challenge-response, on-device (face-api tinyFaceDetector + faceLandmark68; blink by eye-pixel openness + EAR)',
        certification: 'none (not ISO/IEC 30107-3 / iBeta certified)',
        passed: l.passed,
        challenges: l.challenges,
        completed: l.completed,
        failedChallenge: l.failedChallenge ?? null,
        durationMs: l.durationMs,
        eyeDistancePx: l.eyeDistancePx,
        frame: { width: l.frameWidth, height: l.frameHeight },
        framesAnalysed: l.framesAnalysed,
        attempts: state.livenessAttempts,
        startedAt: l.startedAt,
        thresholds: LIVENESS,
        videoRecorded: !!l.video,
      },
      faceMatch: state.match && {
        method: 'face-api faceRecognitionNet (128-d), on-device, indicative',
        calibration: 'provisional distance→% mapping; final decision belongs to the backend / certified engine',
        ...state.match,
        attempts: state.matchAttempts,
        manualReview: state.match.decision !== 'accept',
      },
      manualReview: this.session.needsManualReview,
      files: stored.map(s => ({ type: s.type, resourceId: s.resourceId, sha256: s.sha256, size: s.size })),
    };
  }

  /** What was checked on one side of the document: only flags and metrics, never the text read. */
  private documentEvidence(img: CapturedImage): Record<string, unknown> {
    const r = img.reading;
    return {
      capturedAt: img.capturedAt,
      faces: img.faces,
      ...img.stats,
      capture: img.capture ?? null,
      ocr: img.ocr ?? null,
      ocrError: img.ocrError ?? null,
      reading: r && {
        engine: 'tesseract.js 7 (spa, LSTM), on-device',
        readable: r.readable,
        confidence: r.confidence,
        mrz: r.mrz,
        missing: r.missing,
        fields: Object.fromEntries(Object.entries(r.fields).map(([k, f]) => [k, { found: f?.found ?? false, valid: f?.valid ?? false }])),
      },
      faceCheck: img.faceCheck && { found: img.faceCheck.found, clear: img.faceCheck.clear, issues: img.faceCheck.issues, score: img.faceCheck.score },
      acceptedIncomplete: !!img.acceptedIncomplete,
    };
  }

  /** One file; returns the stored document, null on failure, or 'unsupported' when the endpoint is missing. */
  private async send(clientId: number | string, item: UploadItem, sessionId: string, headers: HttpHeaders): Promise<StoredKycDocument | null | 'unsupported'> {
    const sha256 = await sha256Hex(item.blob);
    const url = ENDPOINTS.clientDocuments.replace('{clientId}', String(clientId));
    for (let attempt = 0; attempt < 2; attempt++) {
      const form = new FormData();
      form.append('file', item.blob, item.fileName);
      form.append('type', item.type);
      form.append('sha256', sha256);
      form.append('sessionId', sessionId);
      try {
        const res = await firstValueFrom(this.http.post<{ resourceId?: number }>(url, form, { headers }));
        return { type: item.type, resourceId: res?.resourceId ?? null, sha256, size: item.blob.size };
      } catch (e) {
        const status = (e as HttpErrorResponse)?.status;
        if (status === 404 || status === 405 || status === 501) {
          return 'unsupported';
        }
        if (status === 400 || status === 403) {
          return null; // invalid file or no permission: retrying will not help
        }
      }
    }
    return null;
  }

  /** The selfie as profile picture (existing /images endpoint, as before). */
  private async setProfilePicture(clientId: number | string, state: KycState, headers: HttpHeaders): Promise<boolean> {
    if (!state.liveness?.selfie) {
      return false;
    }
    const form = new FormData();
    form.append('file', dataUrlToBlob(state.liveness.selfie), 'selfie.jpg');
    try {
      await firstValueFrom(this.http.post(ENDPOINTS.clientImages.replace('{clientId}', String(clientId)), form, { headers }));
      return true;
    } catch {
      return false;
    }
  }

  /** Best effort: onboarding steps may not exist for this tenant/user. */
  private async markOnboarding(state: KycState, result: KycUploadResult, headers: HttpHeaders): Promise<void> {
    const ids = (types: KycDocumentType[]) => result.stored.filter(s => types.includes(s.type)).map(s => s.resourceId);
    const steps = [
      { stepCode: 'DOCUMENT_UPLOAD', ok: ids(['ID_FRONT', 'ID_BACK', 'PASSPORT']).length > 0, meta: { documentType: state.kind, documentIds: ids(['ID_FRONT', 'ID_BACK', 'PASSPORT']) } },
      { stepCode: 'LIVENESS_CHECK', ok: !!state.liveness?.passed && ids(['SELFIE']).length > 0, meta: { type: 'active', challenges: state.liveness?.completed, documentIds: ids(['SELFIE', 'LIVENESS_VIDEO', 'LIVENESS_EVIDENCE']) } },
      {
        stepCode: 'IDENTITY_VERIFICATION',
        ok: state.match?.decision === 'accept' && !this.session.needsManualReview,
        meta: {
          similarity: state.match?.similarity,
          decision: state.match?.decision,
          documentRead: state.front?.ocr ?? null,
          curpCheck: this.session.curpCheck,
          birthDateCheck: this.session.birthDateCheck,
          manualReview: this.session.needsManualReview,
        },
      },
    ];
    const json = headers.set('Content-Type', 'application/json');
    for (const step of steps) {
      const body = { stepCode: step.stepCode, status: step.ok ? 'COMPLETED' : 'IN_PROGRESS', metadataJson: JSON.stringify({ sessionId: state.sessionId, ...step.meta }) };
      try {
        await firstValueFrom(this.http.put(ENDPOINTS.onboardingSteps, body, { headers: json }));
      } catch {
        // not configured for this tenant: ignore
      }
    }
  }
}
