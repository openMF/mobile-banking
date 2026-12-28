/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Mensaje de estado dentro de la pantalla (sin alertas modales): error de carga, servicio parcial o aviso.
 * - `layout="block"`: ocupa el área de contenido (error que impide usar la pantalla).
 * - `layout="inline"`: franja compacta dentro de una sección (algo opcional no cargó; la pantalla sigue).
 * Los textos llegan como claves de i18n.
 */
@Component({
  selector: 'app-state-message',
  templateUrl: './state-message.component.html',
  styleUrls: ['./state-message.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class StateMessageComponent {
  @Input() layout: 'block' | 'inline' = 'block';

  @Input() tone: 'error' | 'warning' | 'info' = 'error';

  @Input() title = '';

  @Input() message = '';

  @Input() primaryLabel = '';

  @Input() secondaryLabel = '';

  @Input() busy = false;

  @Output() primary = new EventEmitter<void>();

  @Output() secondary = new EventEmitter<void>();

  get icon(): string {
    return this.tone === 'error' ? 'cloud-offline-outline' : this.tone === 'warning' ? 'alert-circle-outline' : 'information-circle-outline';
  }
}
