/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, SecurityContext, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { FALLBACK_LANGUAGE, LanguageService } from '@services/language/language.service';

/** One titled part of the privacy notice. */
export interface LegalSection {
  id: string;
  /** Position among the numbered parts; `null` in an introduction or an annex. */
  number: number | null;
  title: string;
  html: string;
}

export interface LegalNotice {
  /** Language of the text: it can differ from the app's when the institution has not translated it. */
  lang: string;
  sections: LegalSection[];
}

export interface LegalTerms {
  lang: string;
  html: string;
  clauses: number;
  readingMinutes: number;
}

const FOLDER = 'assets/brand/legal';
const WORDS_PER_MINUTE = 200;

/**
 * Legal texts of the active institution: plain HTML files in `brands/<id>/assets/legal/`, delivered inside the app.
 * The text in the app's language is `<name>.<language>.html` (`terms.en.html`); without it, the app shows the main one,
 * `<name>.html`, which is in Spanish.
 * Every method answers `null` when the institution has not provided the text: another institution's text is never
 * shown instead.
 */
@Injectable({ providedIn: 'root' })
export class LegalTextService {
  private readonly sanitizer = inject(DomSanitizer);

  private readonly language = inject(LanguageService);

  /**
   * `privacy.html`: one `<section id="…">` per part, each starting with its `<h2>` title.
   * The app numbers the parts, except those marked `class="unnumbered"`: the text can quote its own numbers.
   */
  privacy(): Promise<LegalNotice | null> {
    return this.inAppLanguage('privacy', (doc, lang) => {
      const sections = this.sectionsOf(doc);
      return sections.length ? { lang, sections } : null;
    });
  }

  /** `terms.html`: one `<ol>` whose items are the clauses. */
  terms(): Promise<LegalTerms | null> {
    return this.inAppLanguage('terms', (doc, lang) => {
      const list = doc.querySelector('body > ol');
      if (!list?.children.length) {
        return null;
      }
      const words = (list.textContent ?? '').trim().split(/\s+/).length;
      return {
        lang,
        html: `<ol>${this.clean(list)}</ol>`,
        clauses: list.children.length,
        readingMinutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)),
      };
    });
  }

  /** The first text that can be read: the one in the app's language, then the main one. */
  private async inAppLanguage<T>(name: string, read: (doc: Document, lang: string) => T | null): Promise<T | null> {
    const lang = this.language.current;
    const main = async () => this.readFile(`${name}.html`, FALLBACK_LANGUAGE, read);
    return lang === FALLBACK_LANGUAGE ? main() : await this.readFile(`${name}.${lang}.html`, lang, read) ?? main();
  }

  private async readFile<T>(file: string, lang: string, read: (doc: Document, lang: string) => T | null): Promise<T | null> {
    const doc = await this.load(file);
    return doc && read(doc, lang);
  }

  private sectionsOf(doc: Document): LegalSection[] {
    let count = 0;
    return Array.from(doc.querySelectorAll('body > section')).map((section, i) => {
      const heading = section.querySelector('h2');
      const title = heading?.textContent?.trim() ?? '';
      heading?.remove();
      const number = title && !section.classList.contains('unnumbered') ? ++count : null;
      return { id: `legal-${section.id || i + 1}`, number, title, html: this.clean(section) };
    }).filter(s => s.title);
  }

  private async load(file: string): Promise<Document | null> {
    try {
      const response = await fetch(`${FOLDER}/${file}`);
      // A missing file can also answer with the app's own index.html: that has neither sections nor clauses.
      return response.ok ? new DOMParser().parseFromString(await response.text(), 'text/html') : null;
    } catch {
      return null;
    }
  }

  /** Only text and structure: Angular's sanitizer removes scripts, styles, event handlers and unsafe links. */
  private clean(element: Element): string {
    return this.sanitizer.sanitize(SecurityContext.HTML, element.innerHTML) ?? '';
  }
}
