/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, OnDestroy, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { TransactionAuthorizationFlowService } from '@components/transaction-pin-authorize/transaction-authorization-flow.service';
import { BRAND } from '@core/brand/brand';
import { PASSWORD_MAX_LENGTH } from '@globals/constants/validation.constants';
import { DynamicKeyService, DynamicKeyStatus, MANAGE_AUTHENTICATOR } from '@services/dynamic-key/dynamic-key.service';
import { TOTP_PERIOD_SECONDS, totpSecondsLeft } from '@services/dynamic-key/totp';
import { HelpersService } from '@services/helpers/helpers.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { apiErrorInfo, errorIs, lockMinutes } from '@services/transaction-pin/transaction-pin-helpers';
import { AuthenticationService } from '@services/user/authentication.service';

/**
 * - `password`: there is a key on this phone; the password shows it.
 * - `code`: the key on screen.
 * - `activate`: session open and no key anywhere.
 * - `moved`: the user has a key, but on another phone.
 * - `recovery`: recovery codes, shown once.
 * - `signin`: no key here and no session to activate it.
 */
export type SoftTokenView = 'loading' | 'password' | 'code' | 'activate' | 'moved' | 'recovery' | 'signin' | 'unavailable' | 'error';

/** The key hides by itself, in case the phone stays unattended. */
export const VISIBLE_SECONDS = 120;

const MAX_WRONG_PASSWORDS = 5;

/** Circumference of the countdown ring (r = 54). */
const RING_LENGTH = 2 * Math.PI * 54;

/**
 * «Clave Dinámica»: 6 digits that change every 30 seconds. In online banking every operation asks for the
 * transaction PIN and this key. It works without connection and without a session, from «Hola de nuevo».
 */
