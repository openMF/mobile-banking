/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';

export type AuthAlertKind = 'credentials' | 'session' | 'unknown';

/**
 * Inline sign-in error for Login and second-login (replaces the "Acceso Incorrecto" dialog).
 * `context` adapts the wording: 'login' (username + password) or 'relogin' (password only).
 */
@Component({
    selector: 'app-auth-alert',
    templateUrl: './auth-alert.component.html',
    styleUrls: ['./auth-alert.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AuthAlertComponent {
  @Input() kind: AuthAlertKind = 'credentials';

  @Input() context: 'login' | 'relogin' = 'login';

  /** Second-login only: attempts left before switching to username + password. */
  @Input() attemptsLeft: number | null = null;

  @Output() dismiss = new EventEmitter<void>();

  get title(): string {
    return this.kind === 'session' ? 'You already have an active session'
      : this.kind === 'unknown' ? "We couldn't sign you in right now"
      : "We couldn't sign you in";
  }

  get message(): string {
    if (this.kind === 'session') {
      return 'For your security only one session is allowed at a time. Close the other session and try again.';
    }
    if (this.kind === 'unknown') {
      return 'Please try again in a few minutes.';
    }
    return this.context === 'relogin'
      ? "The password isn't correct. Check it and try again."
      : "The username or password don't match. Check them and try again.";
  }
}
