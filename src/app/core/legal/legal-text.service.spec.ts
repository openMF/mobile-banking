/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { type AppLanguage, LanguageService } from '@services/language/language.service';
import { LegalTextService } from './legal-text.service';

describe('LegalTextService', () => {
  let service: LegalTextService;
  let language: { current: AppLanguage };

  const answer = (body: string, status = 200) =>
    spyOn(window, 'fetch').and.resolveTo(new Response(body, { status }));

  beforeEach(() => {
    language = { current: 'es' };
    TestBed.configureTestingModule({ providers: [{ provide: LanguageService, useValue: language }] });
    service = TestBed.inject(LegalTextService);
  });

  it('splits the privacy notice into its titled parts', async () => {
    const fetched = answer('<section id="quienes"><h2> ¿Quiénes somos? </h2><p>Una <b>caja</b>.</p></section><section><h2>Datos</h2><ul><li>CURP</li></ul></section>');
    const parts = (await service.privacy())?.sections;
    expect(fetched).toHaveBeenCalledOnceWith('assets/brand/legal/privacy.html');
    expect(parts?.map(p => [p.id, p.title])).toEqual([['legal-quienes', '¿Quiénes somos?'], ['legal-2', 'Datos']]);
    expect(parts?.[0].html).toBe('<p>Una <b>caja</b>.</p>');
  });

  it('does not number an introduction or an annex', async () => {
    answer('<section class="unnumbered"><h2>Presentación</h2></section><section><h2>Datos</h2></section><section><h2>Fines</h2></section><section class="unnumbered"><h2>Formato</h2></section>');
    expect((await service.privacy())?.sections.map(p => p.number)).toEqual([null, 1, 2, null]);
  });

  it('counts the clauses and the reading time of the terms', async () => {
    answer(`<ol><li><p>${'palabra '.repeat(399)}</p></li><li><p>Fin</p><dl class="defs"><dt>Uno</dt></dl></li></ol>`);
    const terms = await service.terms();
    expect(terms?.clauses).toBe(2);
    expect(terms?.readingMinutes).toBe(2);
    expect(terms?.html).toMatch(/^<ol><li>.*class="defs".*<\/ol>$/);
  });

  it('removes anything that could run or restyle the app', async () => {
    answer('<ol><li onclick="alert(1)"><p style="color:red">Uno<script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">ver</a></p></li></ol>');
    const html = (await service.terms())?.html ?? '';
    expect(html).toContain('Uno');
    expect(html).not.toMatch(/<script|onclick|onerror|style=|href="javascript/);
  });

  it('answers null when the institution has no text', async () => {
    const fetched = answer('', 404);
    expect(await service.privacy()).toBeNull();
    expect(await service.terms()).toBeNull();
    // A development server answers a missing file with the app itself.
    fetched.and.callFake(() => Promise.resolve(new Response('<html><body><app-root></app-root></body></html>')));
    expect(await service.privacy()).toBeNull();
    expect(await service.terms()).toBeNull();
    fetched.and.rejectWith(new TypeError('network'));
    expect(await service.privacy()).toBeNull();
  });

  describe('in the language of the app', () => {
    const files = (content: Record<string, string>) => spyOn(window, 'fetch').and.callFake(url => {
      const body = content[String(url).split('/').pop() ?? ''];
      return Promise.resolve(new Response(body ?? '', { status: body ? 200 : 404 }));
    });

    beforeEach(() => { language.current = 'en'; });

    it('shows the English text when the institution has one', async () => {
      files({
        'privacy.html': '<section><h2>Datos</h2></section>', 'privacy.en.html': '<section><h2>Data</h2></section>',
        'terms.html': '<ol><li>Uno</li></ol>', 'terms.en.html': '<ol><li>One</li></ol>',
      });
      const notice = await service.privacy();
      expect([notice?.lang, notice?.sections[0].title]).toEqual(['en', 'Data']);
      const terms = await service.terms();
      expect([terms?.lang, terms?.html]).toEqual(['en', '<ol><li>One</li></ol>']);
    });

    it('shows the main text, and says that it is in Spanish, when there is no English one', async () => {
      const fetched = files({ 'privacy.html': '<section><h2>Datos</h2></section>', 'terms.html': '<ol><li>Uno</li></ol>' });
      expect(await service.privacy()).toEqual(jasmine.objectContaining({ lang: 'es' }));
      expect(await service.terms()).toEqual(jasmine.objectContaining({ lang: 'es', html: '<ol><li>Uno</li></ol>' }));
      // A development server answers a missing file with the app itself.
      fetched.and.callFake(url => Promise.resolve(new Response(String(url).includes('.en.') ? '<html><body><app-root></app-root></body></html>' : '<ol><li>Uno</li></ol>')));
      expect((await service.terms())?.lang).toBe('es');
    });

    it('does not look for a translation when the app is in Spanish', async () => {
      language.current = 'es';
      const fetched = files({ 'terms.html': '<ol><li>Uno</li></ol>', 'terms.en.html': '<ol><li>One</li></ol>' });
      expect((await service.terms())?.lang).toBe('es');
      expect(fetched).toHaveBeenCalledOnceWith('assets/brand/legal/terms.html');
    });
  });

  it('can read the texts that the active brand brings', async () => {
    const brings = async (file: string) => (await fetch(`assets/brand/legal/${file}`)).ok;
    const privacy = await service.privacy();
    expect(!!privacy).toBe(await brings('privacy.html'));
    for (const part of privacy?.sections ?? []) {
      expect(part.html.length).withContext(part.title).toBeGreaterThan(20);
    }
    expect(!!(await service.terms())).toBe(await brings('terms.html'));
  });

  it('has the same parts and clauses in both languages, when the active brand brings both', async () => {
    const shape = async () => {
      const [notice, terms] = [await service.privacy(), await service.terms()];
      return { ids: notice?.sections.map(p => p.id), clauses: terms?.clauses, langs: [notice?.lang, terms?.lang] };
    };
    const spanish = await shape();
    language.current = 'en';
    const english = await shape();
    if (english.langs.every(lang => lang === 'en')) {
      expect({ ...english, langs: [] }).toEqual({ ...spanish, langs: [] });
    } else {
      expect(english).toEqual(spanish);
    }
  });
});
