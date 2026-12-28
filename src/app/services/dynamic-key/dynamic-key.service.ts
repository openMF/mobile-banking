/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ENDPOINTS } from '@globals/endpoints';
import { silentRequest } from '@globals/http-context';
import { DYNAMIC_KEYS, SecureStoreService } from '@services/secure-store/secure-store.service';
import { StepUpService } from '@services/stepup/step-up.service';
import { apiErrorInfo, errorIs } from '@services/transaction-pin/transaction-pin-helpers';
import { TOTP_PERIOD_SECONDS, totpCode, totpStep } from './totp';

/** Step-up action that protects pairing, removing and new recovery codes. */
export const MANAGE_AUTHENTICATOR = 'MANAGE_AUTHENTICATOR';

/** Answer of GET /self/stepup/totp. */
export interface DynamicKeyStatus {
  available: boolean;
  status: 'NONE' | 'PENDING' | 'ACTIVE';
  recoveryCodesRemaining: number;
  exclusive: boolean;
  confirmedAt: string | null;
}

interface StoredKey {
  secret: string;
  /** False between showing the secret and the confirmation of the server. */
  active: boolean;
  /** Last 30-second step already used here: the server accepts each one only once. */
  usedStep: number;
}

type StoredKeys = Record<string, StoredKey>;

/**
 * «Clave Dinámica»: this phone is the authenticator app of the plugin (/self/stepup/totp). The secret lives only in
 * secure storage, per user, and never leaves the phone; codes are produced offline.
 */
@Injectable({ providedIn: 'root' })
export class DynamicKeyService {

  private readonly http = inject(HttpClient);

  private readonly secureStore = inject(SecureStoreService);

  private readonly stepUpService = inject(StepUpService);

  // ---------------------------------------------------------------- server

  getStatus(): Promise<DynamicKeyStatus> {
    return firstValueFrom(this.http.get<DynamicKeyStatus>(ENDPOINTS.dynamicKey, silentRequest()));
  }

  /**
   * Asks for a secret and keeps it as pending. It is saved before the confirmation: if the answer of the
   * confirmation is lost, the key that the server activated is still on the phone (see `reconcile`).
   */
  async begin(username: string): Promise<void> {
    const { secret } = await firstValueFrom(
      this.http.post<{ secret: string }>(ENDPOINTS.dynamicKeyEnrollment, null, silentRequest()));
    await this.save(username, { secret, active: false, usedStep: 0 });
  }

  /** Proves that this phone holds the secret. Returns the recovery codes, shown only once. */
  async confirm(username: string, stepUpToken: string): Promise<string[]> {
    const key = (await this.read())[username];
    const step = totpStep(Date.now());
    const { recoveryCodes } = await firstValueFrom(this.http.post<{ recoveryCodes: string[] }>(
      ENDPOINTS.dynamicKeyConfirm, { code: await totpCode(key.secret, step) }, this.withToken(stepUpToken)));
    await this.save(username, { ...key, active: true, usedStep: step });
    return recoveryCodes ?? [];
  }

  async newRecoveryCodes(stepUpToken: string): Promise<string[]> {
    const { recoveryCodes } = await firstValueFrom(this.http.post<{ recoveryCodes: string[] }>(
      ENDPOINTS.dynamicKeyRecoveryCodes, null, this.withToken(stepUpToken)));
    return recoveryCodes ?? [];
  }

  /** Removes the key from the server and from this phone. */
  async remove(username: string, stepUpToken: string): Promise<void> {
    await firstValueFrom(this.http.delete(ENDPOINTS.dynamicKey, this.withToken(stepUpToken)));
    await this.forget(username);
  }

  // ---------------------------------------------------------------- this phone

  async hasKey(username: string | null | undefined): Promise<boolean> {
    return !!username && !!(await this.read())[username]?.active;
  }

  /** Brings this phone in line with what the server says about the user. */
  async reconcile(username: string, status: DynamicKeyStatus): Promise<void> {
    const key = (await this.read())[username];
    if (!key) {
      return;
    }
    if (status.status === 'ACTIVE' && !key.active) {
      await this.save(username, { ...key, active: true });
    } else if (status.available && status.status !== 'ACTIVE' && key.active) {
      // Removed from another session or reset by the institution: its codes no longer work.
      await this.forget(username);
    }
  }

  /** The code to show now; `null` while the current one was already used and the next has not started. */
  async currentCode(username: string, now = Date.now()): Promise<string | null> {
    const key = (await this.read())[username];
    const step = totpStep(now);
    return key?.active && step > key.usedStep ? totpCode(key.secret, step) : null;
  }

  /**
   * Milliseconds until this phone can answer a challenge: above 0 only after several operations in a row, because
   * the server accepts each code once.
   */
  async waitForCode(now = Date.now()): Promise<number> {
    const username = await this.secureStore.get<string>('username');
    const usedStep = (await this.read())[username ?? '']?.usedStep ?? 0;
    return Math.max(0, usedStep * TOTP_PERIOD_SECONDS * 1000 - now);
  }

  /**
   * Answers a TOTP challenge with the key of this phone, without asking the person anything: `null` when there is
   * no key or the server refuses the code. A refused code may have been typed before in online banking, so the next
   * step is tried once (the server accepts one step of clock drift).
   */
  async verifyChallenge(challengeId: string): Promise<string | null> {
    const username = await this.secureStore.get<string>('username');
    if (!username || !await this.hasKey(username)) {
      return null;
    }
    const current = totpStep(Date.now());
    for (const step of [current, current + 1]) {
      const key = (await this.read())[username];
      if (step <= key.usedStep) {
        continue;
      }
      await this.save(username, { ...key, usedStep: step });
      try {
        return (await this.stepUpService.verify(challengeId, await totpCode(key.secret, step))).stepUpToken;
      } catch (err) {
        if (!errorIs(apiErrorInfo(err), 'stepup.otp.invalid')) {
          throw err;
        }
      }
    }
    return null;
  }

  private async forget(username: string): Promise<void> {
    const keys = await this.read();
    delete keys[username];
    await this.secureStore.set(DYNAMIC_KEYS, keys);
  }

  private async save(username: string, key: StoredKey): Promise<void> {
    await this.secureStore.set(DYNAMIC_KEYS, { ...await this.read(), [username]: key });
  }

  private async read(): Promise<StoredKeys> {
    return await this.secureStore.get<StoredKeys>(DYNAMIC_KEYS) ?? {};
  }

  private withToken(stepUpToken: string) {
    return { ...silentRequest(), headers: { 'X-Step-Up-Token': stepUpToken } };
  }
}
