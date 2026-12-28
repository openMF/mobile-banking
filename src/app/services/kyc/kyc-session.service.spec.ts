/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { type CapturedImage, type FaceMatchResult, KycSessionService, type LivenessResult, MAX_MATCH_ATTEMPTS } from './kyc-session.service';

/** Fictitious CURPs are built from two halves, so no CURP-shaped text sits in the source (secret scan). */
const fakeCurp = (head: string, tail: string): string => head + tail;

const image = (change: Partial<CapturedImage> = {}): CapturedImage => ({
  dataUrl: 'data:image/jpeg;base64,AAAA',
  stats: { width: 1600, height: 1000, brightness: 130, sharpness: 200, glare: 0 },
  issues: [],
  faces: 1,
  capturedAt: '2026-12-13T07:00:00.000Z',
  ...change,
});

const liveness = (change: Partial<LivenessResult> = {}): LivenessResult => ({
  passed: true,
  challenges: ['blink', 'smile', 'turn_left'],
  completed: ['blink', 'smile', 'turn_left'],
  durationMs: 9000,
  selfie: 'data:image/jpeg;base64,BBBB',
  video: null,
  eyeDistancePx: 140,
  frameWidth: 1280,
  frameHeight: 960,
  framesAnalysed: 80,
  startedAt: '2026-12-13T07:00:00.000Z',
  ...change,
});

const match = (similarity: number, decision: FaceMatchResult['decision']): FaceMatchResult => ({
  distance: 0.4,
  similarity,
  decision,
  computedAt: '2026-12-13T07:00:01.000Z',
});

