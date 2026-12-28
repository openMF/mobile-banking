/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { fromEvent, merge, Observable, Subject, Subscription, timer } from 'rxjs';
import { auditTime } from 'rxjs/operators';

/**
 * Default interrupt sources (same semantics as @ng-idle's DEFAULT_INTERRUPTSOURCES).
 * User activity on document/window resets the idle timer.
 */
export const DEFAULT_INTERRUPTSOURCES: Observable<any>[] = [
  fromEvent(document, 'mousemove', { passive: true }).pipe(auditTime(200)),
  fromEvent(document, 'keydown', { passive: true }).pipe(auditTime(200)),
  fromEvent(document, 'scroll', { passive: true }).pipe(auditTime(200)),
  fromEvent(document, 'touchstart', { passive: true }).pipe(auditTime(200)),
  fromEvent(document, 'touchmove', { passive: true }).pipe(auditTime(200)),
  fromEvent(document, 'click', { passive: true }).pipe(auditTime(200)),
];

/**
 * Drop-in replacement for @ng-idle/core's Idle service using only RxJS.
 * Provides session idle/timeout detection for the banking app.
 *
 * API matches @ng-idle/core Idle so authentication.service.ts needs no logic changes:
 *   setIdle(seconds)   - inactivity period before "idle start"
 *   setTimeout(seconds) - period after idle start before hard timeout
 *   setInterrupts(sources) - observables that reset the idle timer
 *   onIdleStart        - fires when user goes idle
 *   onIdleEnd          - fires when user returns from idle
 *   onTimeout          - fires when the timeout elapses
 *   onTimeoutWarning   - fires every second during timeout with remaining seconds
 *   isRunning()        - whether the timer is active
 *   resync()           - re-check against the wall clock (after the app was in the background)
 *   watch()            - start monitoring
 *   stop()             - stop monitoring
 */
@Injectable({ providedIn: 'root' })
export class IdleService {
  private idleTime = 1200; // seconds before idle starts

  private timeoutTime = 60; // seconds after idle start before timeout

  private state: 'idle' | 'timing_out' | 'interrupted' = 'interrupted';

  /** Wall-clock time (ms) of the last activity. Timers are derived from it, never counted down blindly. */
  private lastActivity = Date.now();

  private idleTimer?: Subscription;

  private timeoutTimer?: Subscription;

  private warningTimer?: Subscription;

  private interruptSubscription?: Subscription;

  private readonly onIdleStartSubject = new Subject<void>();

  private readonly onIdleEndSubject = new Subject<void>();

  private readonly onTimeoutSubject = new Subject<void>();

  private readonly onTimeoutWarningSubject = new Subject<number>();

  readonly onIdleStart: Observable<void> = this.onIdleStartSubject.asObservable();

  readonly onIdleEnd: Observable<void> = this.onIdleEndSubject.asObservable();

  readonly onTimeout: Observable<void> = this.onTimeoutSubject.asObservable();

  readonly onTimeoutWarning: Observable<number> =
    this.onTimeoutWarningSubject.asObservable();

  /** Seconds of inactivity before onIdleStart fires. */
  setIdle(seconds: number): void {
    this.idleTime = seconds;
  }

  /** Seconds after onIdleStart before onTimeout fires. */
  setTimeout(seconds: number): void {
    this.timeoutTime = seconds;
  }

  /** Observables (or EventTargets) that reset the idle timer when they emit. */
  setInterrupts(sources: Observable<any>[]): void {
    this.stopInterrupts();
    if (!sources || sources.length === 0) {
      return;
    }
    this.interruptSubscription = merge(...sources).subscribe(() =>
      this.onInterrupt()
    );
  }

  /** Whether the idle watcher is currently active. */
  isRunning(): boolean {
    return this.state !== 'interrupted';
  }

  /** Wall-clock time (ms) of the last user activity seen by this watcher. */
  get lastActivityAt(): number {
    return this.lastActivity;
  }

