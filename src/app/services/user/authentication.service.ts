/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { silentRequest } from '@globals/http-context';
import { LANGUAGE_STORAGE_KEY } from '@services/language/language.service';
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, map } from 'rxjs';
import { ENDPOINTS, TENANT_HEADERS } from '@globals/endpoints';
import { Storage } from '@ionic/storage-angular';
import { ToastController, NavController, MenuController } from '@ionic/angular/lazy';
import { ClientsService } from '@services/clients/clients.service';
import { UserService } from './user.service';
import { User } from '@globals/interfaces/user';
import { LoginInfo } from '@globals/interfaces/login-info';
import { PersonalInfo } from '@globals/interfaces/personal-info';
import { IdleService, DEFAULT_INTERRUPTSOURCES } from './idle.service';
import { HelpersService, SessionWarningRef } from '@services/helpers/helpers.service';
import { SessionWarningChoice } from '@components/session-warning/session-warning.component';
import { environment } from '@env';
import { TranslateService } from '@ngx-translate/core';
import { CryptoService } from '@globals/utils/crypto.service';
import { DYNAMIC_KEYS, SecureStoreService, SECURE_MIGRATION_FLAG } from '@services/secure-store/secure-store.service';

/**
 * Inactividad máxima de una sesión: pasado este tiempo sin tocar la app (en primer plano o en segundo
 * plano, aun si Android cerró el proceso) se cierra la sesión y se pide la contraseña otra vez.
 */
export const SESSION_IDLE_LIMIT_SECONDS = 300;

/** Segundos de cuenta regresiva del aviso «¿Sigues ahí?» antes del cierre. */
export const SESSION_WARNING_SECONDS = 30;

/** Ionic Storage: hora (ms) de la última actividad; no es dato sensible y se borra al cerrar sesión. */
export const SESSION_LAST_ACTIVITY_KEY = 'session-last-activity';

/** Escribe la última actividad en storage como mucho cada 15 s (además de al ir a segundo plano). */
const ACTIVITY_PERSIST_INTERVAL_MS = 15000;

/**
 * `true` si la última actividad fue hace menos del límite. Un reloj que retrocedió (now < last)
 * o una hora inválida NO cuentan como sesión vigente.
 */
export function isSessionFresh(lastActivityAt: number, now: number, limitSeconds = SESSION_IDLE_LIMIT_SECONDS): boolean {
  if (!Number.isFinite(lastActivityAt) || lastActivityAt <= 0) {
    return false;
  }
  const elapsed = now - lastActivityAt;
  return elapsed >= 0 && elapsed < limitSeconds * 1000;
}

@Injectable({
  providedIn: 'root'
})
export class AuthenticationService {
  /** Aviso a los 4:30 de inactividad y cierre a los 5:00 (SESSION_IDLE_LIMIT_SECONDS). */
  timetoSessionAlert = SESSION_IDLE_LIMIT_SECONDS - SESSION_WARNING_SECONDS;
  timetoSessionClose = SESSION_WARNING_SECONDS;

  /** Hora (ms, reloj de pared) de la última actividad de la persona en esta sesión. */
  lastActivityAt = 0;

  private lastActivityPersistedAt = 0;

  /** Aviso «¿Sigues ahí?» en pantalla, o null. */
  sessionAlert: SessionWarningRef | null = null;
  authState = new BehaviorSubject(false);
  currentUserSubject = new BehaviorSubject<any>(null);
  timedOut = false;
  lastPing?: Date = null;
  title = 'angular-idle-timeout';
  /** Una sola promesa de refresh en vuelo para peticiones concurrentes. */
  private refreshInFlight: Promise<void> | null = null;

  constructor(
    private httpClient: HttpClient,
    private storage: Storage,
    public toastController: ToastController,
    private clientsService: ClientsService,
    private navCtrl: NavController,
    private userService: UserService,
    private idle: IdleService,
    private helpersService: HelpersService,
    private menu: MenuController,
    private translate: TranslateService,
    private secureStore: SecureStoreService
  ) {}

