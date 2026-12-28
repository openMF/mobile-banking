/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, inject } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { BRAND } from '@core/brand/brand';
import { HelpersService } from '@services/helpers/helpers.service';
import { ExistingClientService } from '@services/registration/existing-client.service';
import {
  EXISTING_CLIENT_CODE_LENGTH,
  ID_NUMBER_MAX_LENGTH,
  ValidateAccountNumber,
  ValidateExternalId,
  existingClientError,
  externalIdKind,
  formatCountdown,
  normalizeAccountNumber,
  normalizeExternalId,
  type ExistingClientChannel,
  type ExistingClientError,
  type ExistingClientProfile,
} from '@services/registration/existing-client';

/** Steps of «Activa tu banca móvil» before the biometric validation (tab4). */
export type Tab3Step = 'identify' | 'profile' | 'date' | 'code' | 'verified';

/**
 * «Ya soy cliente» step 1: the client already has a full profile in Fineract, so nothing is typed twice.
 * CURP, RFC, INE or passport + client number → masked profile («¿Eres tú?») → birth or constitution date → code by e-mail
 * or SMS / WhatsApp → biometric validation (tab4), where the password is created.
 */
@Component({
  selector: 'app-tab3',
  templateUrl: './tab3.page.html',
  // Same hero + sheet system as the other registration steps, plus the parts of this step.
  styleUrls: ['../tab1/tab1.page.scss', './tab3.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class Tab3Page implements OnDestroy {
  public readonly brand = BRAND;

  readonly codeLength = EXISTING_CLIENT_CODE_LENGTH;

  private readonly router = inject(Router);

  private readonly helpers = inject(HelpersService);

  private readonly cdr = inject(ChangeDetectorRef);

  readonly existing = inject(ExistingClientService);

  step: Tab3Step = 'identify';

  busy = false;

  /** Message of the last failed request (translation key) and its extras. */
  error: ExistingClientError | null = null;

  /** Neutral notice (translation key), e.g. after «No soy yo» or a restart. */
  notice: string | null = null;

  channel: ExistingClientChannel = 'email';

  code = '';

  /** Seconds until another code can be requested. */
  cooldown = 0;

  readonly identifyForm: UntypedFormGroup;

  readonly dateForm: UntypedFormGroup;

  private timer: ReturnType<typeof setInterval> | null = null;

  private readonly subs: Subscription[] = [];

  constructor(formBuilder: UntypedFormBuilder) {
    this.identifyForm = formBuilder.group({
      externalId: ['', [Validators.required, ValidateExternalId]],
      accountNumber: ['', [Validators.required, ValidateAccountNumber]],
    });
    this.dateForm = formBuilder.group({
      referenceDate: ['', Validators.required],
    });
    // Clean the input as the user types (pasted values with spaces or dashes are accepted).
    this.subs.push(
      this.clean('externalId', v => normalizeExternalId(v).slice(0, ID_NUMBER_MAX_LENGTH)),
      this.clean('accountNumber', v => normalizeAccountNumber(v).slice(0, 20)),
    );
  }

  ionViewWillEnter() {
    // Coming back from the biometric validation: the code was already accepted.
    if (this.existing.verified) {
      this.step = 'verified';
    } else if (!this.existing.session) {
      this.step = 'identify';
    }
    this.cdr.markForCheck();
  }

  ngOnDestroy() {
    this.stopTimer();
    this.subs.forEach(s => s.unsubscribe());
  }

  get profile(): ExistingClientProfile | null {
    return this.existing.session?.profile ?? null;
  }

  get isCompany(): boolean {
    return this.profile?.legalForm === 'ENTITY';
  }

  /** The kind of ID when its format says it (CURP or RFC), for the field hint. */
  get externalIdHint(): string {
    const kind = externalIdKind(this.identifyForm.get('externalId')?.value);
    if (kind === 'curp') {
      return 'CURP (18 characters)';
    }
    if (kind === 'rfc-company') {
      return 'Company RFC (12 characters)';
    }
    if (kind === 'rfc-person') {
      return 'RFC (13 characters)';
    }
    return 'Type the number as it appears on your ID.';
  }

  get destination(): string {
    const s = this.existing.session;
    const sent = s?.sent;
    if (sent?.maskedDestination) {
      return sent.maskedDestination;
    }
    return (this.channel === 'email' ? s?.profile.maskedEmail : s?.profile.maskedMobile) ?? '';
  }

  get cooldownLabel(): string {
    return formatCountdown(this.cooldown);
  }

  get codeComplete(): boolean {
    return this.code.length === this.codeLength;
  }

  hasChannel(channel: ExistingClientChannel): boolean {
    return !!this.profile?.channels.includes(channel);
  }

  // ------------------------------------------------------------------------------------ 1. identify

  async search(): Promise<void> {
    if (this.busy || this.identifyForm.invalid) {
      this.identifyForm.markAllAsTouched();
      return;
    }
    const { externalId, accountNumber } = this.identifyForm.value;
    await this.run(async () => {
      const profile = await this.existing.lookup(externalId, accountNumber);
      this.channel = profile.channels.includes('email') ? 'email' : (profile.channels[0] ?? 'email');
      this.dateForm.reset({ referenceDate: '' });
      this.code = '';
      this.step = 'profile';
    });
  }

  // ------------------------------------------------------------------------------------ 2. profile

  confirmProfile(): void {
    this.clearMessages();
    this.step = 'date';
  }

  /** The masked data is not theirs: nothing more is shown; they start again or contact the institution. */
  notMe(): void {
    this.existing.reset();
    this.identifyForm.reset({ externalId: '', accountNumber: '' });
    this.clearMessages();
    this.notice = 'If the data shown is not yours, check your ID and your client number, or contact us.';
    this.step = 'identify';
  }

  // ------------------------------------------------------------------------------------ 3. date + channel

  selectChannel(channel: ExistingClientChannel): void {
    if (this.hasChannel(channel)) {
      this.channel = channel;
    }
  }

  async sendCode(): Promise<void> {
    if (this.busy || this.dateForm.invalid) {
      this.dateForm.markAllAsTouched();
      return;
    }
    const date = String(this.dateForm.value.referenceDate ?? '').slice(0, 10);
    await this.run(async () => {
      const sent = await this.existing.verify(date, this.channel);
      this.channel = sent.channel ?? this.channel;
      this.code = '';
      this.startCooldown(sent.resendAfterSeconds ?? 60);
      this.step = 'code';
    });
  }

  // ------------------------------------------------------------------------------------ 4. code

  onCodeInput(event: Event): void {
    const value = (event as CustomEvent<{ value?: string | number | null }>).detail?.value;
    this.code = String(value ?? '').replace(/\D/g, '').slice(0, this.codeLength);
    if (this.error?.kind === 'code-invalid') {
      this.error = null;
    }
  }

  async confirmCode(): Promise<void> {
    if (this.busy || !this.codeComplete) {
      return;
    }
    await this.run(async () => {
      await this.existing.confirm(this.code);
      this.stopTimer();
      this.step = 'verified';
      await this.router.navigateByUrl('/registration/client/tab4');
    });
  }

  async resend(): Promise<void> {
    if (this.busy || this.cooldown > 0) {
      return;
    }
    await this.run(async () => {
      const sent = await this.existing.resend(this.channel);
      this.code = '';
      this.notice = 'We sent you a new code. Enter the newest code you received.';
      this.startCooldown(sent.resendAfterSeconds ?? 60);
    });
  }

  /** Back from the code to the date (to change the channel or the date). */
  changeChannel(): void {
    this.clearMessages();
    this.step = 'date';
  }

  continueToVerification(): void {
    this.router.navigateByUrl('/registration/client/tab4');
  }

  startOver(): void {
    this.existing.reset();
    this.stopTimer();
    this.cooldown = 0;
    this.code = '';
    this.clearMessages();
    this.step = 'identify';
  }

  // ------------------------------------------------------------------------------------ helpers

  private async run(task: () => Promise<void>): Promise<void> {
    this.busy = true;
    this.clearMessages();
    this.cdr.markForCheck();
    try {
      await task();
    } catch (error) {
      await this.handleError(existingClientError(error));
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  private async handleError(error: ExistingClientError): Promise<void> {
    switch (error.kind) {
      case 'already-linked': {
        const role = await this.helpers.showActionAlert('You already have mobile banking', error.key,
          'Recover password', 'Sign in');
        if (role === 'primary') {
          this.router.navigate(['/forgot-password']);
        } else if (role === 'secondary') {
          this.router.navigateByUrl('/login');
        }
        return;
      }
      case 'expired':
        this.startOver();
        this.notice = error.key;
        return;
      case 'mismatch':
      case 'code-invalid':
        if (error.attemptsRemaining === 0) {
          this.startOver();
          this.notice = 'For your security, you have to start again.';
          return;
        }
        this.error = error;
        return;
      case 'too-many':
        if (error.retryAfterSeconds && this.step === 'code') {
          this.startCooldown(error.retryAfterSeconds);
        }
        this.error = error;
        return;
      default:
        this.error = error;
    }
  }

  private clearMessages(): void {
    this.error = null;
    this.notice = null;
  }

  private startCooldown(seconds: number): void {
    this.stopTimer();
    this.cooldown = Math.max(0, Math.round(seconds));
    if (this.cooldown === 0) {
      return;
    }
    this.timer = setInterval(() => {
      this.cooldown = Math.max(0, this.cooldown - 1);
      if (this.cooldown === 0) {
        this.stopTimer();
      }
      this.cdr.markForCheck();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private clean(key: string, fn: (value: string) => string): Subscription {
    const control = this.identifyForm.get(key)!;
    return control.valueChanges.subscribe(value => {
      const clean = fn(String(value ?? ''));
      if (clean !== value) {
        control.setValue(clean, { emitEvent: false });
      }
    });
  }
}
