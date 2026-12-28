/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, HostListener, Input, OnDestroy, Output, inject } from '@angular/core';

/**
 * Teclado numérico del NIP de transacciones (6 dígitos).
 *
 * - Teclado propio (no el del sistema): sin autocompletado, sin sugerencias, sin caché del teclado.
 * - Los dígitos viven solo en memoria de este componente; se emiten una sola vez al completar y se borran.
 * - Nunca se muestran: solo puntos. Lector de pantalla: anuncia cuántos dígitos van, nunca cuáles.
 */
@Component({
  selector: 'app-pin-pad',
  templateUrl: './pin-pad.component.html',
  styleUrls: ['./pin-pad.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class PinPadComponent implements OnDestroy {
  /** Número de dígitos. */
  @Input() length = 6;

  /** Mensaje de error a mostrar bajo los puntos (ya traducido o llave). */
  @Input() error: string | null = null;

  /** Bloquea el teclado (p. ej. mientras se verifica). */
  @Input() disabled = false;

  /** Texto del botón secundario de la esquina inferior izquierda (p. ej. «¿Olvidaste tu NIP?»); vacío = sin botón. */
  @Input() secondaryLabel = '';

  /** Emite el NIP completo una sola vez; el teclado se limpia enseguida. */
  @Output() completed = new EventEmitter<string>();

  /** Se pulsó el botón secundario. */
  @Output() secondary = new EventEmitter<void>();

  /** Cambió el número de dígitos capturados (para limpiar errores, etc.). */
  @Output() lengthChange = new EventEmitter<number>();

  public readonly keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  private digits: string[] = [];

  private readonly cdr = inject(ChangeDetectorRef);

  get count(): number {
    return this.digits.length;
  }

  get slots(): number[] {
    return Array.from({ length: this.length }, (_, i) => i);
  }

  /** Agrega un dígito; al completar emite y limpia. */
  press(key: string): void {
    if (this.disabled || this.digits.length >= this.length || !/^[0-9]$/.test(key)) {
      return;
    }
    this.digits.push(key);
    this.lengthChange.emit(this.digits.length);
    if (this.digits.length === this.length) {
      const pin = this.digits.join('');
      this.clear();
      this.completed.emit(pin);
    }
    this.cdr.markForCheck();
  }

  /** Borra el último dígito. */
  backspace(): void {
    if (this.disabled || !this.digits.length) {
      return;
    }
    this.digits.pop();
    this.lengthChange.emit(this.digits.length);
    this.cdr.markForCheck();
  }

  /** Borra todo (también al destruirse). */
  clear(): void {
    this.digits.fill('');
    this.digits = [];
    this.cdr.markForCheck();
  }

  /** Teclado físico (emulador, tabletas con teclado): dígitos y retroceso. */
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (this.disabled) {
      return;
    }
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      this.press(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      this.backspace();
    }
  }

  ngOnDestroy(): void {
    this.clear();
  }
}
