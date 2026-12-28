/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Directive, ElementRef, Input, OnDestroy, OnInit, Renderer2 } from '@angular/core';

/**
 * Scroll reveal: adds the `is-revealed` class the first time the element scrolls into view.
 * Styling lives with the page (start state on `[appReveal]`, end state on `.is-revealed`).
 * Without IntersectionObserver, or with "reduce motion" on, the element is revealed immediately.
 */
@Directive({
  selector: '[appReveal]',
  standalone: false
})
export class RevealDirective implements OnInit, OnDestroy {
  /** Extra delay in ms (for staggering items revealed together). */
  @Input() appRevealDelay = 0;

  private observer: IntersectionObserver | null = null;

  constructor(private el: ElementRef<HTMLElement>, private renderer: Renderer2) {}

  ngOnInit() {
    const node = this.el.nativeElement;
    this.renderer.setStyle(node, 'transition-delay', `${this.appRevealDelay}ms`);
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') {
      this.renderer.addClass(node, 'is-revealed');
      return;
    }
    this.observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        this.renderer.addClass(node, 'is-revealed');
        this.observer?.disconnect();
        this.observer = null;
      }
    }, { rootMargin: '0px', threshold: 0.01 });  // reveal as soon as any part is on screen
    this.observer.observe(node);
  }

  ngOnDestroy() {
    this.observer?.disconnect();
  }
}