@Component({
  selector: 'app-soft-token',
  templateUrl: './soft-token.page.html',
  styleUrls: ['../settings/components/transaction-pin/transaction-pin.page.scss', './soft-token.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class SoftTokenPage implements OnDestroy {

  @ViewChild(IonContent) content?: IonContent;

  readonly brand = BRAND;

  readonly ringLength = RING_LENGTH;

  readonly passwordMaxLength = PASSWORD_MAX_LENGTH;

  view: SoftTokenView = 'loading';

  busy = false;

  error: string | null = null;

  secret = '';

  /** Null while the current code was already used: the next one comes when the ring ends. */
  code: string | null = null;

  secondsLeft = TOTP_PERIOD_SECONDS;

  recoveryCodes: string[] = [];

  codesSaved = false;

  status: DynamicKeyStatus | null = null;

  private username = '';

  private wrongPasswords = 0;

  private hideAt = 0;

  private timer: ReturnType<typeof setInterval> | undefined;

  private readonly dynamicKey = inject(DynamicKeyService);

  private readonly authorizationFlow = inject(TransactionAuthorizationFlowService);

  private readonly authentication = inject(AuthenticationService);

  private readonly helpers = inject(HelpersService);

  private readonly secureStore = inject(SecureStoreService);

  private readonly translate = inject(TranslateService);

  private readonly navCtrl = inject(NavController);

  private readonly router = inject(Router);

  private readonly cdr = inject(ChangeDetectorRef);

  ionViewWillEnter() {
    this.load();
  }

  ionViewWillLeave() {
    this.forget();
    // Opening the page again asks for the password again.
    this.view = 'loading';
  }

  ngOnDestroy() {
    this.forget();
  }

  /** The key does not stay on screen in the list of recent apps. */
  @HostListener('document:visibilitychange')
  onVisibilityChange() {
    if (document.hidden && this.view === 'code') {
      this.lock();
    }
  }

  get signedIn(): boolean {
    return this.authentication.isAuthenticated();
  }

  get backHref(): string {
    return this.signedIn ? '/settings' : '/login';
  }

  get groups(): string[] {
    return this.code ? [this.code.slice(0, 3), this.code.slice(3)] : ['•••', '•••'];
  }

  get ringOffset(): number {
    return RING_LENGTH * (1 - this.secondsLeft / TOTP_PERIOD_SECONDS);
  }

  // ---------------------------------------------------------------- state

  async load(): Promise<void> {
    this.show('loading');
    this.username = await this.secureStore.get<string>('username') ?? '';
    this.status = null;
    if (this.signedIn) {
      try {
        this.status = await this.dynamicKey.getStatus();
        await this.dynamicKey.reconcile(this.username, this.status);
      } catch {
        // Without connection the key of this phone still works.
      }
    }
    if (await this.dynamicKey.hasKey(this.username)) {
      this.show('password');
    } else if (!this.signedIn) {
      this.show('signin');
    } else if (!this.status) {
      this.show('error');
    } else if (!this.status.available) {
      this.show('unavailable');
    } else {
      this.show(this.status.status === 'ACTIVE' ? 'moved' : 'activate');
    }
  }

  // ---------------------------------------------------------------- show the key

  onPasswordInput(event: Event) {
    this.secret = (event as CustomEvent<{ value?: string | null }>).detail?.value ?? '';
    this.error = null;
  }

  async unlock(): Promise<void> {
    if (this.busy || !this.secret) {
      return;
    }
    await this.run(async () => {
      const user = await this.helpers.readStoredUser(this.secret);
      this.secret = '';
      if (user?.username === this.username) {
        this.wrongPasswords = 0;
        this.reveal();
        return;
      }
      this.wrongPasswords++;
      if (this.wrongPasswords >= MAX_WRONG_PASSWORDS) {
        this.wrongPasswords = 0;
        this.helpers.showErrorMessage('Too many incorrect passwords', 'Sign in again to see your dynamic key.');
        this.leave();
        return;
      }
      this.error = 'Incorrect password. Check it and try again.';
    });
  }

  /** Hides the key and asks for the password again. */
  lock() {
    this.stopClock();
    this.show('password');
  }

  private reveal() {
    this.hideAt = Date.now() + VISIBLE_SECONDS * 1000;
    this.show('code');
    this.stopClock();
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  private async tick() {
    const now = Date.now();
    if (now >= this.hideAt) {
      this.lock();
      return;
    }
    const code = await this.dynamicKey.currentCode(this.username, now);
    if (this.view !== 'code') {
      return;
    }
    this.code = code;
    this.secondsLeft = totpSecondsLeft(now);
    this.cdr.markForCheck();
  }

  // ---------------------------------------------------------------- activate and manage

  /** Secret from the server → code by SMS or e-mail → this phone proves it holds the secret → recovery codes. */
  activate(): Promise<void> {
    return this.run(async () => {
      await this.dynamicKey.begin(this.username);
      const token = await this.verifyIdentity('We sent you a code to confirm that it is you.');
      if (token) {
        this.showRecovery(await this.dynamicKey.confirm(this.username, token));
      }
    });
  }

  /** The key is on another phone: its code, or a recovery code, removes it; then this phone activates its own. */
  move(): Promise<void> {
    return this.run(async () => {
      const token = await this.verifyIdentity('Type the dynamic key shown on your other phone, or use a recovery code.');
      if (token) {
        await this.dynamicKey.remove(this.username, token);
        this.show('activate');
      }
    });
  }

  renewRecoveryCodes(): Promise<void> {
    return this.run(async () => {
      const role = await this.helpers.showActionAlert(
        'New recovery codes', 'The codes you have now will stop working.', 'Yes, continue', 'No, go back');
      const token = role === 'primary' ? await this.verifyIdentity() : null;
      if (token) {
        this.stopClock();
        this.showRecovery(await this.dynamicKey.newRecoveryCodes(token));
      }
    });
  }

  deactivate(): Promise<void> {
    return this.run(async () => {
      const t = this.translate.instant([
        'Deactivate dynamic key', 'You will not be able to authorize operations in online banking until you activate it again.']);
      const accepted = await this.helpers
        .showAlert(t['Deactivate dynamic key'], t['You will not be able to authorize operations in online banking until you activate it again.'],
          { accept: 'Yes, deactivate', danger: true })
        .catch(() => null);
      const token = accepted ? await this.verifyIdentity() : null;
      if (token) {
        this.stopClock();
        await this.dynamicKey.remove(this.username, token);
        await this.load();
      }
    });
  }

  async copyRecoveryCodes(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.recoveryCodes.join('\n'));
      this.helpers.showSuccessMessage('Codes copied', 'Keep them in a safe place, away from this phone.');
    } catch {
      this.helpers.showErrorMessage('Could not copy', 'Write the codes down before you continue.');
    }
  }

  finishRecovery() {
    this.recoveryCodes = [];
    this.codesSaved = false;
    this.reveal();
  }

  leave() {
    this.navCtrl.navigateBack([this.backHref]);
  }

  signIn() {
    this.router.navigate(['/login']);
  }

  private showRecovery(codes: string[]) {
    this.recoveryCodes = codes;
    this.codesSaved = false;
    this.show('recovery');
  }

  private verifyIdentity(intro?: string): Promise<string | null> {
    return this.authorizationFlow.requestOtpToken(MANAGE_AUTHENTICATOR, {}, undefined, intro);
  }

  private async run(task: () => Promise<void>): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.error = null;
    this.cdr.markForCheck();
    try {
      await task();
    } catch (err) {
      this.explain(err);
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  private explain(err: unknown) {
    const info = apiErrorInfo(err);
    if (info.status === 0 || info.status === 504) {
      this.helpers.showErrorMessage('Dynamic key', 'Check your connection and try again.');
    } else if (errorIs(info, 'stepup.locked') || errorIs(info, 'stepup.rate.limited')) {
      this.helpers.showErrorMessage(
        'Dynamic key', this.translate.instant('Try again in {{minutes}} min.', { minutes: lockMinutes(info.retryAfterSeconds) }));
    } else if (errorIs(info, 'stepup.otp.invalid')) {
      this.helpers.showErrorMessage('Dynamic key', 'The time of your phone does not match. Turn on the automatic date and time and try again.');
    } else if (errorIs(info, 'totp.already.enrolled') || errorIs(info, 'totp.not.enrolled')) {
      this.load();
    } else {
      this.helpers.showErrorMessage();
    }
  }

  private show(view: SoftTokenView) {
    if (view !== this.view) {
      this.content?.scrollToTop(0);
    }
    this.view = view;
    this.error = null;
    this.cdr.markForCheck();
  }

  private stopClock() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.code = null;
  }

  private forget() {
    this.stopClock();
    this.secret = '';
    this.recoveryCodes = [];
  }
}
