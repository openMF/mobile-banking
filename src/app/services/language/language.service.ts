/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Storage } from '@ionic/storage-angular';
import { Device } from '@capacitor/device';
import { BehaviorSubject } from 'rxjs';

/** Languages with a translation file in src/assets/i18n. */
export type AppLanguage = 'es' | 'en';
/** What the user picked in Settings: follow the phone, or a fixed language. */
export type LanguagePreference = 'auto' | AppLanguage;

export const SUPPORTED_LANGUAGES: AppLanguage[] = ['es', 'en'];
export const FALLBACK_LANGUAGE: AppLanguage = 'es';
/** Storage key; kept across sign-out (see AuthenticationService.logout). */
export const LANGUAGE_STORAGE_KEY = 'language-preference';

/** Locale used for dates in each language (es-MX keeps the app's current formats). */
const DATE_LOCALES: Record<AppLanguage, string> = { es: 'es-MX', en: 'en-US' };

@Injectable({
  providedIn: 'root'
})
export class LanguageService {

  /** The language currently shown. */
  public readonly language$ = new BehaviorSubject<AppLanguage>(FALLBACK_LANGUAGE);

  /** The user's preference (auto by default). */
  public readonly preference$ = new BehaviorSubject<LanguagePreference>('auto');

  constructor(
    private translate: TranslateService,
    private storage: Storage
  ) {
    this.translate.addLangs(SUPPORTED_LANGUAGES);
    // Missing keys in English fall back to the Spanish text instead of showing the raw key.
    this.translate.setDefaultLang(FALLBACK_LANGUAGE);
  }

  get current(): AppLanguage {
    return this.language$.value;
  }

  get dateLocale(): string {
    return DATE_LOCALES[this.current];
  }

  /**
   * Called once at startup (after storage.create()).
   * Shows the device language right away, then applies the saved preference, if any.
   */
  public async init(): Promise<void> {
    await this.apply(await this.detectDeviceLanguage());
    let saved: LanguagePreference = 'auto';
    try {
      const value = await this.storage.get(LANGUAGE_STORAGE_KEY);
      if (value === 'auto' || this.isSupported(value)) {
        saved = value;
      }
    } catch (e) {
      // Storage not ready: keep the device language.
    }
    this.preference$.next(saved);
    if (saved !== 'auto') {
      await this.apply(saved);
    }
  }

  /** Settings → Language. */
  public async setPreference(preference: LanguagePreference): Promise<void> {
    this.preference$.next(preference);
    await this.storage.set(LANGUAGE_STORAGE_KEY, preference);
    await this.apply(preference === 'auto' ? await this.detectDeviceLanguage() : preference);
  }

  /** The phone's language if we support it, otherwise Spanish. */
  public async detectDeviceLanguage(): Promise<AppLanguage> {
    let code = '';
    try {
      code = (await Device.getLanguageCode())?.value || '';
    } catch (e) {
      code = '';
    }
    if (!code && typeof navigator !== 'undefined') {
      code = (navigator.languages && navigator.languages[0]) || navigator.language || '';
    }
    const base = code.toLowerCase().split(/[-_]/)[0];
    return this.isSupported(base) ? base : FALLBACK_LANGUAGE;
  }

  private isSupported(value: any): value is AppLanguage {
    return SUPPORTED_LANGUAGES.includes(value);
  }

  private async apply(language: AppLanguage): Promise<void> {
    try {
      await this.translate.use(language).toPromise();
    } catch (e) {
      // Translation file failed to load: stay on (or return to) Spanish.
      language = FALLBACK_LANGUAGE;
      await this.translate.use(language).toPromise().catch(() => {});
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
    this.language$.next(language);
  }
}
