/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { LoadingController, AlertController, NavController, ModalController } from '@ionic/angular/lazy';
import { BehaviorSubject } from 'rxjs';
import { PASSWORD_MAX_LENGTH } from '@globals/constants/validation.constants';
import { NoInternetComponent, ConnectivityStatus } from '@components/no-internet/no-internet.component';
import { SessionWarningChoice, SessionWarningComponent } from '@components/session-warning/session-warning.component';
import { TranslateService } from '@ngx-translate/core';
import { User } from '@globals/interfaces/user';
import { formatDate } from '@angular/common';
import { environment } from '@env';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { CryptoService } from '@globals/utils/crypto.service';

export interface ConfirmOptions {
  /** Translation key of the main button. */
  accept?: string;
  /** Deleting or losing something: red main button. */
  danger?: boolean;
}

/** Notice of the session about to close, opened by openSessionWarning(). */
export interface SessionWarningRef {
  update(seconds: number): void;
  close(): void;
}

/** One value asked inside an alert; every text is a translation key. */
export interface AlertQuestion {
  title: string;
  text: string;
  placeholder: string;
  required: string;
  action: string;
  type: 'password' | 'text';
  maxlength: number;
  autocomplete: string;
  variant?: string;
  extra?: { text: string; run: () => void };
  submit: (value: string) => Promise<string | null>;
}

/** Contents of 'user-hash'. */
export interface StoredUser extends User {
  curp: string;
  email: string;
}

@Injectable({
  providedIn: 'root'
})
export class HelpersService {

  flagNoInternetOpen = false;

  isLoading = false;

  constructor(
    protected loadingController: LoadingController,
    protected translate: TranslateService,
    protected alertController: AlertController,
    private navCtrl: NavController,
    private secureStore: SecureStoreService,
    private modalController: ModalController
  ) { }

  async presentLoading(text?: string) {
    // console.log("Presenting loading...")
    if (this.isLoading) {
      return;
    }
    this.isLoading = true;
    const message = text ? text : 'Please wait...';
    this.translate.get(message).subscribe(async message => {

      return await this.loadingController.create({ message
        // duration: 5000,
      }).then(a => {
        a.present().then(() => {
          // console.log('presented');
          if (!this.isLoading) {
            a.dismiss().then(() => console.log('abort presenting'));
          }
        });
      });
    //   this.loading = await this.loadingController.create({ message });
    //   this.loading.present();
    //   console.log("Loading exists present:", this.loading);
    });
  }

  // async hideLoading() {
  //   this.isLoading = false;
  //   return await this.loadingController.dismiss().then(() => {}//console.log('dismissed'
  //   );
  // }

  public async hideLoading(): Promise<any> {
    if (!this.isLoading) {
      return;
    }
    this.isLoading = false;
    return new Promise<any>(resolve => {
      setTimeout(() => this.loadingController.dismiss().then(() => resolve(undefined)), 300);
    });
  }