  /** Start monitoring for user inactivity. */
  watch(): void {
    this.state = 'idle';
    this.lastActivity = Date.now();
    this.schedule();
  }

  /**
   * Re-evaluates the timers against the wall clock (call it when the app comes back to the
   * foreground: WebView timers are frozen in the background, the clock is not).
   * @param lastActivityAt optional wall-clock time of the last activity known elsewhere
   */
  resync(lastActivityAt?: number): void {
    if (this.state === 'interrupted') {
      return;
    }
    if (Number.isFinite(lastActivityAt) && lastActivityAt > 0) {
      this.lastActivity = lastActivityAt;
    }
    this.schedule();
  }

  /** Stop monitoring and clear all timers/listeners. */
  stop(): void {
    this.state = 'interrupted';
    this.stopAllTimers();
    this.stopInterrupts();
    // Mirror @ng-idle behavior: drop all observers so stale callbacks don't fire
    (this.onIdleStartSubject as Subject<void>).observers.length = 0;
    (this.onIdleEndSubject as Subject<void>).observers.length = 0;
    (this.onTimeoutSubject as Subject<void>).observers.length = 0;
    (this.onTimeoutWarningSubject as Subject<number>).observers.length = 0;
  }

  /**
   * Arms the right timer for the time elapsed since the last activity (wall clock):
   * idle → warning countdown → timeout. When the idle timer fires it only re-checks,
   * so activity in between simply pushes the deadline (no timer churn on every touch).
   */
  private schedule(): void {
    this.stopAllTimers();
    const idleMs = this.idleTime * 1000;
    const totalMs = idleMs + this.timeoutTime * 1000;
    const elapsed = Date.now() - this.lastActivity;

    if (elapsed < idleMs) {
      if (this.state === 'timing_out') {
        this.state = 'idle';
        this.onIdleEndSubject.next();
      }
      this.state = 'idle';
      this.idleTimer = timer(idleMs - elapsed).subscribe(() => this.schedule());
      return;
    }

    if (this.state !== 'timing_out') {
      this.state = 'timing_out';
      this.onIdleStartSubject.next();
    }
    if (elapsed >= totalMs) {
      this.onTimeoutSubject.next();
      return;
    }

    // Countdown warning every second during the rest of the timeout window.
    let remaining = Math.ceil((totalMs - elapsed) / 1000);
    this.warningTimer = timer(0, 1000).subscribe(() => {
      if (this.state !== 'timing_out' || remaining < 0) {
        this.warningTimer?.unsubscribe();
        return;
      }
      this.onTimeoutWarningSubject.next(remaining);
      remaining -= 1;
    });

    // Hard timeout.
    this.timeoutTimer = timer(totalMs - elapsed).subscribe(() => {
      if (this.state === 'timing_out') {
        this.onTimeoutSubject.next();
      }
    });
  }

  /** Called when any interrupt source fires (user is active again). */
  private onInterrupt(): void {
    if (this.state === 'interrupted') {
      return;
    }
    this.lastActivity = Date.now();
    if (this.state === 'timing_out') {
      // Back from the warning: end it and start the cycle over.
      this.stopAllTimers();
      this.state = 'idle';
      this.onIdleEndSubject.next();
      this.schedule();
    }
    // While idle, the pending timer re-checks the deadline when it fires.
  }

  private stopIdleTimer(): void {
    this.idleTimer?.unsubscribe();
    this.idleTimer = undefined;
  }

  private stopAllTimers(): void {
    this.stopIdleTimer();
    this.timeoutTimer?.unsubscribe();
    this.warningTimer?.unsubscribe();
    this.timeoutTimer = undefined;
    this.warningTimer = undefined;
  }

  private stopInterrupts(): void {
    this.interruptSubscription?.unsubscribe();
    this.interruptSubscription = undefined;
  }
}
