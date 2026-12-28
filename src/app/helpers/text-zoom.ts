/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Android's «font size» setting enlarges every CSS font size in the WebView, whatever its unit.
 * Publishes that factor as --text-zoom, for the few texts that have to fit a fixed space: the data
 * printed on the account card and the names in the bottom bar. Everything else keeps the enlarged size.
 */
export function publishTextZoom(doc: Document = document): number {
  const probe = doc.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;font-size:100px';
  doc.body.appendChild(probe);
  const zoom = parseFloat(getComputedStyle(probe).fontSize) / 100;
  probe.remove();
  const factor = zoom > 0 ? zoom : 1;
  doc.documentElement.style.setProperty('--text-zoom', String(factor));
  return factor;
}
