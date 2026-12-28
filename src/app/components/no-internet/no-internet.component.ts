/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, Input, OnDestroy, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { Network } from '@capacitor/network';
import { BehaviorSubject, Subscription } from 'rxjs';

export type ConnectivityStatus = 'offline' | 'online';

/**
 * "Sin conexión a internet" dialog. Opened by HelpersService.showNoInternet().
 * - Reintentar checks the real network state.
 * - When the connection comes back (status$ → 'online', or a successful retry) it shows
 *   "Conexión restablecida" and closes itself.
 */
@Component({
    selector: 'app-no-internet',
    templateUrl: './no-internet.component.html',
    styleUrls: ['./no-internet.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class NoInternetComponent implements OnInit, OnDestroy {
  /** Pushed by HelpersService when the app detects that the connection is back. */
  @Input() status$: BehaviorSubject<ConnectivityStatus>;

  public restored = false;
  public checking = false;
  public stillOffline = false;
  private sub: Subscription;
  private closeTimer: any;
  private stillOfflineTimer: any;

  constructor(private modalController: ModalController, private cdr: ChangeDetectorRef) {}

  ngOnInit() {
    this.sub = this.status$?.subscribe(status => {
      if (status === 'online') {
        this.showRestored();
      }
    });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    clearTimeout(this.closeTimer);
    clearTimeout(this.stillOfflineTimer);
  }

  public async retry() {
    if (this.checking || this.restored) {
      return;
    }
    this.checking = true;
    this.stillOffline = false;
    this.cdr.markForCheck();
    const [status] = await Promise.all([
      Network.getStatus().catch(() => ({ connected: navigator.onLine })),
      new Promise(resolve => setTimeout(resolve, 700)) // keep the check visible long enough to read
    ]);
    this.checking = false;
    if (status.connected) {
      this.showRestored();
    } else {
      this.stillOffline = true;
      clearTimeout(this.stillOfflineTimer);
      this.stillOfflineTimer = setTimeout(() => { this.stillOffline = false; this.cdr.markForCheck(); }, 2600);
    }
    this.cdr.markForCheck();
  }

  public close() {
    this.modalController.dismiss(null, 'close').catch(() => {});
  }

  private showRestored() {
    if (this.restored) {
      return;
    }
    this.restored = true;
    this.checking = false;
    this.stillOffline = false;
    this.cdr.markForCheck();
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.closeTimer = setTimeout(() => this.modalController.dismiss(null, 'online').catch(() => {}), reduce ? 900 : 1500);
  }
}
