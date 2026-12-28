/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MenuController, ToastController, LoadingController, NavController } from '@ionic/angular/lazy';
import * as CustomValidators from '@globals/custom.validator';
import { curpBirthDate, curpBirthDateValidator, normalizeDate } from '@globals/utils/curp';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { ClientsService } from '@services/clients/clients.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { TranslateService } from '@ngx-translate/core';
import { BRAND } from '@core/brand/brand';
import { TermsConsentService } from '@services/terms/terms-consent.service';
import { KycSessionService } from '@services/kyc/kyc-session.service';
import { firstValueFrom } from 'rxjs';
import { EnrollmentFlowService, type PendingEnrollment, REGISTRATION_KEY } from '@services/registration/enrollment-flow.service';
import {
  PASSWORD_POLICY_MESSAGE, buildEnrollmentPayload, enrollmentErrorKey, isDuplicateMobileError, type RegistrationStep1,
} from '@services/registration/self-enrollment';
import { RegistrationDraftService } from '@services/registration/registration-draft.service';

/** Draft of this step (CURP and birth date) kept while the person goes back and forth. */
const DRAFT_KEY = 'person-step2';
import { PASSWORD_POLICY_REGEX } from '@globals/constants/validation.constants';

@Component({
    selector: 'app-tab2',
    templateUrl: './tab2.page.html',
    // Same hero + sheet system as step 1 (tab1.page.scss) plus the step-2 parts (tab2.page.scss).
    styleUrls: ['../tab1/tab1.page.scss', './tab2.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class Tab2Page implements OnInit {
  /** Active institution: logo in the hero (brands/<id>/brand.ts). */
  public readonly brand = BRAND;


  /** Remote identification of this registration (consent, ID, liveness, face match): in memory only. */
  readonly kyc = inject(KycSessionService);



  registerForm: UntypedFormGroup;

  loading: any;

  waiting = false;

  /** Account created, activation code not entered yet. */
  pending: PendingEnrollment | null = null;

  /** The enrollment has just sent a code (the resend starts with its cooldown). */
  private justEnrolled = false;

  private readonly flow = inject(EnrollmentFlowService);

  private readonly drafts = inject(RegistrationDraftService);

  private readonly navCtrl = inject(NavController);

  private readonly cdr = inject(ChangeDetectorRef);

  /** State set after an await: the page sits under OnPush ancestors, so it asks to be checked. */
  private setPending(pending: PendingEnrollment | null): void {
    this.pending = pending;
    this.cdr.markForCheck();
  }

  acceptTermsConditions = false;


  constructor(
    private router: Router,
    public formBuilder: UntypedFormBuilder,
    public menuCtrl: MenuController,
    private secureStore: SecureStoreService,
    private clientsService: ClientsService,
    private toastController: ToastController,
    public loadingController: LoadingController,
    public helpersService: HelpersService,
    private translate: TranslateService,
    private activatedRoute: ActivatedRoute
  ) {
    this.registerForm = formBuilder.group({
      uniqueId: ["", Validators.compose([
        Validators.required,
        Validators.maxLength(18),
        CustomValidators.ValidateCurp
      ])],
      dateOfBirth: ["", Validators.required],
      dateFormat: "yyyy-MM-dd",
      locale: "es",
      authenticationMode: "email",
    }, { validators: curpBirthDateValidator('uniqueId', 'dateOfBirth') });
  }

  ngOnInit() {
    this.start();
  }

  /** The date of birth was filled in from the CURP (it follows the CURP until the person picks another one). */
  private birthFromCurp = false;

  /** Date written in the CURP typed, for the date field (offered with one tap; a different date is flagged). */
  get curpDate(): string | null {
    return curpBirthDate(this.registerForm.get('uniqueId')?.value);
  }

  /** True once the Terms and Conditions were read to the end; until then the checkbox stays disabled. */
  termsRead = false;

  private readonly termsConsent = inject(TermsConsentService);

  ionViewWillEnter() {
    this.flow.pending().then(pending => this.setPending(pending));
    // Coming back from the Terms page: apply its decision (accepted / cancelled). The checkbox can only be
    // ticked once the whole document has been read (TermsConsentService).
    this.termsRead = this.termsConsent.isRead;
    const decision = this.termsConsent.takeDecision();
    if (decision === 'accepted') {
      this.acceptTermsConditions = true;
    } else if (decision === 'declined') {
      this.acceptTermsConditions = false;
    }
    if (!this.termsRead) {
      this.acceptTermsConditions = false;
    }
  }

  async start() {
    const curp = this.registerForm.get('uniqueId');
    const birth = this.registerForm.get('dateOfBirth');
    curp.valueChanges.subscribe(value => {
      curp.setValue(value.toUpperCase(), { emitEvent: false });
      // Compared on the device with the CURP read on the INE (the value is never uploaded).
      this.kyc.setDeclaredCurp(value);
      // The CURP contains the date of birth: fill it in (until the person picks another one).
      const fromCurp = curpBirthDate(value);
      if (fromCurp && (!birth.value || this.birthFromCurp)) {
        this.birthFromCurp = true;
        birth.setValue(fromCurp);
      }
    });
    birth.valueChanges.subscribe(value => {
      this.birthFromCurp = normalizeDate(value) === curpBirthDate(curp.value);
      this.kyc.setDeclaredBirthDate(value);
    });
    // Back from step 1, the terms or the identity check: what was typed is still here.
    const draft = this.drafts.get(DRAFT_KEY);
    if (draft) {
      this.registerForm.patchValue(draft);
    }
    this.registerForm.valueChanges.subscribe(() => {
      const { uniqueId, dateOfBirth } = this.registerForm.getRawValue();
      this.drafts.save(DRAFT_KEY, { uniqueId, dateOfBirth });
    });
    this.kyc.setDeclaredCurp(curp.value);
    this.kyc.setDeclaredBirthDate(birth.value);

    // The identity cards (../kyc) load the on-device face analysis themselves (FaceBiometricsService).
  }

  /** Back to step 1 with everything that was typed (step 2 stays in the draft). */
  editDetails(): void {
    this.navCtrl.navigateBack('/registration/client/tab1');
  }

  /** Step 1 (tab1) kept in the secure store; null when it is missing or incomplete. */
  private async step1(): Promise<RegistrationStep1 | null> {
    const value = await this.secureStore.get<RegistrationStep1>(REGISTRATION_KEY).catch(() => null);
    // The mobile number moved to step 1: a draft saved by an older version without it goes back to step 1.
    return value?.mobileNumber && value.password && value.email ? value : null;
  }

  /**
   * «Registrar»: creates the client and its (still disabled) user with `POST /self/registration/client-user`,
   * then asks for the 6-digit code that the server e-mails (activation) and opens the login.
   */
  async register(): Promise<void> {
    // The identity check is required: without it the registration would leave an incomplete client file.
    if (this.waiting || !this.kyc.complete) {
      return;
    }
    const step1 = await this.step1();
    if (!step1) {
      await this.flow.toast(['Your details from the previous step are missing. Start the registration again.']);
      this.router.navigateByUrl('/registration/client/tab1');
      return;
    }
    // Global password policy: a draft saved by an older version must not reach the server (it would be rejected).
    if (!PASSWORD_POLICY_REGEX.test(step1.password)) {
      await this.helpersService.showErrorMessage('Update your password', PASSWORD_POLICY_MESSAGE);
      this.router.navigateByUrl('/registration/client/tab1');
      return;
    }
    const payload = buildEnrollmentPayload(step1, this.registerForm.value);
    this.waiting = true;
    await this.helpersService.presentLoading();
    try {
      await firstValueFrom(this.clientsService.postSelfEnrollment(payload));
    } catch (error) {
      await this.helpersService.hideLoading();
      this.waiting = false;
      this.cdr.markForCheck();
      await this.reportEnrollmentError(error);
      return;
    }
    await this.helpersService.hideLoading();
    this.waiting = false;
    this.setPending(await this.flow.savePending(payload.username, payload.email, payload.mobileNumber));
    this.justEnrolled = true;
    await this.activate();
  }

  /** «Activa tu cuenta» (also from the «activación pendiente» banner). */
  async activate(): Promise<void> {
    if (!this.pending || this.waiting) {
      return;
    }
    this.waiting = true;
    try {
      const justSent = this.justEnrolled;
      this.justEnrolled = false;
      if (await this.flow.openActivation(this.pending, justSent)) {
        this.setPending(null);
        await this.flow.completeActivation(busy => (busy ? this.helpersService.presentLoading() : this.helpersService.hideLoading()));
      }
    } finally {
      this.waiting = false;
      this.cdr.markForCheck();
    }
  }

  private async reportEnrollmentError(error: unknown): Promise<void> {
    const status = (error as { status?: number })?.status;
    if (status === 0 || status === 504) {
      await this.flow.toast(['We could not reach the server. Check your connection and try again.']);
      return;
    }
    // The mobile number (username) already has a user: offer to recover the password or to change the number.
    if (isDuplicateMobileError(error)) {
      const step1 = await this.step1();
      const role = await this.helpersService.showActionAlert('We could not create your account',
        'This mobile number is already registered. If it is yours, recover your password; otherwise change the number.',
        'Recover password', 'Change number');
      if (role === 'primary') {
        this.router.navigate(['/forgot-password'], { state: { username: step1?.mobileNumber ?? '' } });
      } else if (role === 'secondary') {
        this.editDetails();
      }
      return;
    }
    const key = enrollmentErrorKey(error);
    if (key) {
      await this.helpersService.showErrorMessage('We could not create your account', key);
      return;
    }
    await this.flow.toast(['Could not register user, please try again later']);
  }

  toOnlyRegex(key: string, regex: string) {
    const inputName = this.registerForm.get(key);
    inputName.valueChanges.subscribe(value => inputName.setValue( value.toUpperCase().replace(new RegExp(regex, 'g'), ""), { emitEvent: false }));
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

}