  // la variable booleana sirve para ver si autenticamos directos o le hacemos ingresar el pin al usuario porque es un logeo nuevo
  /**
   * @param options.inlineErrors The calling page shows wrong-credential / active-session errors itself
   *                             (no dialog here). The thrown error carries `authErrorKind`.
   */
  public async login(user: User, askForPin: boolean, options: { inlineErrors?: boolean } = {}): Promise<any> {
    // Start every session clean, and wait for it, so nothing from a previous session is read later.
    await Promise.all([
      this.secureStore.remove('token'),
      this.secureStore.remove('refreshToken'),
      this.secureStore.remove('login-info'),
      this.secureStore.remove('personal-info'),
      this.storage.remove('globals'),
      this.clientsService.clearAccountsCache()
    ]);
    this.helpersService.presentLoading();

    return this.httpClient.post(ENDPOINTS.authentication, { username: user.username, password: user.password }, { headers: TENANT_HEADERS })
      .toPromise()
      .then((login: LoginInfo) => {
        if (login.userMessageGlobalisationCode === 'error.msg.session.already.active') {
          throw new Error('SESSION_ACTIVA');
        }
        // Exigir authenticated === true y presencia del access token.
        if (!login.authenticated || !login.base64EncodedAuthenticationKey) {
          if (!login.authenticated && login.onboarding) {
            throw new Error('ACCOUNT_PENDING_ACTIVATION');
          }
          throw new Error('INVALID_CREDENTIALS');
        }
        // Contraseña por renovar -> ruta existente de cambio de contraseña.
        if (login.shouldRenewPassword) {
          throw new Error('PASSWORD_RENEW_REQUIRED');
        }
        // 2FA obligatorio -> ruta existente de dos factores.
        if (login.isTwoFactorAuthenticationRequired) {
          throw new Error('TWO_FACTOR_REQUIRED');
        }
        this.userService.email = login.email; // TODO: el plugin no devuelve email; obtenerlo de GET /self/clients/{id} en otra tarea
        // Ambas escrituras deben terminar antes de que el Dashboard las lea.
        return Promise.all([
          this.secureStore.set('login-info', login),
          this.secureStore.set('token', login.base64EncodedAuthenticationKey),
          this.secureStore.set('refreshToken', login.refreshToken)
        ])
          .then(() => {
            // clientId = clients[0] (nunca userId: el plugin no devuelve clientId y userId no es un clientId).
            const clientId = login.clients && login.clients.length ? login.clients[0] : null;
            if (!clientId) {
              throw new Error('NO_CLIENT');
            }
            return this.clientsService.getClient(clientId.toString()).toPromise();
          });
      })
      .then((client: PersonalInfo) => {
        this.authState.next(true);
        const personalInfoSaved = this.secureStore.set('personal-info', client);
        this.userService.username = user.username;
        this.userService.password = user.password;
        this.userService.displayName = client.displayName;
        this.userService.curp = client.uniqueId;
        const displayName = client.displayName.trim().replace(/ +(?= )/g, '').split(' ');
        const shortName = `${displayName[0]}${displayName[1] ? ` ${displayName[1]}` : ''}`;
        this.userService.shortName = shortName;
        const sessionSaved = Promise.all([
          personalInfoSaved,
          this.secureStore.set('last-client', shortName),
          this.secureStore.set('username', user.username)
        ]);
        this.clientsService.getSelfie(`${client.id}`).toPromise()
          .then(imageUrl => this.secureStore.set('image-profile', imageUrl))
          .catch(err => {
            if (!(err.status && err.status === 200 && err.error.text)) { return; }
            this.secureStore.set('image-profile', err.error.text.replace(/\\s/g, ''));
          });
        return sessionSaved.then(() => ({
          showSavingAccounts: { description: true },
          officialInsitutionWebSiteUrl: { description: environment.officialInsitutionWebSiteUrl }
        }));
      }).then(async globals => {
        // Navigate only after everything the Dashboard reads is in storage.
        await this.storage.set('globals', globals);
        await this.markActivity(true);
        // Error details are intentionally not logged to prevent information leakage.
        this.encryptPassword(user.password);
        this.navCtrl.navigateRoot(['dashboard']);
        this.storage.remove('timeLeft');
        return true;
      }).catch(async err => {
        // Error details are intentionally not logged to prevent information leakage.
        const kind = this.authErrorKind(err);

        if (kind === 'network' || kind === 'locked') {
          // Network: reported by the interceptor. Locked: the page shows the unlock flow.
        } else if (options.inlineErrors) {
          // The page shows the message inline.
        } else if (kind === 'session') {
          this.helpersService.showErrorMessage('You cannot sign in', 'You have another active session and only one is allowed at a time. Close the other session and try again.');
        } else if (kind === 'activation') {
          const msg = await this.translate.get('Your account is pending activation').toPromise();
          this.helpersService.showErrorMessage('Account not activated', msg);
        } else if (kind === 'passwordRenew') {
          this.navCtrl.navigateRoot(['change-password']);
        } else if (kind === 'twoFactor') {
          this.navCtrl.navigateRoot(['two-factor']);
        } else {
          this.helpersService.showErrorMessage('Incorrect Access', 'The credentials entered are incorrect');
        }

        // Re-throw a sanitized error: no server payload, only what the pages need to react
        // (the kind of failure and its Fineract code, e.g. for the locked-user flow and attempt counting).
        const code = err?.error?.userMessageGlobalisationCode || err?.error?.errors?.[0]?.userMessageGlobalisationCode || '';
        const failure = new Error('Authentication failed') as unknown as { authErrorKind: string; status?: number; error: { userMessageGlobalisationCode: string } };
        failure.authErrorKind = kind;
        failure.status = err?.status;
        failure.error = { userMessageGlobalisationCode: code };
        throw failure;
      }).finally(() => this.helpersService.hideLoading());
  }