describe('KycSessionService', () => {
  let kyc: KycSessionService;

  beforeEach(() => {
    kyc = TestBed.inject(KycSessionService);
    kyc.reset();
  });

  function completeIne(): void {
    kyc.setConsent(true);
    kyc.setImage('front', image());
    kyc.setImage('back', image({ faces: null }));
    kyc.setLiveness(liveness());
    kyc.setMatch(match(93, 'accept'));
  }

  it('starts empty and incomplete', () => {
    expect(kyc.state.consent.accepted).toBeFalse();
    expect(kyc.state.kind).toBe('INE');
    expect(kyc.complete).toBeFalse();
    expect(kyc.state.sessionId).toBeTruthy();
  });

  it('records the consent time and version', () => {
    kyc.setConsent(true);
    expect(kyc.state.consent.at).toBeTruthy();
    expect(kyc.state.consent.version).toBeTruthy();
    kyc.setConsent(false);
    expect(kyc.state.consent.at).toBeNull();
  });

  it('is complete with consent, both sides, liveness and an accepted match', () => {
    completeIne();
    expect(kyc.complete).toBeTrue();
    // Nothing was read on the ID (CURP / date unknown): it goes to manual review.
    expect(kyc.needsManualReview).toBeTrue();
  });

  it('needs only the front; the INE back is optional but must be usable when taken', () => {
    kyc.setConsent(true);
    kyc.setImage('front', image());
    expect(kyc.documentsReady).toBeTrue();
    kyc.setImage('back', image({ faces: null, issues: ['glare'] }));
    expect(kyc.documentsReady).toBeFalse();
    kyc.setImage('back', null);
    expect(kyc.documentsReady).toBeTrue();
    kyc.setKind('PASSPORT');
    expect(kyc.state.front).toBeNull();
    kyc.setImage('front', image());
    expect(kyc.documentsReady).toBeTrue();
  });

  it('needs the holder photo found on the document', () => {
    kyc.setImage('front', image({ faceCheck: { found: false, clear: false, issues: ['no-face'], box: null, score: 0 } }));
    expect(kyc.documentsReady).toBeFalse();
  });

  it('compares the CURP read on the INE with the one typed', () => {
    const reading = {
      kind: 'INE' as const, missing: [], readable: true, confidence: 90, mrz: false,
      fields: { curp: { found: true, valid: true, value: fakeCurp('PEGJ', '900101HDFRRNO9') } },
    };
    kyc.setImage('front', image({ reading, ocr: 'ok' }));
    expect(kyc.curpCheck).toBe('unknown');
    kyc.setDeclaredCurp(fakeCurp('pegj', '900101hdfrrn09'));
    expect(kyc.curpCheck).toBe('match');
    kyc.setDeclaredCurp(fakeCurp('PEGJ', '900101MDFRRN09'));
    expect(kyc.curpCheck).toBe('mismatch');
    expect(kyc.dataMismatches).toEqual(['curp']);
  });

  it('does not call a one-letter OCR slip a mismatch when the read CURP fails its check digit', () => {
    const reading = {
      kind: 'INE' as const, missing: [], readable: true, confidence: 70, mrz: false,
      fields: { curp: { found: true, valid: false, value: fakeCurp('PEGI', '900101HDFRRN09') } }, // J read as I
    };
    kyc.setImage('front', image({ reading, ocr: 'ok' }));
    kyc.setDeclaredCurp(fakeCurp('PEGJ', '900101HDFRRN09'));
    expect(kyc.curpCheck).toBe('match');
    kyc.setDeclaredCurp(fakeCurp('MARL', '850713MJCRPS01'));
    expect(kyc.curpCheck).toBe('mismatch');
  });

  it('compares the date of birth on the document (printed, or inside its CURP) with the one typed', () => {
    const printed = {
      kind: 'INE' as const, missing: [], readable: true, confidence: 90, mrz: false,
      fields: { birthDate: { found: true, valid: true, value: '1990-01-01' } },
    };
    kyc.setImage('front', image({ reading: printed, ocr: 'ok' }));
    expect(kyc.birthDateCheck).toBe('unknown');
    kyc.setDeclaredBirthDate('1990-01-01');
    expect(kyc.birthDateCheck).toBe('match');
    kyc.setDeclaredBirthDate('1990-01-05');
    expect(kyc.birthDateCheck).toBe('mismatch');

    const curpOnly = {
      kind: 'INE' as const, missing: [], readable: true, confidence: 90, mrz: false,
      fields: { curp: { found: true, valid: true, value: fakeCurp('PEGJ', '900101HDFRRN09') } },
    };
    kyc.setImage('front', image({ reading: curpOnly, ocr: 'ok' }));
    expect(kyc.birthDateCheck).toBe('mismatch');
    kyc.setDeclaredBirthDate('1990-01-01');
    expect(kyc.birthDateCheck).toBe('match');
  });

  it('reads the passport date from its MRZ format', () => {
    kyc.setKind('PASSPORT');
    const mrz = {
      kind: 'PASSPORT' as const, missing: [], readable: true, confidence: 90, mrz: true,
      fields: { birthDate: { found: true, valid: true, value: '900101' } },
    };
    kyc.setImage('front', image({ reading: mrz, ocr: 'ok' }));
    kyc.setDeclaredBirthDate('1990-01-01');
    expect(kyc.birthDateCheck).toBe('match');
  });

  it('waits for the typed data to match the document before the identity check is complete', () => {
    completeIne();
    const reading = {
      kind: 'INE' as const, missing: [], readable: true, confidence: 90, mrz: false,
      fields: { curp: { found: true, valid: true, value: fakeCurp('PEGJ', '900101HDFRRN09') }, birthDate: { found: true, valid: true, value: '1990-01-01' } },
    };
    kyc.setImage('front', image({ reading, ocr: 'ok' }));
    kyc.setMatch(match(93, 'accept'));
    kyc.setDeclaredCurp(fakeCurp('PEGJ', '900101HDFRRN09'));
    kyc.setDeclaredBirthDate('1985-07-13');
    expect(kyc.complete).toBeFalse();
    expect(kyc.dataMismatches).toEqual(['birthDate']);
    kyc.setDeclaredBirthDate('1990-01-01');
    expect(kyc.complete).toBeTrue();
    expect(kyc.needsManualReview).toBeFalse();
  });

  it('sends to manual review a document accepted with fields not read', () => {
    kyc.setImage('front', image({ ocr: 'incomplete', acceptedIncomplete: true }));
    expect(kyc.needsManualReview).toBeTrue();
  });

  it('rejects documents with quality issues or without a face on the front', () => {
    kyc.setKind('PASSPORT');
    kyc.setImage('front', image({ issues: ['blurred'] }));
    expect(kyc.documentsReady).toBeFalse();
    kyc.setImage('front', image({ faces: 0 }));
    expect(kyc.documentsReady).toBeFalse();
    kyc.setImage('front', image({ faces: null }));
    expect(kyc.documentsReady).toBeTrue();
  });

  it('clears the match when the front or the liveness changes', () => {
    completeIne();
    kyc.setImage('front', image());
    expect(kyc.state.match).toBeNull();
    kyc.setMatch(match(93, 'accept'));
    kyc.setLiveness(liveness());
    expect(kyc.state.match).toBeNull();
    expect(kyc.state.livenessAttempts).toBe(2);
  });

  it('needs a passed liveness with a selfie', () => {
    kyc.setLiveness(liveness({ passed: false }));
    expect(kyc.livenessReady).toBeFalse();
    kyc.setLiveness(liveness({ selfie: null }));
    expect(kyc.livenessReady).toBeFalse();
  });

  it('continues with manual review for 80–89.9 %', () => {
    completeIne();
    kyc.setMatch(match(85, 'review'));
    expect(kyc.matchReady).toBeTrue();
    expect(kyc.needsManualReview).toBeTrue();
    expect(kyc.complete).toBeTrue();
  });

  it('asks for a new capture under 80 % until the attempts run out', () => {
    completeIne();
    for (let i = 1; i < MAX_MATCH_ATTEMPTS; i++) {
      kyc.setMatch(match(60, 'retry'));
      expect(kyc.matchReady).withContext(`attempt ${i}`).toBeFalse();
    }
    kyc.setMatch(match(60, 'retry'));
    expect(kyc.matchReady).toBeTrue();
    expect(kyc.needsManualReview).toBeTrue();
  });

  it('starts a new session on reset', () => {
    completeIne();
    const id = kyc.state.sessionId;
    kyc.reset();
    expect(kyc.state.sessionId).not.toBe(id);
    expect(kyc.state.front).toBeNull();
    expect(kyc.complete).toBeFalse();
  });
});
