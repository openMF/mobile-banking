/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { HelpersService } from '@services/helpers/helpers.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
    selector: 'app-collect-codi',
    templateUrl: './collect-codi.page.html',
    styleUrls: ['./collect-codi.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CollectCodiPage implements OnInit {

  public formGroup: UntypedFormGroup;

  constructor(
    protected formBuilder: UntypedFormBuilder,
    protected router: Router,
    protected helpersService: HelpersService,
    protected translate: TranslateService
  ) { }

  ngOnInit() {
    this.formGroup = this.formBuilder.group({
      amount: ['', [Validators.required, Validators.min(1)]],
      concept: ['', [Validators.required, Validators.minLength(5)]],
      reference: '',
    });

  }

  get formControls() {
    return this.formGroup.controls;
  }

  public onCancel(): void {

    this.translate.get([
      'Cancel',
      'Do you want to cancel the collect with CoDi?'
    ]).subscribe((resp: any) => {
      this.helpersService
        .showAlert(resp.Cancel, resp['Do you want to cancel the collect with CoDi?'])
        .then(() => this.router.navigate(['/dashboard']));
    })
  }

  public onClick(): void {

    // if (this.formGroup.invalid || true) {
    //   return;
    // }

    console.log(this.formGroup.value);

    this.translate.get([
      'Confirm',
      'The information is correct?'
    ]).subscribe((resp: any) => {
      this.helpersService
        .showAlert(resp.Confirm, resp['The information is correct?'])
        .then(() =>
          this.router.navigate(['collect-codi', 'generate-qr'], { queryParams: this.formGroup.value })
        );
    });
  }

}