  /** Why a sign-in failed: wrong credentials, session active elsewhere, locked user, network, account pending activation, password renewal, 2FA, or other. */
  public authErrorKind(err: any): 'credentials' | 'session' | 'locked' | 'network' | 'activation' | 'passwordRenew' | 'twoFactor' | 'unknown' {
    const code = err?.error?.userMessageGlobalisationCode || err?.error?.errors?.[0]?.userMessageGlobalisationCode || '';
    if (err?.status === 504 || err?.status === 0) {
      return 'network';
    }
    if (err?.message === 'ACCOUNT_PENDING_ACTIVATION') {
      return 'activation';
    }
    if (err?.message === 'PASSWORD_RENEW_REQUIRED') {
      return 'passwordRenew';
    }
    if (err?.message === 'TWO_FACTOR_REQUIRED') {
      return 'twoFactor';
    }
    if (code === 'error.msg.user.locked') {
      return 'locked';
    }
    if (err?.message === 'SESSION_ACTIVA' || code === 'error.msg.session.already.active'
        || (err?.error?.message || '') === 'Session already active, concurrent login is not allowed.') {
      return 'session';
    }
    if (err?.status === 401 || err?.status === 403 || code === 'error.msg.not.authenticated') {
      return 'credentials';
    }
    return 'unknown';
  }

  private async encryptPassword(currentPassword: string) {
    const user = {
      username: this.userService.username,
      password: this.userService.password,
      curp: this.userService.curp,
      email: this.userService.email
    };
    const userString = JSON.stringify(user);
    const ciphertext = await CryptoService.aesEncrypt(userString, currentPassword);
    this.secureStore.set('user-hash', ciphertext);
  }

  public ifLoggedIn() {
    this.secureStore.get('token').then((response) => {
      if (response) {
        this.authState.next(true);
      }
    });
  }

  /**
   * Sign-in without opening a session (used to store the identification file after activation).
   * The server has no `clientId`: the user's client is `clients[0]`, as in `login`.
   */
  public simpleLogin(username: string, password: string): Observable<any> {
    return this.httpClient.post<{ clients?: number[] }>(ENDPOINTS.authentication, { username, password, channel: 'Mobile' })
      .pipe(map(user => ({ ...user, clientId: user?.clients?.[0] })));
  }

