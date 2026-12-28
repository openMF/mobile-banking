/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthenticationService } from '@services/user/authentication.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-continue',
  templateUrl: './continue.page.html',
  styleUrls: ['./continue.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class ContinuePage implements OnInit {
  progress = 0;

  completedSteps = 0;

  totalSteps = 0;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthenticationService,
    private translate: TranslateService
  ) {}

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      this.progress = parseInt(params.progress, 10) || 0;
      this.completedSteps = parseInt(params.completedSteps, 10) || 0;
      this.totalSteps = parseInt(params.totalSteps, 10) || 0;
    });
  }

  goBack() {
    this.router.navigate(['/onboarding']);
  }
}
