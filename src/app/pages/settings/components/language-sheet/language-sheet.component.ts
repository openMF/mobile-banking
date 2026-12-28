/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { LanguageService, LanguagePreference, AppLanguage } from '@services/language/language.service';

interface LanguageOption {
  value: LanguagePreference;
  /** Two-letter monogram shown in the tile (no flags: languages are not countries). */
  mono: string;
  /** Name in its own language, so anyone can find theirs. */
  name: string;
  /** Translation key for the hint line. */
  hint: string;
}

/** Bottom sheet to pick the app language: one tap applies it and closes the sheet. */
@Component({
    selector: 'app-language-sheet',
    templateUrl: './language-sheet.component.html',
    styleUrls: ['./language-sheet.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LanguageSheetComponent implements OnInit {

  public options: LanguageOption[] = [
    { value: 'auto', mono: 'Aa', name: 'Automático', hint: 'Follows your phone language' },
    { value: 'es', mono: 'ES', name: 'Español', hint: 'Spanish (Mexico)' },
    { value: 'en', mono: 'EN', name: 'English', hint: 'English (United States)' }
  ];

  public selected: LanguagePreference = 'auto';

  /** The option just tapped, while its confirmation plays. */
  public confirming: LanguagePreference | null = null;

  public deviceLanguageName = '';

  private readonly names: Record<AppLanguage, string> = { es: 'Español', en: 'English' };

  constructor(
    private modalController: ModalController,
    private languageService: LanguageService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.selected = this.languageService.preference$.value;
    this.languageService.detectDeviceLanguage().then(lang => {
      this.deviceLanguageName = this.names[lang];
      this.cdr.markForCheck();
    });
  }

  public async choose(value: LanguagePreference) {
    if (this.confirming) {
      return;
    }
    this.selected = value;
    this.confirming = value;
    this.cdr.markForCheck();
    if (value !== this.languageService.preference$.value) {
      await this.languageService.setPreference(value);
    }
    // Let the checkmark play, then close.
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => this.modalController.dismiss({ language: value }), reduce ? 0 : 480);
  }

  public close() {
    this.modalController.dismiss();
  }

  /** Arrow keys move between options, like a native radio group. */
  public onKeydown(event: KeyboardEvent, index: number) {
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    if (!(event.key in keys)) {
      return;
    }
    event.preventDefault();
    const next = (index + keys[event.key] + this.options.length) % this.options.length;
    const buttons = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>('.option');
    buttons?.[next]?.focus();
  }

  public trackByValue(_: number, option: LanguageOption) {
    return option.value;
  }
}