  /**
   * POST /self/authentication/token con el refreshToken. Rota AMBOS tokens (access y refresh)
   * y los guarda en SecureStore. Una sola promesa en vuelo para peticiones concurrentes.
   */
  public refresh(): Promise<void> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }
    this.refreshInFlight = this.performRefresh().finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  private async performRefresh(): Promise<void> {
    // El refresh token vigente vive SOLO en la clave 'refreshToken' (login-info queda con el
    // del login y se vuelve viejo tras la primera rotación). El interceptor agrega Basic <token>.
    const refreshToken = await this.secureStore.get<string>('refreshToken');
    if (!refreshToken) {
      throw new Error('NO_REFRESH_TOKEN');
    }
    const response = await this.httpClient.post<{ base64EncodedAuthenticationKey?: string; refreshToken?: string }>(
      ENDPOINTS.refresh, { refreshToken }, silentRequest()
    ).toPromise();
    if (!response?.base64EncodedAuthenticationKey || !response?.refreshToken) {
      throw new Error('REFRESH_INVALID_RESPONSE');
    }
    // Guardar AMBOS tokens nuevos (rotación).
    await Promise.all([
      this.secureStore.set('token', response.base64EncodedAuthenticationKey),
      this.secureStore.set('refreshToken', response.refreshToken)
    ]);
  }

  /**
   * Cierra la sesión: POST /self/authentication/logout SIN cuerpo, con el token aun en el
   * header (el servidor lo lee de Authorization: Basic), ANTES de borrar la copia local.
   * Se borra la sesion local aunque la llamada al servidor falle.
   */
  public async logout(removeAllStorage = false) {
    this.stopIdleTimer();
    this.lastActivityAt = 0;
    this.lastActivityPersistedAt = 0;

    // El token vigente vive SOLO en la clave 'token' (tras un refresh, login-info tiene uno viejo).
    let token: string | null = null;
    try {
      token = await this.secureStore.get<string>('token');
    } catch {
      // No se pudo leer la sesion guardada; se borra lo local de todos modos.
    }
    if (token) {
      try {
        await this.httpClient.post(ENDPOINTS.logout, null, {
          headers: {
            'Fineract-Platform-TenantId': environment.TENANT_ID,
            Authorization: `Basic ${token}`
          },
          ...silentRequest()
        }).toPromise();
      } catch {
        // El servidor no responde o el token ya expiró: se borra la sesion local igualmente.
      }
    }

    // Non-sensitive Ionic Storage keys that survive sign-out. The language and the migration flag
    // belong to the device, not to the session. Sensitive keys never go back to Ionic Storage.
    const ionicKeep: string[] = [LANGUAGE_STORAGE_KEY, SECURE_MIGRATION_FLAG];
    if (!removeAllStorage) {
      ionicKeep.push('globals');
    }
    const saved: { key: string, value: any }[] = [];
    for (const key of ionicKeep) {
      const value = await this.storage.get(key);
      if (value !== null && value !== undefined) {
        saved.push({ key, value });
      }
    }

    // Wait for the cleanup so the next session never reads this session's data.
    await this.storage.clear();
    await Promise.all(saved.map(item => this.storage.set(item.key, item.value)));

    // Secure storage: keep the remembered user for second-login, unless switching accounts.
    await this.secureStore.clear(removeAllStorage ? [DYNAMIC_KEYS] : [DYNAMIC_KEYS, 'user-hash', 'last-client', 'username']);

    this.accountsCacheCleared();
    this.authState.next(false);
    this.navCtrl.navigateRoot(['/login']);
  }

  private accountsCacheCleared() {
    // storage.clear() already removed the persisted copy; drop any in-flight request too.
    this.clientsService.clearAccountsCache().catch(() => {});
  }

  private closeSessionAlert() {
    this.sessionAlert?.close();
    this.sessionAlert = null;
  }

  public stopIdleTimer() {
    this.idle.stop();
    // Cualquier cierre de sesión (401, menú, inactividad) pasa por aquí: el aviso no se queda abierto.
    this.closeSessionAlert();
  }

  public startIdleTimer() {
    this.stopIdleTimer();
    // Inicializa variables
    this.idle.setIdle(this.timetoSessionAlert);
    this.idle.setTimeout(this.timetoSessionClose);
    this.idle.setInterrupts(DEFAULT_INTERRUPTSOURCES);

    // Se ejecuta cuando el idle es cancelado
    this.idle.onIdleEnd.subscribe(() => {
      // Sin refresh proactivo: la sesión se mantiene por expiración deslizante y, si el access token
      // expira, el interceptor hace el refresh ante el 401.
      this.closeSessionAlert();
    });

    // Se ejecuta cuando el tiempo se acaba
    this.idle.onTimeout.subscribe(() => {
      this.cleanAllModals();
      this.menu.enable(false);
      this.logout();
    });

    // Aviso «¿Sigues ahí?» con la cuenta regresiva (SessionWarningComponent)
    this.idle.onIdleStart.subscribe(() => {
      this.closeSessionAlert();
      this.sessionAlert = this.helpersService.openSessionWarning(this.timetoSessionClose, choice => this.onSessionChoice(choice));
    });

    this.idle.onTimeoutWarning.subscribe((countdown: number) => this.sessionAlert?.update(countdown));

    // Inicia el idle, contando desde la última actividad real (una sesión recuperada no reinicia el reloj)
    if (!this.idle.isRunning()) {
      this.idle.watch();
    }
    if (this.lastActivityAt) {
      this.idle.resync(this.lastActivityAt);
    }
  }

  /** Botones del aviso: seguir (reinicia los 5 minutos) o cerrar la sesión ya. */
  private async onSessionChoice(choice: SessionWarningChoice): Promise<void> {
    this.closeSessionAlert();
    if (choice === 'stay') {
      const saved = this.markActivity(true);
      this.idle.resync(this.lastActivityAt);
      await saved;
      return;
    }
    this.cleanAllModals();
    this.menu.enable(false);
    await this.logout();
  }

  /**
   * Registra actividad de la persona (toques, teclado, desplazamiento). Se guarda en memoria siempre y
   * en storage como mucho cada 15 s, o de inmediato con `force` (al iniciar sesión o ir a segundo plano),
   * para poder decidir al volver —incluso si Android cerró la app— si pasaron 5 minutos.
   */
  public async markActivity(force = false): Promise<void> {
    if (!this.authState.value) {
      return;
    }
    const now = Date.now();
    this.lastActivityAt = now;
    if (force || now - this.lastActivityPersistedAt >= ACTIVITY_PERSIST_INTERVAL_MS) {
      this.lastActivityPersistedAt = now;
      await this.storage.set(SESSION_LAST_ACTIVITY_KEY, now).catch(() => undefined);
    }
  }

  /** Guarda ya la última actividad conocida (la app pasa a segundo plano). */
  public async persistLastActivity(): Promise<void> {
    if (!this.authState.value || !this.lastActivityAt) {
      return;
    }
    this.lastActivityPersistedAt = Date.now();
    await this.storage.set(SESSION_LAST_ACTIVITY_KEY, this.lastActivityAt).catch(() => undefined);
  }

  /**
   * Al volver a primer plano: si pasaron 5 minutos sin actividad (el tiempo en segundo plano cuenta),
   * cierra la sesión; si no, reajusta el temporizador al reloj de pared.
   * @returns `true` si cerró la sesión.
   */
  public async checkInactivity(now = Date.now()): Promise<boolean> {
    if (!this.authState.value) {
      return false;
    }
    if (!isSessionFresh(this.lastActivityAt, now)) {
      this.cleanAllModals();
      this.menu.enable(false);
      await this.logout();
      return true;
    }
    this.idle.resync(this.lastActivityAt);
    return false;
  }

  /**
   * Arranque en frío (Android cerró la app, o la persona la reabrió): recupera la sesión guardada si
   * hay token y la última actividad fue hace menos de 5 minutos. Si la sesión venció, la cierra también
   * en el servidor. No pide la contraseña mientras la sesión siga vigente.
   * @returns `true` si la sesión quedó restaurada.
   */
  public async restoreSession(now = Date.now()): Promise<boolean> {
    if (this.authState.value) {
      return true;
    }
    const [token, lastActivity, personal, username, shortName] = await Promise.all([
      this.secureStore.get<string>('token'),
      this.storage.get(SESSION_LAST_ACTIVITY_KEY),
      this.secureStore.get<PersonalInfo>('personal-info'),
      this.secureStore.get<string>('username'),
      this.secureStore.get<string>('last-client')
    ]);
    if (!token) {
      return false;
    }
    const last = Number(lastActivity);
    if (!isSessionFresh(last, now) || !personal) {
      await this.logout();
      return false;
    }
    this.userService.username = username;
    this.userService.displayName = personal.displayName;
    this.userService.curp = personal.uniqueId;
    this.userService.shortName = shortName || '';
    this.lastActivityAt = last;
    this.lastActivityPersistedAt = last;
    this.authState.next(true);
    return true;
  }

  /**
   * Cierra los avisos y hojas abiertos (sesión cerrada o sin conexión) con el cierre de Ionic, de modo que quien
   * los abrió recibe el resultado y el fondo desaparece. No toca los avisos «Sin conexión»
   * y «¿Sigues ahí?», que tienen su propio cierre.
   */
  public cleanAllModals() {
    const open = 'ion-modal.show-modal:not(.no-internet-modal):not(.session-warning-modal), ion-alert, ion-action-sheet, ion-popover.show-popover';
    document.querySelectorAll<HTMLIonModalElement>(open).forEach(overlay => {
      overlay.dismiss?.(undefined, 'closed').catch(() => undefined);
    });
  }

  public isAuthenticated() {
    return this.authState.value || environment.mockLogin;
  }

  public getCurrentUser(): any {
    return this.currentUserSubject.value;
  }
}
