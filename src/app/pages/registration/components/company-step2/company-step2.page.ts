/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NavController } from '@ionic/angular/lazy';
import { Subscription, firstValueFrom } from 'rxjs';
import { BRAND } from '@core/brand/brand';
import * as CustomValidators from '@globals/custom.validator';
import { PASSWORD_POLICY_REGEX } from '@globals/constants/validation.constants';
import { curpBirthDate, curpBirthDateValidator, normalizeDate } from '@globals/utils/curp';
import { ClientsService } from '@services/clients/clients.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { KycSessionService } from '@services/kyc/kyc-session.service';
import {
  COMPANY_DOCUMENT_KINDS, COMPANY_DOCUMENT_RULES, CompanyDocumentsService, type CompanyDocumentKind,
} from '@services/registration/company-documents.service';
import { buildCompanyEnrollmentPayload, isValidCompanyRfc, type CompanyStep1 } from '@services/registration/company-enrollment';
import { CompanyOwnershipService } from '@services/registration/company-ownership.service';
import { EnrollmentFlowService, type PendingEnrollment, REGISTRATION_KEY } from '@services/registration/enrollment-flow.service';
import { PASSWORD_POLICY_MESSAGE, enrollmentErrorKey, isDuplicateMobileError } from '@services/registration/self-enrollment';
import { RegistrationDraftService } from '@services/registration/registration-draft.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { TermsConsentService } from '@services/terms/terms-consent.service';

/** Draft of this step kept while the person goes back and forth. */
const COMPANY_DRAFT_KEY = 'company-step2';

const DOC_LABELS: Record<CompanyDocumentKind, { title: string; hint: string; icon: string }> = {
  INCORPORATION_DEED: { title: 'Deed of incorporation', hint: 'PDF or photo, up to 20 MB', icon: 'document-text-outline' },
  PROOF_OF_ADDRESS: { title: 'Proof of address of the company', hint: 'PDF or photo, not older than 3 months, up to 10 MB', icon: 'home-outline' },
};

/**
 * «Empresas», step 2 of 2: mobile number, legal representative (name, CURP and birth date, checked against
 * the CURP and the ID), the representative's identity check (consent, ID, liveness), the company documents,
 * the shareholders with 25 % or more and the terms. «Registrar» posts `client-user` with legalFormId 2, then the same activation as people.
 */
