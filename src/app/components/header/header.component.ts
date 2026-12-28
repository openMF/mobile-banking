/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, Input, ChangeDetectionStrategy } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { Router } from '@angular/router';

@Component({
    selector: 'app-header',
    templateUrl: './header.component.html',
    styleUrls: ['./header.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class HeaderComponent implements OnInit {

  @Input() img?: string;

  @Input() title?: string;

  @Input() bottomTitle?: string;

  @Input() centerTitle = true;

  @Input() menu?: boolean;

  @Input() svg?: boolean;

  @Input() backButton?: boolean;

  @Input() showNotifications?: boolean;

  @Input() defaultHref?: string;

  @Input() notifications?: string;

  @Input() dismissButton?: string;

  @Input() backButtonEnd?: string;

  @Input() home?: string;
  
  constructor(private modalController: ModalController, private router : Router) { }

  ngOnInit() {}

  public dismissModal() {
    this.modalController.dismiss();
  }

  public goNotifications(){
    this.router.navigate(['/notifications']);
  }

  public goHome(){
    this.router.navigate(['/dashboard']);
  }
}
