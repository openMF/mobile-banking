/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, NgZone, OnDestroy, OnInit, inject } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { firstValueFrom } from 'rxjs';
import { ClientsService } from '@services/clients/clients.service';
import {
  type ActivationChannel, RESEND_COOLDOWN_SECONDS, RESEND_MAX, activationErrorKey, resendCodeBody, resendErrorKey,
} from '@services/registration/self-enrollment';
import { UserService } from '@services/user/user.service';

export interface EnrollmentActivationResult {
  activated: boolean;
}

/**
 * Last step of the registration: the 6-digit code that arrives by e-mail activates the user
 * (`POST /self/registration/client-user/confirm`). «Activar después» leaves it pending
 * (EnrollmentFlowService) and the registration screens offer to finish it.
 *
 * «Reenviar código»: `POST /self/password/request` with the username and the chosen channel issues a NEW code
 * (e-mail by default, or the mobile number by SMS / WhatsApp); it confirms with the same endpoint. The previous
 * code stays valid until it expires. Cooldown and a maximum per screen, because the server has no rate limit.
 */
@Component({
  selector: 'app-enrollment-activation',
  templateUrl: './enrollment-activation.component.html',
  styleUrls: ['./enrollment-activation.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class EnrollmentActivationComponent implements OnInit, OnDestroy {
  @Input() maskedEmail = '';

  /** Username of the pending enrollment (the mobile number): needed to ask for a new code. */
  @Input() username = '';

  /** «******0001»; empty hides the mobile option. */
  @Input() maskedMobile = '';

  /** The enrollment has just sent a code: the resend starts with its cooldown. */
  @Input() justSent = false;

  /** Channel of the next resend (e-mail by default). */
  channel: ActivationChannel = 'email';

  resendBusy = false;

  /** Seconds left before «Reenviar código» is available again. */
  cooldown = 0;

  resends = 0;

  /** «Te enviamos un nuevo código…» after a resend. */
  notice: { key: string; destination: string } | null = null;

  resendError: string | null = null;

  readonly maxResends = RESEND_MAX;

  code = '';

  busy = false;

  error: string | null = null;

  private readonly modalCtrl = inject(ModalController);

  private readonly clients = inject(ClientsService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly users = inject(UserService);

  private readonly zone = inject(NgZone);

  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    if (this.justSent) {
      this.startCooldown();
    }
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  get canResend(): boolean {
    return !!this.username && !this.resendBusy && this.cooldown === 0 && this.resends < RESEND_MAX;
  }

  /** «0:45». */
  get cooldownLabel(): string {
    return `${Math.floor(this.cooldown / 60)}:${String(this.cooldown % 60).padStart(2, '0')}`;
  }

  selectChannel(channel: ActivationChannel): void {
    if (channel === 'mobile' && !this.maskedMobile) {
      return;
    }
    this.channel = channel;
    this.cdr.markForCheck();
  }

  /** Asks the server for a new activation code through the chosen channel. */
  async resend(): Promise<void> {
    if (!this.canResend) {
      return;
    }
    this.resendBusy = true;
    this.resendError = null;
    this.notice = null;
    this.cdr.markForCheck();
    try {
      await firstValueFrom(this.users.recoverPassword(resendCodeBody(this.username, this.channel), 'request'));
      this.resends++;
      this.code = '';
      this.error = null;
      this.notice = this.channel === 'mobile'
        ? { key: 'We sent a new code by SMS or WhatsApp to', destination: this.maskedMobile }
        : { key: 'We sent a new code by email to', destination: this.maskedEmail };
      this.startCooldown();
    } catch (e) {
      this.resendError = resendErrorKey(e);
    } finally {
      this.resendBusy = false;
      this.cdr.markForCheck();
    }
  }

  private startCooldown(): void {
    this.stopTimer();
    this.cooldown = RESEND_COOLDOWN_SECONDS;
    this.zone.runOutsideAngular(() => {
      this.timer = setInterval(() => this.zone.run(() => {
        this.cooldown = Math.max(0, this.cooldown - 1);
        if (this.cooldown === 0) {
          this.stopTimer();
        }
        this.cdr.markForCheck();
      }), 1000);
    });
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  get complete(): boolean {
    return /^\d{6}$/.test(this.code);
  }

  onInput(event: Event): void {
    const value = (event as CustomEvent<{ value?: string | number | null }>).detail?.value;
    this.code = String(value ?? '').replace(/\D/g, '').slice(0, 6);
    this.error = null;
  }

  async activate(): Promise<void> {
    if (!this.complete || this.busy) {
      return;
    }
    this.busy = true;
    this.error = null;
    this.cdr.markForCheck();
    try {
      await firstValueFrom(this.clients.postConfirmEnrollment(this.code));
      await this.modalCtrl.dismiss({ activated: true } satisfies EnrollmentActivationResult, 'activated');
    } catch (e) {
      this.error = activationErrorKey(e);
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  later(): void {
    this.modalCtrl.dismiss({ activated: false } satisfies EnrollmentActivationResult, 'later');
  }
}
