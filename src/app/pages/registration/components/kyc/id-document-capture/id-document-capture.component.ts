/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit, inject } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { Subscription } from 'rxjs';
import { CameraCaptureService } from '@services/biometrics/camera-capture.service';
import { type QualityIssue } from '@services/kyc/image-quality';
import { type CapturedImage, type DataCheck, type IdDocumentKind, type IdSide, KycSessionService } from '@services/kyc/kyc-session.service';

interface DataRow {
  key: 'curp' | 'birthDate';
  label: string;
  state: DataCheck;
  text: string;
}
import { DocumentCameraComponent, type DocumentCaptureResult } from '../document-camera/document-camera.component';

type Problem = QualityIssue | 'no-face';

/** Messages of the quality problems that ask for a new photo. */
const ISSUE_TEXT: Record<Problem, string> = {
  'too-small': 'Low resolution',
  'too-dark': 'Too dark',
  'too-bright': 'Too bright',
  'blurred': 'Blurred',
  'glare': 'Reflections',
  'no-face': 'Photo not visible',
};

/**
 * Official ID (guide, Anexo 71): INE front (back optional) or passport data page, taken with the
 * in-app document camera (guide frame, live quality checks, OCR of the key fields and check of the
 * holder's photo before the photo can be used). Falls back to the phone's camera app when the live
 * camera cannot open; that photo goes through the same confirmation screen.
 */
@Component({
  selector: 'app-id-document-capture',
  templateUrl: './id-document-capture.component.html',
  styleUrls: ['./id-document-capture.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class IdDocumentCaptureComponent implements OnInit, OnDestroy {
  readonly session = inject(KycSessionService);

  readonly issueText = ISSUE_TEXT;

  /** Side being captured. */
  busy: IdSide | null = null;

  cameraError: 'permission' | 'unknown' | null = null;

  private readonly camera = inject(CameraCaptureService);

  private readonly modal = inject(ModalController);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly zone = inject(NgZone);

  private sub?: Subscription;

  /** Attempts per side (after the allowed retries the user may continue with fields not read). */
  private readonly attempts: Record<IdSide, number> = { front: 0, back: 0 };

  get kind(): IdDocumentKind {
    return this.session.state.kind;
  }

  get sides(): IdSide[] {
    return this.kind === 'INE' ? ['front', 'back'] : ['front'];
  }

  get locked(): boolean {
    return !this.session.state.consent.accepted;
  }

  ngOnInit(): void {
    this.sub = this.session.changes.subscribe(() => this.cdr.markForCheck());
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  setKind(kind: IdDocumentKind): void {
    this.attempts.front = 0;
    this.attempts.back = 0;
    this.session.setKind(kind);
  }

  image(side: IdSide): CapturedImage | null {
    return side === 'front' ? this.session.state.front : this.session.state.back;
  }

  optional(side: IdSide): boolean {
    return this.kind === 'INE' && side === 'back';
  }

  /** Problems of a side (quality + missing face on the front). */
  problems(side: IdSide): Problem[] {
    const img = this.image(side);
    if (!img) {
      return [];
    }
    const list: Problem[] = [...img.issues];
    if (side === 'front' && img.faces === 0) {
      list.push('no-face');
    }
    return list;
  }

  /** Short status of the data read on the front. */
  readStatus(side: IdSide): 'read' | 'review' | null {
    const img = this.image(side);
    if (side !== 'front' || !img?.ocr) {
      return null;
    }
    return img.ocr === 'ok' && !img.acceptedIncomplete && img.faceCheck?.clear !== false ? 'read' : 'review';
  }

  /** Typed data vs the document (shown once the front was read). */
  get dataRows(): DataRow[] {
    const s = this.session.state;
    const fields = s.front?.reading?.fields;
    if (!fields) {
      return [];
    }
    const rows: DataRow[] = [];
    if (s.kind === 'INE' || fields.curp?.found) {
      const state = this.session.curpCheck;
      rows.push({
        key: 'curp', label: 'CURP', state,
        text: state === 'match' ? 'Matches' : state === 'mismatch' ? 'Does not match'
          : !s.declaredCurp || s.declaredCurp.length !== 18 ? 'Type your CURP below' : 'Could not be read on your ID',
      });
    }
    const state = this.session.birthDateCheck;
    rows.push({
      key: 'birthDate', label: 'Birthdate', state,
      text: state === 'match' ? 'Matches' : state === 'mismatch' ? 'Does not match'
        : !s.declaredBirthDate ? 'Choose it below' : 'Could not be read on your ID',
    });
    return rows;
  }

  get hasMismatch(): boolean {
    return this.session.dataMismatches.length > 0;
  }

  label(side: IdSide): string {
    if (this.kind === 'PASSPORT') {
      return 'Photo page';
    }
    return side === 'front' ? 'Front' : 'Back';
  }

  async capture(side: IdSide): Promise<void> {
    if (this.busy || this.locked) {
      return;
    }
    this.busy = side;
    this.cameraError = null;
    this.cdr.markForCheck();
    try {
      let photo: string | null = null;
      // The dialog may ask for the phone's camera app (live camera not available) and come back.
      for (let round = 0; round < 4; round++) {
        const { data, role } = await this.open(side, photo);
        if (role === 'done' && data) {
          this.attempts[side]++;
          this.zone.run(() => this.session.setImage(side, data.image));
          return;
        }
        if (role === 'system' || role === 'retake-system') {
          this.attempts[side] += role === 'retake-system' ? 1 : 0;
          const shot = await this.camera.capture({ direction: 'rear', maxSide: 2400, quality: 92 });
          if (shot.status !== 'ok') {
            if (shot.status === 'error') {
              this.cameraError = shot.reason;
            }
            return;
          }
          photo = shot.dataUrl;
          continue;
        }
        return; // closed
      }
    } finally {
      this.zone.run(() => {
        this.busy = null;
        this.cdr.markForCheck();
      });
    }
  }

  private async open(side: IdSide, photo: string | null) {
    const modal = await this.modal.create({
      component: DocumentCameraComponent,
      componentProps: { kind: this.kind, side, photo, attempt: this.attempts[side] },
      cssClass: 'document-camera-modal',
      backdropDismiss: false,
    });
    await modal.present();
    return modal.onDidDismiss<DocumentCaptureResult>();
  }
}