  /**
   * Yes/no question with the app's design. Resolves 'Accept' on the main action; rejects 'Cancel' otherwise.
   * `header` and `message` come already translated; `options.accept` is a translation key.
   */
  public async showAlert(header: string, message: string, options: ConfirmOptions = {}): Promise<string> {
    const accept = options.accept ?? 'Yes, continue';
    const t = await this.translate.get([accept, 'No, go back']).toPromise();
    const alert = await this.alertController.create({
      cssClass: options.danger ? ['fb-alert', 'fb-alert--danger'] : 'fb-alert',
      header,
      message,
      buttons: [
        { text: t[accept], role: 'accept', cssClass: options.danger ? 'fb-alert__danger' : 'fb-alert__primary' },
        { text: t['No, go back'], role: 'cancel', cssClass: 'fb-alert__secondary' }
      ]
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'accept') {
      return Promise.reject('Cancel');
    }
    return 'Accept';
  }

  private noInternetModal: HTMLIonModalElement | null = null;
  private connectivity$: BehaviorSubject<ConnectivityStatus> | null = null;

  private serviceUnavailableOpen = false;

  /** Closes the "no internet" dialog when the connection comes back. */
  public dismissNoInternet() {
    // The dialog shows "Conexión restablecida" and closes itself.
    this.connectivity$?.next('online');
  }

  /** The phone is online but the bank's service didn't answer (timeout, gateway error). */
  public async showServiceUnavailable() {
    if (this.serviceUnavailableOpen || this.flagNoInternetOpen) {
      return;
    }
    this.serviceUnavailableOpen = true;
    const t = await this.translate.get(['Service unavailable', 'We could not reach the bank right now. Please try again in a few minutes.', 'Accept']).toPromise();
    const alert = await this.alertController.create({
      cssClass: 'fb-alert',
      header: t['Service unavailable'],
      message: t['We could not reach the bank right now. Please try again in a few minutes.'],
      buttons: [{ text: t.Accept, cssClass: 'fb-alert__primary' }],
      backdropDismiss: true
    });
    alert.onDidDismiss().then(() => this.serviceUnavailableOpen = false);
    await alert.present();
  }

  public async showNoInternet() {
    if (this.flagNoInternetOpen) {
      return;
    }
    this.flagNoInternetOpen = true;
    this.connectivity$ = new BehaviorSubject<ConnectivityStatus>('offline');
    try {
      const modal = await this.modalController.create({
        component: NoInternetComponent,
        componentProps: { status$: this.connectivity$ },
        cssClass: 'no-internet-modal',
        backdropDismiss: false
      });
      this.noInternetModal = modal;
      modal.onDidDismiss().then(() => {
        this.flagNoInternetOpen = false;
        this.noInternetModal = null;
        this.connectivity$?.complete();
        this.connectivity$ = null;
      });
      await modal.present();
    } catch (e) {
      this.flagNoInternetOpen = false;
      this.noInternetModal = null;
      this.connectivity$ = null;
    }
  }

  public async showSuccessMessage(header: string, message: string, routerLink?: string): Promise<void> {
    const t = await this.translate.get([header, message, 'Accept']).toPromise();
    const alert = await this.alertController.create({
      cssClass: ['fb-alert', 'fb-alert--success'],
      header: t[header],
      message: t[message],
      buttons: [
        {
          text: t.Accept,
          cssClass: 'fb-alert__primary',
          handler: () => {
            if (routerLink) { this.navCtrl.navigateRoot([routerLink]); }
          }
        }
      ]
    });
    await alert.present();
  }

  /**
   * «¿Sigues ahí?»: countdown before the session closes for inactivity. The reference is returned at once and
   * `close()` works even while the dialog is still being created, so it never stays on screen by itself.
   */
  public openSessionWarning(total: number, onChoice: (choice: SessionWarningChoice) => void): SessionWarningRef {
    const seconds$ = new BehaviorSubject(total);
    let modal: HTMLIonModalElement | null = null;
    let closed = false;
    this.modalController.create({
      component: SessionWarningComponent,
      componentProps: { seconds$, total, choose: onChoice },
      cssClass: 'session-warning-modal',
      backdropDismiss: false
    }).then(created => {
      if (closed) {
        created.remove();
        return undefined;
      }
      modal = created;
      return created.present();
    }).catch(() => undefined);
    return {
      update: seconds => seconds$.next(seconds),
      close: () => {
        if (!closed) {
          closed = true;
          modal?.dismiss(undefined, 'closed').catch(() => undefined);
        }
      }
    };
  }

  /**
   * The mobile banking access is locked: explains it and opens «Recupera tu acceso» (code by e-mail and new
   * password), with the mobile number already written. Renewing the password only removes the
   * lock on servers with the current plugin.
   */
  public async blockYourAccountMessage(username?: string): Promise<void> {
    const role = await this.showActionAlert(
      'Access locked',
      'For your security, we locked your access to mobile banking. We will send you a code so you can create a new password and sign in again.',
      'Recover access', 'Not now', 'fb-alert--lock');
    if (role === 'primary') {
      this.navCtrl.navigateRoot(['/forgot-password'], { state: { username } });
    }
  }

  /**
   * Asks for one value inside an alert (password, code). The alert stays open while `submit` answers with the
   * translation key of an error, and closes with `null`. Resolves `true` when it was completed.
   */
  public async askInAlert(question: AlertQuestion): Promise<boolean> {
    const keys = [question.title, question.text, question.placeholder, question.required, question.action, 'Cancel',
      ...(question.extra ? [question.extra.text] : [])];
    const t = await this.translate.get(keys).toPromise();
    let busy = false;
    const alert = await this.alertController.create({
      cssClass: ['fb-alert', question.variant ?? 'fb-alert--lock'],
      header: t[question.title],
      message: t[question.text],
      backdropDismiss: false,
      inputs: [{
        name: 'value',
        type: question.type,
        placeholder: t[question.placeholder],
        attributes: { maxlength: question.maxlength, autocomplete: question.autocomplete, 'aria-label': t[question.placeholder] }
      }],
      buttons: [
        {
          text: t[question.action],
          cssClass: 'fb-alert__primary',
          handler: (data: { value?: string }) => {
            if (!busy) {
              busy = true;
              answer((data?.value ?? '').trim()).finally(() => busy = false);
            }
            return false;
          }
        },
        ...(question.extra ? [{
          text: t[question.extra.text],
          cssClass: 'fb-alert__secondary',
          handler: () => { question.extra!.run(); return false; }
        }] : []),
        { text: t.Cancel, role: 'cancel', cssClass: 'fb-alert__ghost' }
      ]
    });
    const answer = async (value: string) => {
      const error = value ? await question.submit(value) : question.required;
      if (error === null) {
        await alert.dismiss(undefined, 'done');
        return;
      }
      alert.message = await this.translate.get(error).toPromise();
      alert.classList.add('fb-alert--invalid');
    };
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'done';
  }

  /**
   * User saved on this phone, or `null` if the password does not open it. As in Settings › Change password, the
   * key can be the password or its SHA-256, depending on the version that saved it.
   */
  public async readStoredUser(secret: string): Promise<StoredUser | null> {
    const saved = await this.secureStore.get<string>('user-hash');
    for (const key of [secret, await CryptoService.sha256(secret)]) {
      try {
        const user = JSON.parse(await CryptoService.aesDecrypt(saved, key));
        if (user?.username) {
          return user;
        }
      } catch {
        // Not this key.
      }
    }
    return null;
  }

  public async showErrorMessage(title?: string, text?: string): Promise<any> {
    const message = text ? text : 'Can not proccess the request right now. Try again later';
    const header = title ? title : 'Something went wrong';
    return this.translate.get([header, message, 'Accept']).toPromise().then(async translate => {
      const alert = await this.alertController.create({
        cssClass: 'fb-alert',
        header: translate[header],
        message: translate[message],
        buttons: [
          { text: translate.Accept, cssClass: 'fb-alert__primary' }
        ]
      });
      return await alert.present();
    });
  }

  /**
   * Styled alert («fb-alert») with a primary action and an optional secondary one; resolves with the role of
   * the button pressed ('primary' | 'secondary' | 'cancel' / 'backdrop').
   */
  public async showActionAlert(title: string, text: string, primary: string, secondary?: string, variant?: string): Promise<string | undefined> {
    const keys = [title, text, primary, ...(secondary ? [secondary] : [])];
    const t = await this.translate.get(keys).toPromise();
    const alert = await this.alertController.create({
      cssClass: variant ? ['fb-alert', variant] : 'fb-alert',
      header: t[title],
      message: t[text],
      buttons: [
        { text: t[primary], role: 'primary', cssClass: 'fb-alert__primary' },
        ...(secondary ? [{ text: t[secondary], role: 'secondary', cssClass: 'fb-alert__secondary' }] : []),
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role;
  }

  public getFormattedDate(): string {
    return formatDate(new Date(), environment.DATE_FORMAT, environment.LOCALE);
  }
}
