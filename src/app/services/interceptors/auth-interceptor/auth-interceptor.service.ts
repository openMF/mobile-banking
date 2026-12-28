/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, Injector } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError, from } from 'rxjs';
import { catchError, switchMap, timeout } from 'rxjs/operators';
import { environment } from '@env';
import { AuthenticationService } from '@services/user/authentication.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { Network } from '@capacitor/network';
import { SILENT_NETWORK_ERRORS } from '@globals/http-context';
import { SecureStoreService } from '@services/secure-store/secure-store.service';

@Injectable({
  providedIn: 'root'
})
export class AuthInterceptorService implements HttpInterceptor {

  constructor(
      private injector: Injector,
      private secureStore: SecureStoreService
    ) { }

  private get authentication(): AuthenticationService {
    return this.injector.get(AuthenticationService);
  }

  private get helpersService(): HelpersService {
    return this.injector.get(HelpersService);
  }

  private isConnectivityError(err: any): boolean {
    return err?.status === 0 || err?.status === 504
      || err?.name === 'TimeoutError' || err?.message === 'Timeout has occurred';
  }

  private static isSelfUrl(url: string): boolean {
    return url.includes('/self/');
  }

  /**
   * Rutas públicas del plugin: nunca llevan Authorization, aunque haya un token
   * guardado. Con un token vencido, el filtro Basic del servidor respondería 401 en una ruta pública.
   */
  private static readonly PUBLIC_ROUTES: ReadonlyArray<{ method: string; pattern: RegExp }> = [
    { method: 'POST', pattern: /\/self\/authentication(\?|$)/ },
    // Refresh: público desde el plugin develop del 06-dic-2026; sirve justo cuando el access token ya expiró.
    { method: 'POST', pattern: /\/self\/authentication\/token(\?|$)/ },
    { method: 'POST', pattern: /\/self\/registration(\/user|\/client-user(\/confirm)?)?(\?|$)/ },
    { method: 'GET', pattern: /\/self\/registration\/identifiers(\?|$)/ },
    // «Ya soy cliente»: lookup, verify, resend, confirm, complete (no session yet).
    { method: 'POST', pattern: /\/self\/registration\/existing-client\/(lookup|verify|resend|confirm|complete)(\?|$)/ },
    { method: 'POST', pattern: /\/self\/identity\/retrieve(\?|$)/ },
    { method: 'POST', pattern: /\/self\/password(\/request|\/renew)?(\?|$)/ },
    { method: 'GET', pattern: /\/self\/loans\/simulate\/(products|template)(\?|$)/ },
    { method: 'POST', pattern: /\/self\/loans\/simulate(\?|$)/ }
  ];

  static isPublicRoute(req: HttpRequest<unknown>): boolean {
    return AuthInterceptorService.PUBLIC_ROUTES.some(r => r.method === req.method && r.pattern.test(req.url));
  }

  private static isSignInRequest(req: HttpRequest<any>): boolean {
    return req.method === 'POST' && /\/self\/authentication(\?|$)/.test(req.url);
  }

  private static isTokenRequest(req: HttpRequest<any>): boolean {
    return req.method === 'POST' && /\/self\/authentication\/token/.test(req.url);
  }

  private static isLogoutRequest(req: HttpRequest<any>): boolean {
    return req.method === 'POST' && /\/self\/authentication\/logout/.test(req.url);
  }

  /** Un POST de dinero nunca se reintenta automáticamente: pudo haber llegado al banco. */
  private static isMoneyPost(req: HttpRequest<any>): boolean {
    return req.method === 'POST' && /\/accounttransfers/.test(req.url);
  }

