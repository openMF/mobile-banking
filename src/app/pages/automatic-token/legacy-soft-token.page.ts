/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';

/**
 * Hoja «Confirma la operación» (antes, la pantalla «Clave Dinámica» simulada).
 * Se usa en pantallas que no son transferencias (cambio de teléfono, email, límites, órdenes de pago, etc.).
 * Solo pide confirmación: NO valida ningún código contra el servidor, y por eso ya no dice que lo haga.
 * Contrato: dismiss({ accept: boolean }).
 * Se abre con cssClass 'confirm-sheet-modal'. Solo pide confirmar: no es un segundo factor.
 */
@Component({
    selector: 'app-legacy-soft-token',
    templateUrl: './legacy-soft-token.page.html',
    styleUrls: ['./legacy-soft-token.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LegacySoftTokenPage implements OnInit {

  public accepting = false;

  constructor(private modalController: ModalController, private cdr: ChangeDetectorRef) { }

  ngOnInit() {
    // Evita confirmar con el mismo toque que abrió la hoja
    setTimeout(() => {
      this.accepting = true;
      this.cdr.markForCheck();
    }, 400);
  }

  onAccept() {
    if (!this.accepting) {
      return;
    }
    this.modalController.dismiss({ accept: true });
  }

  onCancel() {
    this.modalController.dismiss({ accept: false });
  }
}
