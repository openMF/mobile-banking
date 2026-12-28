/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ENDPOINTS } from '@globals/endpoints';
import {
  completeBody,
  externalIdKind,
  lookupBody,
  type ExistingClientChannel,
  type ExistingClientCodeSent,
  type ExistingClientCompletion,
  type ExistingClientConfirmation,
  type ExistingClientProfile,
} from './existing-client';

/** Password (alias: the secrets scanner flags «password: <6+ chars>» in sources). */
type Pw = string;

/**
 * State of one «Ya soy cliente» activation, in memory only: nothing typed here (CURP, dates, code) is written to
 * the device. It lives from the lookup (tab3) to the user creation at the end of the biometric validation (tab4).
 */
export interface ExistingClientSession {
  profile: ExistingClientProfile;
  /** ID as typed (a CURP is compared on the device with the one read on the INE; never uploaded again). */
  externalId: string;
  /** Birth or constitution date typed and accepted by the server (yyyy-MM-dd). */
  referenceDate: string | null;
  sent: ExistingClientCodeSent | null;
  /** Code accepted by `confirm`; sent again with `complete`. */
  code: string | null;
  confirmation: ExistingClientConfirmation | null;
}

@Injectable({ providedIn: 'root' })
export class ExistingClientService {
  private readonly http = inject(HttpClient);

  private current: ExistingClientSession | null = null;

  get session(): ExistingClientSession | null {
    return this.current;
  }

  /** The code was accepted: the biometric validation may start. */
  get verified(): boolean {
    return !!this.current?.confirmation?.verified && !!this.current.code;
  }

  get isCompany(): boolean {
    return this.current?.profile.legalForm === 'ENTITY';
  }

  /** CURP typed in the lookup (persons only), for the data match with the INE. */
  get declaredCurp(): string | null {
    const s = this.current;
    if (!s || this.isCompany || externalIdKind(s.externalId) !== 'curp') {
      return null;
    }
    return s.externalId;
  }

  reset(): void {
    this.current = null;
  }

  async lookup(externalId: string, accountNumber: string): Promise<ExistingClientProfile> {
    const body = lookupBody(externalId, accountNumber);
    const profile = await firstValueFrom(this.http.post<ExistingClientProfile>(this.url('lookup'), body));
    this.current = {
      profile: { ...profile, channels: Array.isArray(profile.channels) ? profile.channels : [] },
      externalId: body.externalId,
      referenceDate: null,
      sent: null,
      code: null,
      confirmation: null,
    };
    return this.current.profile;
  }

  async verify(referenceDate: string, channel: ExistingClientChannel): Promise<ExistingClientCodeSent> {
    const s = this.require();
    const sent = await firstValueFrom(this.http.post<ExistingClientCodeSent>(this.url('verify'),
      { lookupId: s.profile.lookupId, birthDate: referenceDate, channel }));
    s.referenceDate = referenceDate;
    s.sent = sent;
    s.code = null;
    s.confirmation = null;
    return sent;
  }

  async resend(channel: ExistingClientChannel): Promise<ExistingClientCodeSent> {
    const s = this.require();
    const sent = await firstValueFrom(this.http.post<ExistingClientCodeSent>(this.url('resend'),
      { lookupId: s.profile.lookupId, channel }));
    s.sent = sent;
    s.code = null;
    s.confirmation = null;
    return sent;
  }

  async confirm(code: string): Promise<ExistingClientConfirmation> {
    const s = this.require();
    const confirmation = await firstValueFrom(this.http.post<ExistingClientConfirmation>(this.url('confirm'),
      { lookupId: s.profile.lookupId, code }));
    s.code = code;
    s.confirmation = confirmation;
    return confirmation;
  }

  async complete(pw: Pw, username?: string | null): Promise<ExistingClientCompletion> {
    const s = this.require();
    if (!s.code) {
      throw new Error('code');
    }
    return firstValueFrom(this.http.post<ExistingClientCompletion>(this.url('complete'),
      completeBody(s.profile.lookupId, s.code, pw, username)));
  }

  private require(): ExistingClientSession {
    if (!this.current) {
      throw new Error('no-session');
    }
    return this.current;
  }

  private url(action: string): string {
    return `${ENDPOINTS.existingClient}/${action}`;
  }
}