  /** "No internet" only when the device really has no connection; otherwise the service is the problem. */
  private async reportConnectivityProblem() {
    let connected = true;
    try {
      connected = (await Network.getStatus()).connected;
    } catch (e) {
      connected = typeof navigator === 'undefined' ? true : navigator.onLine;
    }
    this.helpersService.hideLoading();
    if (connected) {
      this.helpersService.showServiceUnavailable();
    } else {
      setTimeout(() => this.authentication.cleanAllModals(), 300);
      setTimeout(() => this.helpersService.showNoInternet(), 750);
    }
  }

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<any> {
    
    let request: HttpRequest<any> = req;
    const headers: { [key: string]: string } = {};

    if (environment.graviteeEndpoints) {
      if (/\/spei-karpay\//g.test(req.url)) {
        headers['X-Gravitee-Api-Key'] = environment.cepGraviteeApiKey;
      } else if (/\/otp\//g.test(req.url)) {
        headers['X-Gravitee-Api-Key'] = environment.totpGraviteeApiKey;
      } else if (/\/banbi\//g.test(req.url)) {
        headers['X-Gravitee-Api-Key'] = environment.banbiGraviteeApiKey;
      } else {
        headers['X-Gravitee-Api-Key'] = environment.graviteeApiKey;
      }
    } else {
      headers['Fineract-Platform-TenantId'] = environment.TENANT_ID;
    }
    // FormData (p. ej. subida de selfie) trae su propio Content-Type multipart: no forzarlo.
    if (!(req.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    request = request.clone({
      setHeaders: headers
    });
    
    return from(this.secureStore.get('token'))
      .pipe(
        switchMap( token => {

          // Toda URL con /self/ va con Basic <access token>; el plugin no acepta Bearer. Las rutas
          // públicas van sin Authorization. Bearer solo para el gateway Banbi (URLs sin /self/).
          // Si la petición ya trae Authorization (p. ej. logout con el token vigente), no se toca.
          // X-Step-Up-Token, si viene, no se toca.
          if (token && !req.headers.has('Authorization') && !AuthInterceptorService.isPublicRoute(req)) {
          const scheme = AuthInterceptorService.isSelfUrl(req.url) ? 'Basic' : 'Bearer';
          request = request.clone({
            setHeaders: {
              Authorization: `${scheme} ${token}`
            }
          });
          }

          return next.handle(request).pipe(
            timeout(30000),
            catchError((err: HttpErrorResponse) => {

              // El 401 en el propio login significa credenciales invalidas (no hay sesion que cerrar);
              // el 401 en refresh/logout no se reintenta para evitar bucles.
              const isSignIn = AuthInterceptorService.isSignInRequest(request);
              const isTokenRequest = AuthInterceptorService.isTokenRequest(request);
              const isLogoutRequest = AuthInterceptorService.isLogoutRequest(request);

              // 401 fuera de /self/ (APIs de staff como /codes o /beneficiaries/ext, y el gateway Banbi):
              // NO prueba que la sesión haya vencido; esas rutas no aceptan el token de autoservicio. No se
              // refresca ni se cierra la sesión: el error se propaga y la pantalla lo resuelve sin salir.
              // La vigencia de la sesión la deciden solo las rutas /self/.
              if (err.status === 401 && !AuthInterceptorService.isSelfUrl(request.url)) {
                return throwError(() => err);
              }

              // 401 en /self/ (que no sea login, refresh ni logout): el access token ya no sirve.
              //  - POST de dinero: logout, nunca se reintenta.
              //  - Resto: UN refresh (ruta pública; AuthenticationService comparte una sola promesa entre
              //    peticiones concurrentes) y UN reintento con el token nuevo. Si el refresh o el reintento
              //    fallan, logout. Con un servidor sin el refresh público, el refresh falla y se cierra la
              //    sesión igual que antes.
              if (err.status === 401 && !isSignIn && !isTokenRequest && !isLogoutRequest) {
                if (AuthInterceptorService.isMoneyPost(request)) {
                  this.authentication.logout();
                  return throwError(() => err);
                }
                return from(this.authentication.refresh()).pipe(
                  catchError(refreshErr => {
                    this.authentication.logout();
                    return throwError(() => refreshErr);
                  }),
                  switchMap(() => from(this.secureStore.get<string>('token'))),
                  switchMap(newToken => {
                    const scheme = AuthInterceptorService.isSelfUrl(request.url) ? 'Basic' : 'Bearer';
                    return next.handle(request.clone({ setHeaders: { Authorization: `${scheme} ${newToken}` } })).pipe(
                      catchError((retryErr: HttpErrorResponse) => {
                        // Solo un nuevo 401 invalida la sesión; otros errores del reintento se propagan.
                        if (retryErr?.status === 401) {
                          this.authentication.logout();
                        }
                        return throwError(() => retryErr);
                      })
                    );
                  })
                );
              }

              if (this.isConnectivityError(err) && !request.context.get(SILENT_NETWORK_ERRORS)) {
                // Status 0 / 504 / timeout does NOT prove the phone is offline (status 0 is also what the
                // WebView reports for a gateway error without CORS headers or a refused request), so ask the device.
                this.reportConnectivityProblem();
              }
      
              return throwError(() => err);
      
            })
          );
        })
      );
  }
}
