/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LanguageService } from '@services/language/language.service';
import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef, ViewChild, inject } from '@angular/core';

import { IonRouterOutlet, Platform } from '@ionic/angular/lazy';
import { SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { Network } from '@capacitor/network';
import { TranslateService } from '@ngx-translate/core';
import { Title } from '@angular/platform-browser';
import { distinctUntilChanged, filter } from 'rxjs';
import { HelpersService } from '@services/helpers/helpers.service';
import { Share } from '@capacitor/share';
import { Router } from '@angular/router';
import { AuthenticationService } from '@services/user/authentication.service';
import { Storage } from '@ionic/storage-angular';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { environment } from '@env';
import { BRAND } from '@core/brand/brand';
import { publishTextZoom } from '@helpers/text-zoom';
import { PendingIdentificationService } from '@services/registration/pending-identification.service';
import { SessionLifecycleService } from '@services/session/session-lifecycle.service';

@Component({
    selector: 'app-root',
    templateUrl: 'app.component.html',
    styleUrls: ['app.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AppComponent implements OnInit {
  public selectedIndex = 0;

  public appPages = [
    {
      title: 'Inicio',
      url: '/dashboard',
      icon: 'home-outline'
    },
    {
      title: 'Transferencias',
      url: '/transfers',
      icon: 'swap-horizontal-outline'
    },
    {
      title: 'Ajustes',
      url: '/settings',
      icon: 'settings-outline'
    },
    {
      title: 'Nosotros',
      url: '/about-us',
      icon: 'information-circle-outline'
    },
    {
      title: 'Ayuda',
      url: '/help',
      icon: 'help-circle-outline'
    },
    {
      title: 'Compartir',
      funtion: this.share.bind(this),
      icon: 'share-social-outline'
    },
    {
      title: 'Cerrar Sesión',
      funtion: this.logout.bind(this),
      icon: 'log-out-outline'
    }
  ];

  public labels = ['V.0.0.1'];

  public isAuth = false;

  @ViewChild(IonRouterOutlet, { static: true }) routerOutlet?: IonRouterOutlet;

  private readonly sessionLifecycle = inject(SessionLifecycleService);

  private readonly identification = inject(PendingIdentificationService);

  /** Behind the clock on Android 15+, where the app draws under the status bar (global.scss). */
  readonly statusBarColor = BRAND.colors.statusBar;

  constructor(
    private platform: Platform,
    private translate: TranslateService,
    private titleService: Title,
    private helpersService: HelpersService,
    private router: Router,
    private authenticationService: AuthenticationService,
    private storage: Storage,
    private secureStore: SecureStoreService,
    private cdr: ChangeDetectorRef,
    private languageService: LanguageService
  ) {
    this.initializeApp();
  }

  initializeApp() {
    publishTextZoom();

    // Language: phone language (or the user's choice from Settings), Spanish as fallback.
    this.languageService.language$.subscribe(() => {
      this.translate.get('Mobile Banking - Institution').subscribe((res: string) => this.titleService.setTitle(res));
    });
    this.platform.ready().then(async () => {
      try {
        await this.storage.create();
        // One-time migration from Ionic Storage to SecureStorage for sensitive keys
        await this.secureStore.migrateFromIonicStorage(this.storage);
        await this.languageService.init();
        // Files of a registration that was never activated: deleted after 7 days.
        await this.identification.find();
        this.authenticationService.authState.pipe(distinctUntilChanged(), filter(Boolean))
          .subscribe(() => this.identification.sendAfterSignIn());
        // «Atrás» de Android, primer/segundo plano e inactividad de 5 min.
        this.sessionLifecycle.init(() => !!this.routerOutlet?.canGoBack());
        // Si Android cerró la app y la sesión sigue vigente, entra directo a Inicio (antes del splash).
        await this.sessionLifecycle.restoreOnLaunch();
        await StatusBar.setStyle({ style: Style.Dark }); // light icons: the brand colour is dark
        await StatusBar.setBackgroundColor({ color: BRAND.colors.statusBar });
        // The same in both bars, or Android changes the icons when the phone enters or leaves dark mode:
        // white icons over the brand colour, dark buttons over the white strip (.nav-bar-strip).
        await SystemBars.setStyle({ bar: SystemBarType.StatusBar, style: SystemBarsStyle.Dark });
        await SystemBars.setStyle({ bar: SystemBarType.NavigationBar, style: SystemBarsStyle.Light });
        await SplashScreen.hide();
        await ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => { });
      } catch (e) {
        // Native-only plugins (StatusBar, SplashScreen) are not implemented on web;
        // this is expected and safe to ignore in the browser.
      }
    });

  }

  public share(): void {
    Share.share({
      title: 'subject',
      text: 'message',
      url: environment.officialInsitutionWebSiteUrl
    });
  }

  public logout(): void {
    this.selectedIndex = 6;
    this.translate.get([
      'Sign off',
      'Do you want to exit the app?'
    ]).subscribe((resp: any) => {
      this.helpersService
        .showAlert(resp['Sign off'], resp['Do you want to exit the app?'])
        .then(() => this.router.navigate(['/login']));
    })
  }

  ngOnInit() {
    this.authenticationService.authState.subscribe(auth => {
      this.isAuth = auth;
      // markForCheck schedules a new change-detection pass instead of forcing one
      // synchronously in the middle of the current pass (which caused NG0100).
      this.cdr.markForCheck();
    });
    // This event fires on EVERY connectivity change (connecting, Wi-Fi <-> mobile data, joining a network).
    // Only a disconnection that is still there 1.5 s later is reported, so switching networks is ignored.
    Network.addListener('networkStatusChange', status => {
      clearTimeout(this.offlineCheck);
      if (status.connected) {
        this.helpersService.dismissNoInternet();
        return;
      }
      this.offlineCheck = setTimeout(async () => {
        const current = await Network.getStatus().catch(() => ({ connected: navigator.onLine }));
        if (current.connected) {
          return;
        }
        this.authenticationService.cleanAllModals();
        this.helpersService.hideLoading();
        setTimeout(() => this.helpersService.showNoInternet(), 450);
      }, 1500);
    });
  }

  private offlineCheck: any;

  public isAuthenticated() {
    return this.authenticationService.isAuthenticated();
  }

}