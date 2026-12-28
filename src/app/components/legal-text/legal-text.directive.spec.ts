/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { LegalTextModule } from './legal-text.module';

@Component({ template: '<div [appLegalText]="html"></div>', standalone: false })
class HostComponent {
  html: string | null = '<p>Ver <a class="ext" href="https://example.org">example.org</a></p>'
    + '<table><thead><tr><th scope="col" abbr="QUIÉN">QUIÉN RECIBE</th><th>PARA QUÉ</th></tr></thead><tbody><tr><td>A</td><td>B</td></tr></tbody></table>';
}

describe('LegalTextDirective', () => {
  const render = (html?: string | null) => {
    TestBed.configureTestingModule({ declarations: [HostComponent], imports: [LegalTextModule, TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(HostComponent);
    if (html !== undefined) {
      fixture.componentInstance.html = html;
    }
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('div') as HTMLElement;
  };

  it('links open outside the app and say so', () => {
    const link = render().querySelector('a')!;
    expect([link.target, link.rel]).toEqual(['_blank', 'noopener noreferrer']);
    expect(link.querySelector('.sr-only')?.textContent).toContain('opens outside');
  });

  it('table cells carry their short column title', () => {
    expect(Array.from(render().querySelectorAll('td')).map(td => td.dataset.label)).toEqual(['QUIÉN', 'PARA QUÉ']);
  });

  it('is empty while there is no text', () => {
    expect(render(null).innerHTML).toBe('');
  });
});
