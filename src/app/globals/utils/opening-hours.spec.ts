/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { formatMinutes, openState, parseOpeningHours, summarizeWeek } from './opening-hours';

const NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const summary = (text: string | null) => summarizeWeek(parseOpeningHours(text), d => NAMES[d]);

/** Real value from /self/offices/312/services (CPO-HORARIO-PUBLICO). */
const PUBLIC = 'LUN-VIE 08:00-15:00; SÁB 09:00-12:45';

describe('Horario de sucursal: lectura', () => {
  it('formato del servidor', () => {
    expect(summary(PUBLIC)).toBe('Lun–Vie 08:00–15:00 · Sáb 09:00–12:45');
    expect(summary('LUN-VIE 08:00-15:30; SÁB 09:00-13:00')).toBe('Lun–Vie 08:00–15:30 · Sáb 09:00–13:00');
  });

  it('variantes: «A», varios rangos, listas de días, sin acentos y semana que cruza el domingo', () => {
    expect(summary('LUN A VIE 9:00 A 14:00 Y 16:00-18:00')).toBe('Lun–Vie 09:00–14:00, 16:00–18:00');
    expect(summary('LUN, MIE, VIE 10:00-13:00')).toBe('Lun 10:00–13:00 · Mié 10:00–13:00 · Vie 10:00–13:00');
    expect(summary('VIE-LUN 10:00-12:00')).toBe('Lun 10:00–12:00 · Vie–Dom 10:00–12:00');
  });

  it('sin horario legible -> null', () => {
    expect(parseOpeningHours(null)).toBeNull();
    expect(parseOpeningHours('')).toBeNull();
    expect(parseOpeningHours('CERRADO')).toBeNull();
    expect(parseOpeningHours('LUN-VIE 15:00-08:00')).toBeNull(); // cierre antes de apertura
  });

  it('formatMinutes', () => {
    expect(formatMinutes(480)).toBe('08:00');
    expect(formatMinutes(765)).toBe('12:45');
  });
});

describe('Horario de sucursal: abierto o cerrado (hora de Ciudad de México, UTC-6)', () => {
  const week = parseOpeningHours(PUBLIC);
  // 2026-12-08 es martes.
  const at = (iso: string) => openState(week, new Date(iso));

  it('abierto y cuándo cierra', () => {
    expect(at('2026-12-08T16:00:00Z')).toEqual({ kind: 'open', closesAt: 900, closingSoon: false }); // 10:00
  });

  it('cierra pronto en la última hora', () => {
    expect(at('2026-12-08T20:30:00Z')).toEqual({ kind: 'open', closesAt: 900, closingSoon: true }); // 14:30
  });

  it('cerrado antes de abrir: abre hoy', () => {
    expect(at('2026-12-08T13:00:00Z')).toEqual({ kind: 'closed', opensAt: 480, inDays: 0, day: 2 }); // 07:00
  });

  it('cerrado después de cerrar: abre mañana', () => {
    expect(at('2026-12-08T21:00:00Z')).toEqual({ kind: 'closed', opensAt: 480, inDays: 1, day: 3 }); // 15:00 en punto
  });

  it('viernes en la tarde: abre el sábado a las 09:00', () => {
    expect(at('2026-12-11T22:00:00Z')).toEqual({ kind: 'closed', opensAt: 540, inDays: 1, day: 6 });
  });

  it('sábado después de las 12:45: abre el lunes', () => {
    expect(at('2026-12-12T19:00:00Z')).toEqual({ kind: 'closed', opensAt: 480, inDays: 2, day: 1 });
  });

  it('usa la hora de la sucursal aunque el teléfono esté en otra zona: lunes 23:00 en CDMX ya es martes en UTC', () => {
    expect(at('2026-12-08T05:00:00Z')).toEqual({ kind: 'closed', opensAt: 480, inDays: 1, day: 2 });
  });

  it('sin horario -> unknown', () => {
    expect(openState(null, new Date())).toEqual({ kind: 'unknown' });
  });
});
