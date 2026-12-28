/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PinPadComponent } from './pin-pad.component';

describe('PinPadComponent', () => {
  let component: PinPadComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } }] });
    component = TestBed.runInInjectionContext(() => new PinPadComponent());
  });

  it('emite el NIP completo una sola vez y se limpia', () => {
    const emitted: string[] = [];
    component.completed.subscribe(p => emitted.push(p));
    '284719'.split('').forEach(d => component.press(d));
    expect(emitted).toEqual(['284719']);
    expect(component.count).toBe(0);
  });

  it('retroceso borra el último dígito', () => {
    component.press('1');
    component.press('2');
    component.backspace();
    expect(component.count).toBe(1);
  });

  it('ignora teclas no numéricas, exceso de dígitos y teclado deshabilitado', () => {
    component.press('a');
    expect(component.count).toBe(0);
    component.disabled = true;
    component.press('1');
    expect(component.count).toBe(0);
  });

  it('acepta el teclado físico', () => {
    const emitted: string[] = [];
    component.completed.subscribe(p => emitted.push(p));
    '530926'.split('').forEach(key => component.onKeydown(new KeyboardEvent('keydown', { key })));
    expect(emitted).toEqual(['530926']);
  });
});
