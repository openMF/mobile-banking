/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { Storage } from '@ionic/storage-angular';
import { MenuController, NavController, ToastController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { ClientsService } from '@services/clients/clients.service';
import { HelpersService, SessionWarningRef } from '@services/helpers/helpers.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import {
  AuthenticationService,
  SESSION_IDLE_LIMIT_SECONDS,
  SESSION_LAST_ACTIVITY_KEY,
  isSessionFresh
} from './authentication.service';
import { IdleService } from './idle.service';
import { UserService } from './user.service';

describe('Sesión: inactividad de 5 minutos y recuperación', () => {
  const NOW = Date.UTC(2026, 11, 21, 18, 0, 0);
  const LIMIT_MS = SESSION_IDLE_LIMIT_SECONDS * 1000;

  let service: AuthenticationService;
  let secure: Record<string, unknown>;
  let stored: Record<string, unknown>;
  let idle: jasmine.SpyObj<IdleService>;
  let userService: UserService;

  beforeEach(() => {
    secure = {};
    stored = {};
    idle = jasmine.createSpyObj('IdleService', ['stop', 'watch', 'isRunning', 'setIdle', 'setTimeout', 'setInterrupts', 'resync']);
    userService = { } as UserService;
    TestBed.configureTestingModule({
      providers: [
        AuthenticationService,
        { provide: HttpClient, useValue: {} },
        { provide: Storage, useValue: {
          get: (k: string) => Promise.resolve(stored[k] ?? null),
          set: (k: string, v: unknown) => { stored[k] = v; return Promise.resolve(); },
          remove: () => Promise.resolve(),
          clear: () => Promise.resolve()
        } },
        { provide: SecureStoreService, useValue: { get: (k: string) => Promise.resolve(secure[k] ?? null), set: () => Promise.resolve(), remove: () => Promise.resolve(), clear: () => Promise.resolve() } },
        { provide: ToastController, useValue: {} },
        { provide: ClientsService, useValue: { clearAccountsCache: () => Promise.resolve() } },
        { provide: NavController, useValue: jasmine.createSpyObj('NavController', ['navigateRoot']) },
        { provide: UserService, useValue: userService },
        { provide: IdleService, useValue: idle },
        { provide: HelpersService, useValue: {} },
        { provide: MenuController, useValue: { enable: () => Promise.resolve() } },
        { provide: TranslateService, useValue: {} }
      ]
    });
    service = TestBed.inject(AuthenticationService);
    spyOn(service, 'logout').and.callFake(async () => {
      service.authState.next(false);
    });
    spyOn(service, 'cleanAllModals');
  });

  describe('isSessionFresh', () => {
    it('vigente antes de 5 minutos, vencida a los 5 minutos', () => {
      expect(isSessionFresh(NOW - 1000, NOW)).toBeTrue();
      expect(isSessionFresh(NOW - LIMIT_MS + 1, NOW)).toBeTrue();
      expect(isSessionFresh(NOW - LIMIT_MS, NOW)).toBeFalse();
    });
    it('sin hora o con el reloj atrasado no es vigente', () => {
      expect(isSessionFresh(0, NOW)).toBeFalse();
      expect(isSessionFresh(Number.NaN, NOW)).toBeFalse();
      expect(isSessionFresh(NOW + 60000, NOW)).toBeFalse();
    });
    it('el aviso sale a los 4:30 y el cierre a los 5:00', () => {
      expect(service.timetoSessionAlert + service.timetoSessionClose).toBe(SESSION_IDLE_LIMIT_SECONDS);
    });
  });

  describe('aviso «¿Sigues ahí?»', () => {
    let start: Subject<void>, end: Subject<void>, warning: Subject<number>, timeout: Subject<void>;
    let ref: jasmine.SpyObj<SessionWarningRef>;
    let open: jasmine.Spy;

    beforeEach(() => {
      start = new Subject(); end = new Subject(); warning = new Subject(); timeout = new Subject();
      Object.assign(idle, { onIdleStart: start, onIdleEnd: end, onTimeout: timeout, onTimeoutWarning: warning });
      ref = jasmine.createSpyObj('SessionWarningRef', ['update', 'close']);
      open = jasmine.createSpy('openSessionWarning').and.returnValue(ref);
      TestBed.inject(HelpersService).openSessionWarning = open;
      service.authState.next(true);
      service.startIdleTimer();
      start.next();
    });

    const choose = (choice: string) => open.calls.mostRecent().args[1](choice);

    it('se abre con 30 segundos, cuenta hacia atrás y se cierra al volver', () => {
      expect(open).toHaveBeenCalledOnceWith(30, jasmine.any(Function));
      warning.next(12);
      expect(ref.update).toHaveBeenCalledOnceWith(12);
      end.next();
      expect(ref.close).toHaveBeenCalled();
      expect(service.sessionAlert).toBeNull();
    });

    it('«Seguir en la app» cierra el aviso y reinicia los 5 minutos', async () => {
      await choose('stay');
      expect(ref.close).toHaveBeenCalled();
      expect(idle.resync).toHaveBeenCalledWith(service.lastActivityAt);
      expect(stored[SESSION_LAST_ACTIVITY_KEY]).toBe(service.lastActivityAt);
      expect(service.logout).not.toHaveBeenCalled();
    });

    it('«Cerrar sesión» cierra la sesión de inmediato', async () => {
      await choose('logout');
      expect(ref.close).toHaveBeenCalled();
      expect(service.logout).toHaveBeenCalled();
    });

    it('si la sesión termina por otra causa, el aviso no se queda abierto', () => {
      service.stopIdleTimer();
      expect(ref.close).toHaveBeenCalled();
    });
  });

  describe('restoreSession (Android cerró la app)', () => {
    beforeEach(() => {
      secure.token = 'access';
      secure['personal-info'] = { displayName: 'Ana Pérez', uniqueId: 'CURP1' };
      secure.username = 'ana';
      secure['last-client'] = 'Ana Pérez';
    });

    it('recupera la sesión si la última actividad fue hace menos de 5 minutos', async () => {
      stored[SESSION_LAST_ACTIVITY_KEY] = NOW - 2 * 60000;
      expect(await service.restoreSession(NOW)).toBeTrue();
      expect(service.authState.value).toBeTrue();
      expect(service.lastActivityAt).toBe(NOW - 2 * 60000);
      expect(userService.displayName).toBe('Ana Pérez');
      expect(service.logout).not.toHaveBeenCalled();
    });

    it('cierra la sesión vencida (también en el servidor) y no la recupera', async () => {
      stored[SESSION_LAST_ACTIVITY_KEY] = NOW - 6 * 60000;
      expect(await service.restoreSession(NOW)).toBeFalse();
      expect(service.logout).toHaveBeenCalled();
      expect(service.authState.value).toBeFalse();
    });

    it('sin hora de actividad guardada no recupera', async () => {
      expect(await service.restoreSession(NOW)).toBeFalse();
      expect(service.logout).toHaveBeenCalled();
    });

    it('sin token no hay nada que recuperar ni cerrar', async () => {
      delete secure.token;
      expect(await service.restoreSession(NOW)).toBeFalse();
      expect(service.logout).not.toHaveBeenCalled();
    });
  });

  describe('checkInactivity (vuelve a primer plano)', () => {
    beforeEach(() => service.authState.next(true));

    it('menos de 5 minutos en segundo plano: sigue la sesión y reajusta el temporizador', async () => {
      service.lastActivityAt = NOW - 4 * 60000;
      expect(await service.checkInactivity(NOW)).toBeFalse();
      expect(idle.resync).toHaveBeenCalledWith(NOW - 4 * 60000);
      expect(service.logout).not.toHaveBeenCalled();
    });

    it('5 minutos o más: cierra la sesión', async () => {
      service.lastActivityAt = NOW - 5 * 60000;
      expect(await service.checkInactivity(NOW)).toBeTrue();
      expect(service.logout).toHaveBeenCalled();
    });

    it('sin sesión no hace nada', async () => {
      service.authState.next(false);
      expect(await service.checkInactivity(NOW)).toBeFalse();
      expect(service.logout).not.toHaveBeenCalled();
    });
  });

  it('markActivity guarda en storage como mucho cada 15 s y al forzar', async () => {
    service.authState.next(true);
    await service.markActivity(true);
    const first = stored[SESSION_LAST_ACTIVITY_KEY];
    expect(first).toEqual(jasmine.any(Number));
    stored[SESSION_LAST_ACTIVITY_KEY] = 'sentinel';
    await service.markActivity();
    expect(stored[SESSION_LAST_ACTIVITY_KEY]).toBe('sentinel');
    await service.persistLastActivity();
    expect(stored[SESSION_LAST_ACTIVITY_KEY]).toBe(service.lastActivityAt);
  });
});
