/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { NavController, Platform } from '@ionic/angular/lazy';
import { merge, Subscription } from 'rxjs';
import { AuthenticationService } from '@services/user/authentication.service';
import { DEFAULT_INTERRUPTSOURCES } from '@services/user/idle.service';

/** Qué hacer con el «atrás» de Android (botón, gesto de deslizar desde el borde) cuando nadie más lo atendió. */
export type BackAction = 'pop' | 'home' | 'login' | 'minimize';

/** Pantallas raíz: desde ellas «atrás» manda la app a segundo plano (nunca la cierra). */
const ROOT_URLS = ['/dashboard', '/login', '/second-login'];

/**
 * Decide el «atrás» de Android cuando no hay modal, alerta ni menú abiertos (esos se cierran antes,
 * con mayor prioridad de Ionic).
 * - Hay página anterior en la pila → `pop` (la regresa Ionic).
 * - Pantalla raíz → `minimize`: la app pasa a segundo plano con la sesión abierta.
 * - Cualquier otra pantalla sin historial (abierta con navigateRoot) → Inicio, o Login sin sesión.
 */
export function backAction(canGoBack: boolean, url: string, isAuthenticated: boolean): BackAction {
  if (canGoBack) {
    return 'pop';
  }
  const path = (url || '/').split('?')[0].split('#')[0];
  if (ROOT_URLS.includes(path) || path === '/') {
    return 'minimize';
  }
  return isAuthenticated ? 'home' : 'login';
}

/**
 * Ciclo de vida de la sesión en el dispositivo.
 *
 * Antes no había `@capacitor/app`: el «atrás» de Android (incluido el gesto de deslizar desde el borde)
 * llegaba directo a la Activity, que se cerraba; al volver la app arrancaba de cero y pedía la contraseña.
 * Ahora:
 * - «Atrás» regresa a la pantalla anterior; en la raíz manda la app a segundo plano (nunca la cierra).
 * - La sesión solo termina si la persona cierra sesión o pasan 5 minutos sin actividad, contando el
 *   tiempo en segundo plano (reloj de pared, no temporizadores que Android congela).
 * - Si Android cerró el proceso, al reabrir antes de 5 minutos la sesión se recupera.
 */
@Injectable({ providedIn: 'root' })
export class SessionLifecycleService {
  private readonly platform = inject(Platform);

  private readonly router = inject(Router);

  private readonly navCtrl = inject(NavController);

  private readonly auth = inject(AuthenticationService);

  private started = false;

  private activitySub?: Subscription;

  /**
   * Arranque en frío: recupera la sesión vigente y entra a Inicio sin pedir la contraseña.
   * @returns `true` si la sesión se recuperó.
   */
  async restoreOnLaunch(): Promise<boolean> {
    try {
      const restored = await this.auth.restoreSession();
      if (restored) {
        await this.navCtrl.navigateRoot(['/dashboard']);
      }
      return restored;
    } catch {
      return false;
    }
  }

  /**
   * Conecta «atrás», primer/segundo plano y actividad. Una sola vez por arranque.
   * @param canGoBack si el router-outlet principal tiene una página anterior
   */
  init(canGoBack: () => boolean): void {
    if (this.started) {
      return;
    }
    this.started = true;

    // Con un listener de JS, el plugin intercepta el «atrás» nativo y lo entrega a Ionic
    // (evento `backbutton`), en lugar de dejar que Android cierre la Activity.
    App.addListener('backButton', () => undefined).catch(() => undefined);

    // Prioridad 1: después de modales (100), alertas y menú (99); antes de NavController (0).
    this.platform.backButton.subscribeWithPriority(1, processNextHandler => {
      const action = backAction(canGoBack(), this.router.url, this.auth.isAuthenticated());
      switch (action) {
        case 'pop':
          processNextHandler();
          break;
        case 'home':
          this.navCtrl.navigateBack(['/dashboard']);
          break;
        case 'login':
          this.navCtrl.navigateBack(['/login']);
          break;
        default:
          App.minimizeApp().catch(() => undefined);
      }
    });

    App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        this.auth.checkInactivity().catch(() => undefined);
      } else {
        this.auth.persistLastActivity().catch(() => undefined);
      }
    }).catch(() => undefined);

    this.activitySub = merge(...DEFAULT_INTERRUPTSOURCES).subscribe(() => {
      this.auth.markActivity().catch(() => undefined);
    });
  }

  /** Solo para pruebas. */
  stop(): void {
    this.activitySub?.unsubscribe();
    this.started = false;
  }
}
