/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { type Challenge, type MatchDecision } from '@services/biometrics/liveness-math';
import { type DocumentFaceCheck } from './document-face';
import { curpBirthDate, normalizeDate } from '@globals/utils/curp';
import { type DocumentReading, curpCheckDigit, normalize, sameCurp } from './document-fields';
import { type ImageStats, type QualityIssue } from './image-quality';
import { newSessionId } from './media-utils';

export type IdDocumentKind = 'INE' | 'PASSPORT';
export type IdSide = 'front' | 'back';

/** Version of the biometric data consent text shown to the user (stored with the evidence). */
export const BIOMETRIC_CONSENT_VERSION = '2026-12-25';

/** Face match attempts allowed before the onboarding continues as «manual review». */
export const MAX_MATCH_ATTEMPTS = 3;

export interface CapturedImage {
  dataUrl: string;
  stats: ImageStats;
  issues: QualityIssue[];
  /** Faces found (front of INE / passport must show the holder's photo); null = not checked. */
  faces: number | null;
  capturedAt: string;
  /** How the photo was taken (in-app document camera) and its live checks at that moment. */
  capture?: CaptureInfo;
  /** OCR of the key fields (front only); values stay in memory, only flags are uploaded. */
  reading?: DocumentReading | null;
  /** ok = every required field read · incomplete = some missing · unavailable = OCR could not run · skipped = not needed (back). */
  ocr?: 'ok' | 'incomplete' | 'unavailable' | 'skipped';
  /** Why the OCR could not run (load / timeout / failed), for support; no personal data. */
  ocrError?: string | null;
  /** Quality of the holder's photo on the document (front only). */
  faceCheck?: DocumentFaceCheck | null;
  /** The user continued with fields not read after the allowed retries (manual review). */
  acceptedIncomplete?: boolean;
}

export interface CaptureInfo {
  source: 'document-camera' | 'system-camera';
  mode: 'auto' | 'manual' | 'photo';
  sharpness: number | null;
  brightness: number | null;
  glare: number | null;
  fillRatio: number | null;
  rotationDeg: number | null;
  frameWidth: number;
  frameHeight: number;
  attempt: number;
}

export interface LivenessResult {
  passed: boolean;
  challenges: Challenge[];
  completed: Challenge[];
  failedChallenge?: Challenge;
  durationMs: number;
  /** Best frontal frame (JPEG data URL): the selfie. */
  selfie: string | null;
  video: Blob | null;
  /** Eye distance in pixels of the camera frame (Anexo 71 quality: ≥ 90 px recommended). */
  eyeDistancePx: number;
  frameWidth: number;
  frameHeight: number;
  framesAnalysed: number;
  startedAt: string;
}

export interface FaceMatchResult {
  /** Descriptor distance (lower = more alike); null when a face was missing. */
  distance: number | null;
  /** Indicative similarity 0–100 (provisional calibration, see liveness-math). */
  similarity: number;
  decision: MatchDecision | 'no-face';
  computedAt: string;
}

export interface KycState {
  sessionId: string;
  consent: { accepted: boolean; version: string; at: string | null };
  kind: IdDocumentKind;
  front: CapturedImage | null;
  back: CapturedImage | null;
  liveness: LivenessResult | null;
  livenessAttempts: number;
  match: FaceMatchResult | null;
  matchAttempts: number;
  /** CURP typed in the registration form (compared with the one read on the INE; never uploaded). */
  declaredCurp: string | null;
  /** Date of birth typed in the form, yyyy-mm-dd (compared with the document; never uploaded). */
  declaredBirthDate: string | null;
}

export type DataCheck = 'match' | 'mismatch' | 'unknown';

const fresh = (): KycState => ({
  sessionId: newSessionId(),
  consent: { accepted: false, version: BIOMETRIC_CONSENT_VERSION, at: null },
  kind: 'INE',
  front: null,
  back: null,
  liveness: null,
  livenessAttempts: 0,
  match: null,
  matchAttempts: 0,
  declaredCurp: null,
  declaredBirthDate: null,
});

/**
 * Remote identification (KYC) of one registration, kept ONLY in memory: consent, ID document photos,
 * liveness result (selfie + video) and face match. It is uploaded to Fineract right after the user is
 * activated (KycUploadService) and then cleared. Until then PendingIdentificationService keeps an
 * encrypted copy on the device.
 */
@Injectable({ providedIn: 'root' })
export class KycSessionService {
  private readonly state$ = new BehaviorSubject<KycState>(fresh());

  readonly changes = this.state$.asObservable();

  get state(): KycState {
    return this.state$.value;
  }

  setConsent(accepted: boolean): void {
    this.patch({ consent: { accepted, version: BIOMETRIC_CONSENT_VERSION, at: accepted ? new Date().toISOString() : null } });
  }

  setKind(kind: IdDocumentKind): void {
    if (kind !== this.state.kind) {
      this.patch({ kind, front: null, back: null, match: null });
    }
  }

  setImage(side: IdSide, image: CapturedImage | null): void {
    this.patch(side === 'front' ? { front: image, match: null } : { back: image });
  }

