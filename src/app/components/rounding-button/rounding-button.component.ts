/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, Input, ChangeDetectionStrategy } from '@angular/core';

@Component({
    selector: 'app-rounding-button',
    templateUrl: './rounding-button.component.html',
    styleUrls: ['./rounding-button.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class RoundingButtonComponent implements OnInit {
  
  @Input() title: string;

  @Input() disabled = false;

  @Input() link: string|string[];

  @Input() iconType: 'check'|'add'|'close';

  constructor() { }

  ngOnInit() {
    console.log(this.disabled);
  }

}
