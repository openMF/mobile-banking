/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MenuController, ToastController, AlertController } from '@ionic/angular/lazy';
import { HelpersService } from '@services/helpers/helpers.service';
import { TranslateService } from '@ngx-translate/core';
import { UserService } from '@services/user/user.service';
import { BRAND } from '@core/brand/brand';

@Component({
    selector: 'app-forgot-password',
    templateUrl: './forgot-password.page.html',
    styleUrls: ['./forgot-password.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ForgotPasswordPage implements OnInit {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  forgotForm: UntypedFormGroup;

  /** True while the recovery request is in flight (blocks double taps). */
  public isSubmitting = false;

  constructor(public alertController: AlertController,
              private router: Router,
              public formBuilder: UntypedFormBuilder,
              public menuCtrl: MenuController,
              private helpersService: HelpersService,
              private translate: TranslateService,
              private userService: UserService,
              private toastController: ToastController,
              private cdr: ChangeDetectorRef
            ) {

    this.forgotForm = formBuilder.group({
      username: ['', Validators.compose([
        Validators.required,
        Validators.pattern(/^[0-9]{10}$/)
      ])]
    });
  }

  ngOnInit() {
    this.menuCtrl.enable(false);
    this.menuCtrl.swipeGesture(false);
    // From the registration («este número ya tiene un usuario»): the mobile number arrives in router state.
    const username = String((history.state as { username?: string } | null)?.username ?? '').replace(/\D/g, '');
    if (/^\d{10}$/.test(username)) {
      this.forgotForm.patchValue({ username });
    }
  }

  forgot() {
    this.router.navigateByUrl('/home');
  }

  getActivationCode(presentAlert = true) {

    if (presentAlert) {
      if (this.forgotForm.invalid || this.isSubmitting) {
        return;
      }
      this.isSubmitting = true;
      this.cdr.markForCheck();
    }
    this.helpersService.presentLoading();
    this.userService.recoverPassword({
      username: this.forgotForm.get('username').value
    }, 'request').toPromise().then( resp => {
      if (!presentAlert) {
        // «Reenviar»: confirm only once the server accepted the request.
        this.translate.get('We sent you a new code.').toPromise().then(text => this.presentToast(text));
      }
      return (presentAlert ? this.presentAlertPrompt() : Promise.resolve() ).then( resp => {
        if (presentAlert && resp !== 'cancelar') {
          // The username travels in router state (not in the URL) so «Reenviar código» works on the next screen.
          this.router.navigate([ '/forgot-password', 'renew-password' ], { state: { username: this.forgotForm.get('username').value } });
        }
      } );
    } ).catch( async error => {

      if (error.status === 504 || error.status === 0) {

      } else {
        await this.helpersService.showErrorMessage(
          'Incorrect data',
          'We did not find any user with the data provided'
        );
      }

    } ) .finally( () => {
      this.helpersService.hideLoading();
      if (presentAlert) {
        this.isSubmitting = false;
        this.cdr.markForCheck();
      }
    } );

  }

  presentToast(message): boolean {
    this.toastController.create({
      message,
      duration: 5000
    }).then(toastData => {
      toastData.present();
    });

    return false;
  }

  /**
   * «Solo un paso más / ¡Revisa tu correo!»: same design as the app's other alerts (cssClass 'fb-alert'),
   * with a mail icon, Continuar as the main action, Reenviar as secondary and Cancelar as a text button.
   * Resolves 'cancelar' on Cancel and undefined on Continue (the caller then opens renew-password).
   */
  presentAlertPrompt(): Promise<'cancelar' | undefined> {
    this.helpersService.hideLoading();

    return new Promise<'cancelar' | undefined>(async resolve => {
      const message = 'We sent you a verification code to your registered email. If it did not arrive, tap Resend.';
      const translate = await this.translate.get([
        'Just one more step',
        'Check your email!',
        message,
        'Resend',
        'Cancel',
        'Continue'
      ]).toPromise();

      const alert = await this.alertController.create({
        cssClass: ['fb-alert', 'fb-alert--mail'],
        header: translate['Just one more step'],
        subHeader: translate['Check your email!'],
        message: translate[message],
        backdropDismiss: false,
        buttons: [
          {
            text: translate.Continue,
            cssClass: 'fb-alert__primary',
            handler: () => resolve(undefined)
          }, {
            text: translate.Resend,
            cssClass: 'fb-alert__secondary',
            handler: () => {
              // The success toast is shown by getActivationCode(false) once the server answers.
              this.getActivationCode(false);
              return false;
            }
          }, {
            text: translate.Cancel,
            role: 'cancel',
            cssClass: 'fb-alert__ghost',
            handler: () => resolve('cancelar')
          }
        ]
      });

      await alert.present();
    });
  }

}