@Component({
  selector: 'app-company-step2',
  templateUrl: './company-step2.page.html',
  styleUrls: ['../tab1/tab1.page.scss', '../tab2/tab2.page.scss', './company-step2.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CompanyStep2Page implements OnInit, OnDestroy {
  readonly brand = BRAND;

  readonly kyc = inject(KycSessionService);

  readonly docs = inject(CompanyDocumentsService);

  readonly ownership = inject(CompanyOwnershipService);

  readonly docKinds = COMPANY_DOCUMENT_KINDS;

  readonly docLabels = DOC_LABELS;

  readonly docAccept = COMPANY_DOCUMENT_RULES.INCORPORATION_DEED.types.join(',');

  readonly form: UntypedFormGroup;

  waiting = false;

  pending: PendingEnrollment | null = null;

  acceptTermsConditions = false;

  termsRead = false;

  /** Last file rejected, per document (type / size / empty). */
  docError: Partial<Record<CompanyDocumentKind, string>> = {};

  private justEnrolled = false;

  private birthFromCurp = false;

  private readonly router = inject(Router);

  private readonly clients = inject(ClientsService);

  private readonly helpers = inject(HelpersService);

  private readonly flow = inject(EnrollmentFlowService);

  private readonly secureStore = inject(SecureStoreService);

  private readonly termsConsent = inject(TermsConsentService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly drafts = inject(RegistrationDraftService);

  private readonly navCtrl = inject(NavController);

  private readonly subs: Subscription[] = [];

  constructor() {
    const fb = inject(UntypedFormBuilder);
    this.form = fb.group({
      mobileNumber: ['', [Validators.required, CustomValidators.ValidatePhoneNumber]],
      repFirstName: ['', [Validators.required, Validators.minLength(2), CustomValidators.ValidateText]],
      repLastName: ['', [Validators.required, Validators.minLength(2), CustomValidators.ValidateText]],
      repSurName: ['', [Validators.minLength(2), CustomValidators.ValidateText]],
      repCurp: ['', [Validators.required, Validators.maxLength(18), CustomValidators.ValidateCurp]],
      repBirthDate: ['', Validators.required],
    }, { validators: curpBirthDateValidator('repCurp', 'repBirthDate') });
  }

  /** Date written in the representative's CURP (offered in the date field; a different date is flagged). */
  get curpDate(): string | null {
    return curpBirthDate(this.form.get('repCurp')?.value);
  }

  get canRegister(): boolean {
    return this.form.valid && this.kyc.complete && this.docs.complete && this.ownership.complete
      && this.acceptTermsConditions && !this.waiting;
  }

  ngOnInit(): void {
    const letters = /[^A-Za-zÑñÄäËëÏïÖöÜüÁÉÍÓÚáéíóúÂÊÎÔÛâêîôûÀÈÌÒÙàèìòù ]/g;
    this.subs.push(
      this.clean('mobileNumber', /\D/g),
      this.clean('repFirstName', letters, true),
      this.clean('repLastName', letters, true),
      this.clean('repSurName', letters, true),
      this.clean('repCurp', /[^0-9A-Za-zÑñ]/g, true),
    );
    // Back from step 1, the terms or the identity check: what was typed is still here.
    const draft = this.drafts.get(COMPANY_DRAFT_KEY);
    if (draft) {
      this.form.patchValue(draft);
    }
    this.subs.push(this.form.valueChanges.subscribe(() => this.drafts.save(COMPANY_DRAFT_KEY, this.form.getRawValue())));
    const curp = this.form.get('repCurp');
    const birth = this.form.get('repBirthDate');
    this.subs.push(curp.valueChanges.subscribe(value => {
      // Compared on the device with the CURP read on the representative's ID (never uploaded).
      this.kyc.setDeclaredCurp(value);
      const fromCurp = curpBirthDate(value);
      if (fromCurp && (!birth.value || this.birthFromCurp)) {
        this.birthFromCurp = true;
        birth.setValue(fromCurp);
      }
    }));
    this.subs.push(birth.valueChanges.subscribe(value => {
      this.birthFromCurp = normalizeDate(value) === curpBirthDate(curp.value);
      this.kyc.setDeclaredBirthDate(value);
    }));
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  ionViewWillEnter(): void {
    this.flow.pending().then(pending => {
      this.pending = pending;
      this.cdr.markForCheck();
    });
    this.termsRead = this.termsConsent.isRead;
    const decision = this.termsConsent.takeDecision();
    if (decision === 'accepted') {
      this.acceptTermsConditions = true;
    } else if (decision === 'declined' || !this.termsRead) {
      this.acceptTermsConditions = false;
    }
  }

  /** A file was chosen for a company document. */
  onFile(kind: CompanyDocumentKind, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    const error = this.docs.set(kind, file);
    this.docError = { ...this.docError, [kind]: error ? this.docErrorKey(error) : undefined };
    this.cdr.markForCheck();
  }

  removeDoc(kind: CompanyDocumentKind): void {
    this.docs.remove(kind);
    this.docError = { ...this.docError, [kind]: undefined };
  }

  sizeLabel(bytes: number): string {
    return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  async register(): Promise<void> {
    if (!this.canRegister) {
      return;
    }
    const step1 = await this.secureStore.get<CompanyStep1>(REGISTRATION_KEY).catch(() => null);
    if (!step1?.password || !step1.companyName || !step1.companyTypeId || !isValidCompanyRfc(step1.rfc)) {
      await this.flow.toast(['Your details from the previous step are missing. Start the registration again.']);
      this.router.navigateByUrl('/registration/company/step1');
      return;
    }
    if (!PASSWORD_POLICY_REGEX.test(step1.password)) {
      await this.helpers.showErrorMessage('Update your password', PASSWORD_POLICY_MESSAGE);
      this.router.navigateByUrl('/registration/company/step1');
      return;
    }
    const payload = buildCompanyEnrollmentPayload(step1, this.form.value, this.ownership.payload());
    this.waiting = true;
    await this.helpers.presentLoading();
    try {
      await firstValueFrom(this.clients.postSelfEnrollment(payload as never));
    } catch (error) {
      await this.helpers.hideLoading();
      this.waiting = false;
      this.cdr.markForCheck();
      await this.reportError(error);
      return;
    }
    await this.helpers.hideLoading();
    this.waiting = false;
    this.pending = await this.flow.savePending(payload.username, payload.email, payload.mobileNumber, true);
    this.justEnrolled = true;
    this.cdr.markForCheck();
    await this.activate();
  }

  async activate(): Promise<void> {
    if (!this.pending || this.waiting) {
      return;
    }
    this.waiting = true;
    try {
      const justSent = this.justEnrolled;
      this.justEnrolled = false;
      if (await this.flow.openActivation(this.pending, justSent)) {
        this.pending = null;
        this.cdr.markForCheck();
        await this.flow.completeActivation(busy => (busy ? this.helpers.presentLoading() : this.helpers.hideLoading()));
      }
    } finally {
      this.waiting = false;
      this.cdr.markForCheck();
    }
  }

  private async reportError(error: unknown): Promise<void> {
    const status = (error as { status?: number })?.status;
    if (status === 0 || status === 504) {
      await this.flow.toast(['We could not reach the server. Check your connection and try again.']);
      return;
    }
    // The mobile number (username) already has a user: recover the password or change the number.
    if (isDuplicateMobileError(error)) {
      const role = await this.helpers.showActionAlert('We could not create your account',
        'This mobile number is already registered. If it is yours, recover your password; otherwise change the number.',
        'Recover password', 'Change number');
      if (role === 'primary') {
        this.router.navigate(['/forgot-password'], { state: { username: this.form.get('mobileNumber')?.value ?? '' } });
      } else if (role === 'secondary') {
        const field = document.querySelector('app-company-step2 ion-input[formcontrolname="mobileNumber"]') as HTMLIonInputElement | null;
        field?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        field?.setFocus();
      }
      return;
    }
    const key = enrollmentErrorKey(error);
    if (key) {
      // For a company the duplicated external id is the RFC.
      const message = key === 'This CURP is already registered. Sign in or contact us.'
        ? 'This RFC is already registered. Sign in or contact us.' : key;
      await this.helpers.showErrorMessage('We could not create your account', message);
      return;
    }
    await this.flow.toast(['Could not register user, please try again later']);
  }

  /** Back to step 1 (company data) with everything that was typed. */
  editDetails(): void {
    this.navCtrl.navigateBack('/registration/company/step1');
  }

  private docErrorKey(error: 'type' | 'size' | 'empty'): string {
    if (error === 'type') {
      return 'Use a PDF, JPG or PNG file.';
    }
    if (error === 'size') {
      return 'The file is too large.';
    }
    return 'The file is empty.';
  }

  private clean(key: string, notAllowed: RegExp, uppercase = false): Subscription {
    const control = this.form.get(key);
    return control.valueChanges.subscribe(value => {
      let text = String(value ?? '').replace(notAllowed, '');
      if (uppercase) {
        text = text.toUpperCase();
      }
      if (text !== (value ?? '')) {
        control.setValue(text);
      }
    });
  }
}