  setDeclaredCurp(curp: string | null): void {
    const value = (curp ?? '').trim().toUpperCase() || null;
    if (value !== this.state.declaredCurp) {
      this.patch({ declaredCurp: value });
    }
  }

  setDeclaredBirthDate(date: string | null): void {
    const value = normalizeDate(date);
    if (value !== this.state.declaredBirthDate) {
      this.patch({ declaredBirthDate: value });
    }
  }

  /**
   * CURP read on the document vs the one typed. «mismatch» only when it is clearly another CURP: with a
   * valid check digit any difference beyond the usual OCR confusions counts; without it (the OCR may have
   * misread a letter) more than one different character. Unknown when either is missing.
   */
  get curpCheck(): DataCheck {
    const read = this.state.front?.reading?.fields.curp;
    const declared = this.state.declaredCurp;
    if (!read?.found || !read.value || !declared || declared.length !== 18) {
      return 'unknown';
    }
    if (sameCurp(read.value, declared)) {
      return 'match';
    }
    const trusted = curpCheckDigit(read.value.slice(0, 17)) === read.value[17];
    return trusted || differences(read.value, declared) > 1 ? 'mismatch' : 'match';
  }

  /**
   * Date of birth on the document (printed date, passport MRZ, or the date inside the CURP read) vs the
   * date typed. Unknown when either is missing.
   */
  get birthDateCheck(): DataCheck {
    const declared = this.state.declaredBirthDate;
    const fields = this.state.front?.reading?.fields;
    if (!declared || !fields) {
      return 'unknown';
    }
    const printed = fields.birthDate?.found ? normalizeDate(fields.birthDate.value) : null;
    const fromCurp = fields.curp?.found && fields.curp.valid ? curpBirthDate(fields.curp.value) : null;
    const read = printed ?? fromCurp;
    if (!read) {
      return 'unknown';
    }
    return read === declared || fromCurp === declared ? 'match' : 'mismatch';
  }

  /** Data typed that does not match the document: registration waits until it is corrected. */
  get dataMismatches(): ('curp' | 'birthDate')[] {
    const list: ('curp' | 'birthDate')[] = [];
    if (this.curpCheck === 'mismatch') {
      list.push('curp');
    }
    if (this.birthDateCheck === 'mismatch') {
      list.push('birthDate');
    }
    return list;
  }

  setLiveness(result: LivenessResult): void {
    this.patch({ liveness: result, livenessAttempts: this.state.livenessAttempts + 1, match: null });
  }

  setMatch(match: FaceMatchResult): void {
    this.patch({ match, matchAttempts: this.state.matchAttempts + (match.decision === 'accept' ? 0 : 1) });
  }

  /**
   * The front (INE front or passport data page) is usable: no quality issue and the holder's photo is
   * visible. The INE back is optional (identification guide), but when taken it must be usable too.
   */
  get documentsReady(): boolean {
    const s = this.state;
    const good = (img: CapturedImage | null) => !!img && img.issues.length === 0;
    const { front } = s;
    const faceOk = !!front && (front.faces === null || front.faces >= 1) && front.faceCheck?.found !== false;
    const backOk = s.kind === 'PASSPORT' || !s.back || good(s.back);
    return good(front) && faceOk && backOk;
  }

  get livenessReady(): boolean {
    return !!this.state.liveness?.passed && !!this.state.liveness?.selfie;
  }

  /** Accepted, under manual review, or out of attempts (then it continues as manual review). */
  get matchReady(): boolean {
    const m = this.state.match;
    if (!m) {
      return false;
    }
    return m.decision === 'accept' || m.decision === 'review' || this.state.matchAttempts >= MAX_MATCH_ATTEMPTS;
  }

  /** Needs a person to review the identity in the back office. */
  get needsManualReview(): boolean {
    const m = this.state.match;
    const f = this.state.front;
    return (!!m && m.decision !== 'accept')
      || !!f?.acceptedIncomplete
      || f?.ocr === 'unavailable'
      || f?.faceCheck?.clear === false
      || (this.state.kind === 'INE' && this.curpCheck === 'unknown')
      || this.birthDateCheck === 'unknown';
  }

  get complete(): boolean {
    return this.state.consent.accepted && this.documentsReady && this.livenessReady && this.matchReady
      && this.dataMismatches.length === 0;
  }

  /** The captures of a registration that was waiting for its activation. */
  restore(state: KycState): void {
    this.state$.next(state);
  }

  /** Clears everything (after the upload, or when registration starts again). */
  reset(): void {
    this.state$.next(fresh());
  }

  private patch(change: Partial<KycState>): void {
    this.state$.next({ ...this.state, ...change });
  }
}

/** Characters that differ between two codes of the same length, ignoring the usual OCR confusions. */
function differences(a: string, b: string): number {
  const key = (v: string) => normalize(v).replace(/[OQD]/g, '0').replace(/[ILJ]/g, '1').replace(/S/g, '5')
    .replace(/B/g, '8').replace(/Z/g, '2').replace(/G/g, '6');
  const x = key(a);
  const y = key(b);
  let n = Math.abs(x.length - y.length);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) {
      n++;
    }
  }
  return n;
}
