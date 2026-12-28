/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Directive, ElementRef, Input, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/**
 * Shows a legal text (already sanitized by `LegalTextService`) inside the element and completes it for the app: links
 * open outside and say so to screen readers, and table cells carry their column title for the stacked layout of phones.
 * The page styles the text with `::ng-deep`, because Angular does not scope elements it did not render.
 */
@Directive({
  selector: '[appLegalText]',
  standalone: false
})
export class LegalTextDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly translate = inject(TranslateService);

  @Input() set appLegalText(html: string | null | undefined) {
    this.host.innerHTML = html ?? '';
    this.host.querySelectorAll<HTMLAnchorElement>('a[href]').forEach(link => {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const note = document.createElement('span');
      note.className = 'sr-only';
      note.textContent = ` ${this.translate.instant('(opens outside the app)')}`;
      link.append(note);
    });
    this.host.querySelectorAll('table').forEach(table => {
      const titles = Array.from(table.querySelectorAll<HTMLTableCellElement>('thead th')).map(th => th.abbr || th.textContent?.trim() || '');
      table.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach(row =>
        Array.from(row.cells).forEach((cell, i) => cell.dataset.label = titles[i] ?? ''));
    });
  }
}
