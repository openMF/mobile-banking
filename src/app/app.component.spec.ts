/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed, waitForAsync } from '@angular/core/testing';

import { Platform } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';

import { HelpersService } from '@services/helpers/helpers.service';
import { AuthenticationService } from '@services/user/authentication.service';
import { Storage } from '@ionic/storage-angular';

import { SessionLifecycleService } from '@services/session/session-lifecycle.service';
import { AppComponent } from './app.component';

describe('AppComponent', () => {

  let platformReadySpy: Promise<any>;
  let platformSpy: any;

  beforeEach(waitForAsync(() => {
    platformReadySpy = Promise.resolve();
    platformSpy = jasmine.createSpyObj('Platform', { ready: platformReadySpy });

    TestBed.configureTestingModule({
      declarations: [AppComponent],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
      providers: [
        { provide: Platform, useValue: platformSpy },
        { provide: TranslateService, useValue: { setDefaultLang: () => {}, get: () => ({ subscribe: () => {} }) } },
        { provide: Title, useValue: { setTitle: () => {} } },
        { provide: HelpersService, useValue: { hideLoading: () => {}, showAlert: () => Promise.resolve(), showErrorMessage: () => {}, showSuccessMessage: () => {}, presentLoading: () => {} } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(), navigateByUrl: () => Promise.resolve() } },
        { provide: AuthenticationService, useValue: { isAuthenticated: () => false } },
        { provide: SessionLifecycleService, useValue: { init: () => undefined, restoreOnLaunch: () => Promise.resolve(false) } },
        { provide: Storage, useValue: { create: () => Promise.resolve(), get: () => Promise.resolve(null), set: () => Promise.resolve(), remove: () => Promise.resolve(), clear: () => Promise.resolve() } },
      ],
      imports: [ RouterTestingModule.withRoutes([])],
    }).compileComponents();
  }))

  it('should create the app', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.debugElement.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should initialize the app', async () => {
    TestBed.createComponent(AppComponent);
    expect(platformSpy.ready).toHaveBeenCalled();
    await platformReadySpy;
  });

});
