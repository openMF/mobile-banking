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
import { FaceBiometricsService } from '@services/biometrics/face-biometrics.service';
import { matchDecision, similarityFromDistance } from '@services/biometrics/liveness-math';
import { KycSessionService, type LivenessResult, MAX_MATCH_ATTEMPTS } from '@services/kyc/kyc-session.service';
import { LivenessModalComponent } from '../liveness-modal/liveness-modal.component';

/**
 * Liveness check (prueba de vida) and face match with the ID photo.
 * Opens the full-screen camera check; when it passes and the ID front is available, compares both
 * faces on the device (indicative; the evidence goes to Fineract for the final decision).
 */
@Component({
  selector: 'app-liveness-card',
  templateUrl: './liveness-card.component.html',
  styleUrls: ['./liveness-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class LivenessCardComponent implements OnInit, OnDestroy {
  readonly session = inject(KycSessionService);

  readonly maxAttempts = MAX_MATCH_ATTEMPTS;

  matching = false;

  opening = false;

  private readonly modal = inject(ModalController);

  private readonly biometrics = inject(FaceBiometricsService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly zone = inject(NgZone);

  private sub?: Subscription;

  /** Liveness + front photo whose match is being (or was) computed, to avoid repeating it. */
  private matchedFor: string | null = null;

  get locked(): boolean {
    return !this.session.state.consent.accepted;
  }

  get liveness(): LivenessResult | null {
    return this.session.state.liveness;
  }

  get match() {
    return this.session.state.match;
  }

  get attemptsLeft(): number {
    return Math.max(0, MAX_MATCH_ATTEMPTS - this.session.state.matchAttempts);
  }

  ngOnInit(): void {
    this.biometrics.warmUp(['detector', 'landmarks']);
    this.sub = this.session.changes.subscribe(() => {
      this.maybeMatch();
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  async start(): Promise<void> {
    if (this.locked || this.opening) {
      return;
    }
    this.opening = true;
    const modal = await this.modal.create({ component: LivenessModalComponent, cssClass: 'liveness-modal', backdropDismiss: false });
    await modal.present();
    this.opening = false;
    this.cdr.markForCheck();
    const { data } = await modal.onDidDismiss<LivenessResult>();
    if (data) {
      this.zone.run(() => this.session.setLiveness(data));
    }
  }

  /** Compares the selfie with the ID front once both exist (and again when either changes). */
  private async maybeMatch(): Promise<void> {
    const s = this.session.state;
    const selfie = s.liveness?.passed ? s.liveness.selfie : null;
    const front = s.front?.dataUrl;
    if (!selfie || !front || s.match || this.matching) {
      return;
    }
    const key = `${selfie.length}:${selfie.slice(-32)}|${front.length}:${front.slice(-32)}|${!!s.front?.faceCheck?.box}`;
    if (key === this.matchedFor) {
      return;
    }
    this.matchedFor = key;
    this.matching = true;
    this.cdr.markForCheck();
    let distance: number | null = null;
    try {
      distance = await this.biometrics.compare(selfie, front, s.front?.faceCheck?.box);
    } catch {
      distance = null;
    }
    this.zone.run(() => {
      this.matching = false;
      const similarity = distance === null ? 0 : similarityFromDistance(distance);
      this.session.setMatch({
        distance,
        similarity,
        decision: distance === null ? 'no-face' : matchDecision(similarity),
        computedAt: new Date().toISOString(),
      });
      this.cdr.markForCheck();
    });
  }
}
