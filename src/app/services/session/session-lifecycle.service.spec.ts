/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { backAction } from './session-lifecycle.service';

describe('backAction («atrás» de Android, botón o gesto)', () => {
  it('con página anterior, regresa', () => {
    expect(backAction(true, '/transfers', true)).toBe('pop');
  });

  it('en Inicio o Login manda la app a segundo plano, nunca la cierra', () => {
    expect(backAction(false, '/dashboard', true)).toBe('minimize');
    expect(backAction(false, '/dashboard?tab=1', true)).toBe('minimize');
    expect(backAction(false, '/login', false)).toBe('minimize');
    expect(backAction(false, '/', false)).toBe('minimize');
  });

  it('en otra pantalla sin historial va a Inicio (o a Login sin sesión)', () => {
    expect(backAction(false, '/transfers', true)).toBe('home');
    expect(backAction(false, '/settings/transaction-pin', true)).toBe('home');
    expect(backAction(false, '/forgot-password', false)).toBe('login');
  });
});
