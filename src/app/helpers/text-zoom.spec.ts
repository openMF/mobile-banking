/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { publishTextZoom } from './text-zoom';

describe('publishTextZoom', () => {
  afterEach(() => document.documentElement.style.removeProperty('--text-zoom'));

  const published = () => document.documentElement.style.getPropertyValue('--text-zoom');

  it('publishes 1 when the text is not enlarged, and leaves nothing in the page', () => {
    const before = document.body.childElementCount;

    expect(publishTextZoom()).toBe(1);
    expect(published()).toBe('1');
    expect(document.body.childElementCount).toBe(before);
  });

  it('publishes the factor of an enlarged phone', () => {
    spyOn(window, 'getComputedStyle').and.returnValue({ fontSize: '130px' } as CSSStyleDeclaration);

    expect(publishTextZoom()).toBe(1.3);
    expect(published()).toBe('1.3');
  });

  it('falls back to 1 when the size cannot be read', () => {
    spyOn(window, 'getComputedStyle').and.returnValue({ fontSize: '' } as CSSStyleDeclaration);

    expect(publishTextZoom()).toBe(1);
  });
});
