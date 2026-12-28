/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, OnDestroy, ViewChild, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Subscription } from 'rxjs';
import { ActivatedRoute } from '@angular/router';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { AuthenticationService } from '@services/user/authentication.service';
import { NavController, IonInput } from '@ionic/angular/lazy';
import { UserService } from '@services/user/user.service';
import { ModalController } from '@ionic/angular/lazy';
import { HelpersService } from '@services/helpers/helpers.service';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, USERNAME_MAX_LENGTH } from '@globals/constants/validation.constants';
import { User } from '@globals/interfaces/user';

import { CryptoService } from '@globals/utils/crypto.service';
import { BRAND } from '@core/brand/brand';

@Component({
    selector: 'app-second-login',
    templateUrl: './second-login.page.html',
    styleUrls: ['./second-login.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SecondLoginPage implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  public limitSelected = 4;

  public seletedNumbers: number[] = [];

  public show = false;

  public pin = '';

  public type: 'pin' | 'confirm-pin' | 'login' = 'pin';

  private errorNumberCount = 0;

  public incorrectPin = false;

  public lastClientLogin = '';

  public loginForm: UntypedFormGroup;

  public icon = true;

  public inputType = 'password';

  public attempts = 0;

  /** Wrong passwords allowed before switching to username + password. */
  private readonly maxAttempts = 3;

  @ViewChild('passwordInput') passwordInput: IonInput;

  /** Inline sign-in error ('credentials' | 'session' | 'unknown'), cleared when the user edits the field. */
  public authError: 'credentials' | 'session' | 'unknown' | null = null;

  public shake = false;

  private formSub: Subscription;

  get attemptsLeft(): number {
    return Math.max(0, this.maxAttempts - this.attempts);
  }

  public isSubmitting = false;

  /** Stored username (10-digit phone), shown masked: •••• 5678. */
  private storedUsername = '';

  // Expose constants to template
  readonly PASSWORD_MAX_LENGTH = PASSWORD_MAX_LENGTH;

  readonly USERNAME_MAX_LENGTH = USERNAME_MAX_LENGTH;

  constructor(
    private activatedRoute: ActivatedRoute,
    private navCtrl: NavController,
    private secureStore: SecureStoreService,
    private authenticationService: AuthenticationService,
    private userService: UserService,
    private helpersService: HelpersService,
    public modalCtrl: ModalController,
    public formBuilder: UntypedFormBuilder,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    const { type } = this.activatedRoute.snapshot.params;
    const { code } = this.activatedRoute.snapshot.queryParams;
    if (type !== 'pin' && type !== 'confirm-pin' && type !== 'login') {
      this.type = 'pin';
    } else {
      this.type = type;
    }
    this.pin = code || '';
    this.secureStore.get<string>('last-client').then( lastCient => {
      this.lastClientLogin = lastCient || '';
      // Zoneless app: re-render once the stored name arrives.
      this.cdr.markForCheck();
    } );

    this.loginForm = this.formBuilder.group({
      username: ['', Validators.compose([
        Validators.required,
        Validators.minLength(10)
      ])],
      password: ['', Validators.compose([
        Validators.required,
        Validators.minLength(PASSWORD_MIN_LENGTH),
        Validators.maxLength(PASSWORD_MAX_LENGTH)
      ])]
    });
    this.formSub?.unsubscribe();
    this.formSub = this.loginForm.valueChanges.subscribe(() => this.clearAuthError());

    this.secureStore.get<string>('username').then( username => {
      this.loginForm.get('username').setValue(username);
      this.storedUsername = username || '';
      this.cdr.markForCheck();
    } );

  }

  /** "MARIA ELENA EJEMPLO" → "Maria Elena" (first two words), for the greeting. */
  get displayName(): string {
    const words = (this.lastClientLogin || '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 2);
    return words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  /** "5512345678" → "•••• 5678". */
  get maskedUsername(): string {
    const u = (this.storedUsername || '').toString();
    return u.length >= 4 ? `•••• ${u.slice(-4)}` : '';
  }

  get lenSelectedNumbers(): number {
    return this.seletedNumbers.length;
  }

  get buttonDisabled(): boolean {
    let disabled = true;
    switch (this.type) {
      case 'pin':
        disabled = this.lenSelectedNumbers !== this.limitSelected;
        break;
      case 'confirm-pin':
        disabled = this.lenSelectedNumbers !== this.limitSelected || this.pin !== this.seletedNumbers.join('');
        break;
      case 'login':
        disabled = this.lenSelectedNumbers !== this.limitSelected;
        break;
    }
    return disabled;
  }

  get buttonText(): string {
    let label = '';
    switch (this.type) {
      case 'pin':
        label = 'Continue';
        break;
      case 'confirm-pin':
        label = 'Accept';
        break;
      case 'login':
        label = 'Sign in';
        break;
    }

    return label;
  }

  public add(number: number): void {
    this.incorrectPin = false;
    if (this.seletedNumbers.length >= this.limitSelected) {
      return;
    }
    this.seletedNumbers.push(number);
    // PIN entry logged for debugging - disabled to prevent sensitive data exposure
  }

  public delete(): void {
    this.incorrectPin = false;
    if (!this.seletedNumbers.length) {
      return;
    }
    this.seletedNumbers.pop();
    // PIN deletion logged for debugging - disabled to prevent sensitive data exposure
  }

  viewPassword() {
    if (this.icon) {
      this.icon = false;
      this.inputType = 'text';
    } else {
      this.icon = true;
      this.inputType = 'password';
    }
  }

  public goToRoute(): void {
    switch (this.type) {
      case 'pin':
        this.navCtrl.navigateRoot(['/second-login', { type: 'confirm-pin' }], { queryParams: { code: this.seletedNumbers.join('') } });
        break;
      case 'confirm-pin':
        this.encryptPIN();
        this.navCtrl.navigateRoot(['/dashboard']);
        break;
      case 'login':
        //this.decryptUser();
        this.signIn();
        break;
    }
  }

  get headerTitle(): string {
    if (this.type === 'login') { return ''; }
    if (this.type === 'pin') { return 'Set PIN'; }
    if (this.type === 'confirm-pin' && this.limitSelected === this.lenSelectedNumbers && this.buttonDisabled) {
      this.incorrectPin = true;
    }
    if (this.type === 'confirm-pin') { return 'Confirm PIN'; }
    return '';
  }

  get showBackButton(): boolean {
    return this.type === 'pin' || this.type === 'confirm-pin';
  }

  get showSignInButton(): boolean {
    return this.type === 'pin' || this.type === 'confirm-pin' ? false : true;
  }

  private async encryptPIN() {
    const PIN = this.seletedNumbers.join('');
    const user = {
      username: this.userService.username,
      password: this.userService.password,
      curp: this.userService.curp,
      email: this.userService.email
    };
    const userString = JSON.stringify(user);
    const ciphertext = await CryptoService.aesEncrypt(userString, PIN);
    await this.secureStore.set('user-hash', ciphertext);
  }

  public goLogin() {
    this.authenticationService.logout(true);
  }

  private async decryptUser() {
    const PIN = this.seletedNumbers.join('');
    this.incorrectPin = false;
    this.secureStore.get<string>('user-hash')
      .then(async encryptedUser => {
        const text = await CryptoService.aesDecrypt(encryptedUser, PIN);
        const usuario = JSON.parse(text);
        const credentials: User = { username: usuario.username, password: usuario.password };
        this.authenticationService.login(credentials, false);
      })
      .catch(err => {
        // Error details are intentionally not logged to prevent information leakage.
        this.incorrectPin = true;
        this.seletedNumbers = [];
        this.errorNumberCount++;
        // si el usuario pone mal el pin 3 veces, lo mandamos al login y borramos el hash guardado
        if (this.errorNumberCount === 3) {
          this.secureStore.remove('user-hash');
          this.navCtrl.navigateRoot(['/login']);
        }
      });
  }

  signIn() {
    if (this.loginForm.invalid || this.isSubmitting) {
      return;
    }
    // login() expects ONE User object ({ username, password }). Passing two strings made
    // user.username/user.password undefined, so the request body was sent as "{}".
    const credentials: User = {
      username: this.loginForm.get('username').value,
      password: this.loginForm.get('password').value
    };
    this.isSubmitting = true;
    this.cdr.markForCheck();
    // Don't hash password - send as-is to the new API
    this.clearAuthError();
    this.authenticationService.login(credentials, false, { inlineErrors: true }).catch( async err => {
      const kind = err?.authErrorKind;
      if (kind === 'credentials') {
        this.attempts++;
        if (this.attempts >= this.maxAttempts) {
          // Same rule as before: after 3 wrong passwords, sign in with username + password.
          this.attempts = 0;
          this.goLogin();
          return;
        }
      }
      if (kind === 'locked') {
        this.helpersService.blockYourAccountMessage(credentials.username);
      } else if (kind === 'credentials' || kind === 'session' || kind === 'unknown') {
        this.showAuthError(kind);
      }
    }).finally(() => {
      this.isSubmitting = false;
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy() {
    this.formSub?.unsubscribe();
  }

  /** Inline error: shake the field, clear and focus it so the user can retype right away. */
  private showAuthError(kind: 'credentials' | 'session' | 'unknown') {
    this.authError = kind;
    if (kind === 'credentials') {
      const password = this.loginForm.get('password');
      password.setValue('', { emitEvent: false });
      // Fresh field: the alert explains what happened, so no "required" message under it.
      password.markAsPristine();
      password.markAsUntouched();
      this.shake = false;
      this.cdr.markForCheck();
      requestAnimationFrame(() => {
        this.shake = true;
        this.cdr.markForCheck();
        setTimeout(() => { this.shake = false; this.cdr.markForCheck(); }, 520);
      });
      setTimeout(() => this.passwordInput?.setFocus(), 80);
    }
    this.cdr.markForCheck();
  }

  public clearAuthError() {
    if (this.authError) {
      this.authError = null;
      this.cdr.markForCheck();
    }
  }

  // toOnlyRegex removed - no longer needed for password fields

}
