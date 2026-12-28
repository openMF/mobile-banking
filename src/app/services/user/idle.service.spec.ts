/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Subject } from 'rxjs';
import { IdleService } from './idle.service';

describe('IdleService (reloj de pared)', () => {
  const T0 = Date.UTC(2026, 11, 21, 18, 0, 0);
  let idle: IdleService;
  let activity: Subject<void>;
  let events: string[];

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(T0));
    idle = new IdleService();
    activity = new Subject<void>();
    events = [];
    idle.setIdle(270);
    idle.setTimeout(30);
    idle.setInterrupts([activity]);
    idle.onIdleStart.subscribe(() => events.push('start'));
    idle.onIdleEnd.subscribe(() => events.push('end'));
    idle.onTimeout.subscribe(() => events.push('timeout'));
    idle.watch();
  });

  afterEach(() => {
    idle.stop();
    jasmine.clock().uninstall();
  });

  it('aviso a los 270 s y cierre a los 300 s sin actividad', () => {
    jasmine.clock().tick(269000);
    expect(events).toEqual([]);
    jasmine.clock().tick(1000);
    expect(events).toEqual(['start']);
    jasmine.clock().tick(30000);
    expect(events).toEqual(['start', 'timeout']);
  });

  it('la actividad aplaza el cierre, también después del primer toque (antes se quedaba sin vigilar)', () => {
    jasmine.clock().tick(200000);
    activity.next();
    jasmine.clock().tick(200000);
    activity.next();
    jasmine.clock().tick(269000);
    expect(events).toEqual([]);
    jasmine.clock().tick(1000);
    expect(events).toEqual(['start']);
    expect(idle.isRunning()).toBeTrue();
  });

  it('tocar durante el aviso lo termina y reinicia el ciclo', () => {
    jasmine.clock().tick(280000);
    activity.next();
    expect(events).toEqual(['start', 'end']);
    jasmine.clock().tick(30000);
    expect(events).toEqual(['start', 'end']);
  });

  it('resync: con 5 minutos o más desde la última actividad cierra de inmediato', () => {
    // Timers congelados en segundo plano: solo avanza el reloj.
    jasmine.clock().mockDate(new Date(T0 + 301000));
    idle.resync();
    expect(events).toEqual(['start', 'timeout']);
  });

  it('resync: entre 4:30 y 5:00 muestra el aviso con el tiempo que queda', () => {
    const warnings: number[] = [];
    idle.onTimeoutWarning.subscribe(n => warnings.push(n));
    jasmine.clock().mockDate(new Date(T0 + 290000));
    idle.resync();
    jasmine.clock().tick(0);
    expect(events).toEqual(['start']);
    expect(warnings[0]).toBe(10);
  });
});
