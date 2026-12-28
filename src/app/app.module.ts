/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SessionWarningModule } from '@components/session-warning/session-warning.module';
import { NoInternetModule } from '@components/no-internet/no-internet.module';
import { NgModule, LOCALE_ID, APP_INITIALIZER } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { RouteReuseStrategy } from '@angular/router';
import { IonicModule, IonicRouteStrategy } from '@ionic/angular/lazy';

import { AppComponent } from './app.component';
import { AppRoutingModule } from './app-routing.module';

import { TranslateModule, TranslateLoader, TranslateParser } from '@ngx-translate/core';
import { BrandTranslateParser } from '@core/brand/brand-translate.parser';
import { TranslateHttpLoader } from '@ngx-translate/http-loader';
import { HttpClient, HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { ServiceWorkerModule } from '@angular/service-worker';
import { environment } from '../environments/environment';
import { IonicStorageModule } from '@ionic/storage-angular';
import { Storage } from '@ionic/storage-angular';
import { AuthInterceptorService } from '@services/interceptors/auth-interceptor/auth-interceptor.service';
import { MenuModule } from '@components/menu/menu.module';

import es from '@angular/common/locales/es';
import { registerLocaleData } from '@angular/common';

registerLocaleData(es);

export function createTranslateLoader(http: HttpClient) {
  return new TranslateHttpLoader(http, './assets/i18n/', '.json');
}

export function initStorage(storage: Storage) {
  return () => storage.create();
}

@NgModule({
  declarations: [AppComponent],
  bootstrap: [AppComponent],
  imports: [
    NoInternetModule,
    SessionWarningModule,
    BrowserModule,
    MenuModule,
    IonicModule.forRoot(),
    IonicStorageModule.forRoot(),
    TranslateModule.forRoot({
      defaultLanguage: 'es',
      loader: {
        provide: TranslateLoader,
        useFactory: (createTranslateLoader),
        deps: [HttpClient]
      },
      // Every translation can use {{institution}}, {{institutionShort}} and {{appName}} (core/brand).
      parser: { provide: TranslateParser, useClass: BrandTranslateParser }
    }),
    AppRoutingModule
  ],
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptorService,
      multi: true
    },
    { provide: LOCALE_ID, useValue: environment.LOCALE },
    {
      provide: APP_INITIALIZER,
      useFactory: initStorage,
      deps: [Storage],
      multi: true
    },
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
  ]
})
export class AppModule {}
