/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, HostListener, Input } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

/** Button pressed in the notice. */
export type SessionWarningChoice = 'stay' | 'logout';

/** Length of the circle of the countdown (r = 44), so that the ring empties with the seconds. */
const RING_LENGTH = 2 * Math.PI * 44;

/**
 * «¿Sigues ahí?»: notice before the session closes for inactivity. Opened by HelpersService.openSessionWarning()
 * (AuthenticationService decides when). Inside the card only the buttons decide; a touch outside keeps the session.
 */
@Component({
  selector: 'app-session-warning',
  templateUrl: './session-warning.component.html',
  styleUrls: ['./session-warning.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class SessionWarningComponent {

  /** Seconds left; pushed every second while the notice is open. */
  @Input() seconds$!: BehaviorSubject<number>;

  /** Seconds when the notice opened (a full ring). */
  @Input() total = 30;

  readonly ringLength = RING_LENGTH;

  /** Answer of the person; called at once, without waiting for the closing animation. */
  @Input() choose: (choice: SessionWarningChoice) => void = () => undefined;

  /**
   * Every touch counts as activity and closes the notice (IdleService listens on `document`): without this, the
   * touch on «Cerrar sesión» would keep the session and could close the notice before the click arrives.
   */
  @HostListener('touchstart', ['$event'])
  @HostListener('touchmove', ['$event'])
  @HostListener('mousemove', ['$event'])
  @HostListener('keydown', ['$event'])
  @HostListener('click', ['$event'])
  keepInside(event: Event) {
    event.stopPropagation();
  }

  ringOffset(seconds: number): number {
    const left = Math.min(1, Math.max(0, seconds / (this.total || 1)));
    return RING_LENGTH * (1 - left);
  }
}
