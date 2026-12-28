/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Subscription, combineLatest } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { UntypedFormBuilder, Validators, UntypedFormGroup } from '@angular/forms';
import { MenuController, AlertController, ModalController } from '@ionic/angular/lazy';
import { LanguageSheetComponent } from './components/language-sheet/language-sheet.component';
import { LanguageService, LanguagePreference } from '@services/language/language.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import * as CustomValidators from '@globals/custom.validator';
import { AuthenticationService } from '@services/user/authentication.service';
import { APP_NAME, APP_VERSION } from '@globals/constants/app-info';
import { BRAND } from '@core/brand/brand';

/** Language names are shown in their own language, so anyone can find theirs. */
const LANGUAGE_NAMES: Record<string, string> = { es: 'Español', en: 'English' };

@Component({
    selector: 'app-settings',
    templateUrl: './settings.page.html',
    styleUrls: ['./settings.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SettingsPage implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  /** Text shown next to "Language", e.g. "Automático (idioma del teléfono)" or "English". */
  public languageLabel = '';

  /** Current contact details, masked, e.g. "•••• 5678" and "m••••@gmail.com". */
  public maskedPhone = '';

  public maskedEmail = '';

  /** Profile card in the hero. */
  public displayName = '';

  public avatarUrl = '';

  public hasPhoto = false;

  public readonly appName = APP_NAME;

  public readonly appVersion = APP_VERSION;

  private languageSub: Subscription;

  icon = true;

  reIcon = true;

  type = 'password';

  reType = 'password';

  registerForm: UntypedFormGroup;

  constructor(
    public formBuilder: UntypedFormBuilder,
    public menuCtrl: MenuController,
    private alertController: AlertController,
    private languageService: LanguageService,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef,
    private secureStore: SecureStoreService,
    private authentication: AuthenticationService,
    private modalController: ModalController
  ) {
    this.registerForm = formBuilder.group({
      username: ["", Validators.compose([
        Validators.required,
        Validators.minLength(5)
      ])],
      password: ["", Validators.compose([
        Validators.required,
        // Validators.pattern('^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])[a-zA-Z0-9]+$')
      ])],
      accountNumber: ["", Validators.compose([
        Validators.required,
        Validators.pattern('[0-9]{9,9}$')
      ])],
      phoneNumber: ["", Validators.compose([
        Validators.required,
        CustomValidators.ValidatePhoneNumber
      ])],
      confirmPassword: ["", Validators.compose([
        Validators.required,
        // Validators.pattern('^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])[a-zA-Z0-9]+$')
      ])],
      email: ["", Validators.compose([
        Validators.required,
        CustomValidators.ValidateEmail
      ])]
    }, {
      validator: CustomValidators.ValidateMatch('password', 'confirmPassword')
    });
  }

  ngOnInit() {
    this.languageSub = combineLatest([this.languageService.preference$, this.languageService.language$])
      .subscribe(([preference]) => {
        // e.g. "Automático · Español" or "English"
        this.languageLabel = preference === 'auto'
          ? `${this.translate.instant('Automatic')} · ${LANGUAGE_NAMES[this.languageService.current]}`
          : LANGUAGE_NAMES[preference];
        // Zoneless app: refresh the label after a change.
        this.cdr.markForCheck();
      });
  }

  ionViewWillEnter() {
    this.loadContactDetails();
  }

  /** Shows which phone and email are on file (masked), refreshed every time the page opens. */
  private async loadContactDetails() {
    try {
      const [username, info, image] = await Promise.all([
        this.secureStore.get<string>('username'),
        this.secureStore.get<any>('personal-info'),
        this.secureStore.get<string>('image-profile')
      ]);
      // "MARIA ELENA EJEMPLO PRUEBA" -> "Maria Elena"
      const words = String(info?.displayName || '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 2);
      this.displayName = words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      this.hasPhoto = !!image;
      this.avatarUrl = image || '';
      const phone = String(info?.mobileNo || username || '').replace(/\D/g, '');
      this.maskedPhone = phone.length >= 4 ? `•••• ${phone.slice(-4)}` : '';
      const email = String(info?.emailAddress || info?.email || '');
      const [user, domain] = email.split('@');
      this.maskedEmail = user && domain ? `${user.charAt(0)}••••@${domain}` : '';
    } catch (e) {
      this.maskedPhone = '';
      this.maskedEmail = '';
    }
    this.cdr.markForCheck();
  }

  ngOnDestroy() {
    this.languageSub?.unsubscribe();
  }

  /** Settings → Language: automatic (phone language), Español or English. */
  /** Same sign-out as the side menu. */
  public logout() {
    this.authentication.logout();
    this.menuCtrl.enable(false);
  }

  /** Settings → Language: bottom sheet (Automático / Español / English), one tap applies it. */
  public async chooseLanguage() {
    const sheet = await this.modalController.create({
      component: LanguageSheetComponent,
      cssClass: 'language-sheet-modal',
      breakpoints: [0, 1],
      initialBreakpoint: 1,
      handle: true
    });
    await sheet.present();
  }

  register() {
  }

  viewRePassword() {
    if (this.reIcon) {
      this.reIcon = false;
      this.reType = "text";
    } else {
      this.reIcon = true;
      this.reType = "password";
    }
  }

  viewPassword() {
    if (this.icon) {
      this.icon = false;
      this.type = "text";
    } else {
      this.icon = true;
      this.type = "password";
    }
  }

}
