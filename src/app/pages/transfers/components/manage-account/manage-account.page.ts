/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { ModalController, NavParams } from '@ionic/angular/lazy';
import { firstValueFrom } from 'rxjs';
import { ClientsService } from '@services/clients/clients.service';
import { UserService } from '@services/user/user.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { findSpeiParticipant } from '@core/catalogs/spei-participants';
import { BRAND } from '@core/brand/brand';
import { TransactionAuthorizationFlowService } from '@components/transaction-pin-authorize/transaction-authorization-flow.service';
import { apiErrorInfo, isPinError, pinErrorMessage } from '@services/transaction-pin/transaction-pin-helpers';
import { validateClabe } from '../../transfer-helpers';
import { accountKind, AccountKind, findBankOfClabe, onlyDigits, ownAccountNumber } from './manage-account-helpers';

export interface Bank {
  id: number;
  name: string;
  position: number;
  score: number;
  description: string;
  active: boolean;
  mandatory: boolean;
}

/** Tipos de cuenta de Fineract (PortfolioAccountType). */
export const LOAN_ACCOUNT = 1;
export const SAVINGS_ACCOUNT = 2;

/** Lo que recibe la pantalla de transferencias para seleccionar al beneficiario recién creado. */
export interface CreatedBeneficiary {
  id: number | string;
  accountNumber: string;
  source: 'tpt' | 'ext';
}

@Component({
    selector: 'app-manage-account',
    templateUrl: './manage-account.page.html',
    styleUrls: ['./manage-account.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ManageAccountPage implements OnInit {

  readonly brand = BRAND;

  readonly savings = SAVINGS_ACCOUNT;

  readonly loan = LOAN_ACCOUNT;

  public type: 'Create' | 'Update' = 'Create';

  public id: number | string;

  /** Si la alta debe regresar a la transferencia al terminar (BX-G10). */
  public returnToTransfer = false;

  /** Cuenta de la institución (TPT) u otro banco (SPEI); `null` mientras el número no está completo. */
  public kind: AccountKind = null;

  /** Nombre del participante receptor detectado automáticamente (BX-G06). */
  public participantName: string | null = null;

  /** Catálogo de bancos: solo hace falta para cuentas de otros bancos. `null` = no disponible. */
  public banks: Bank[] | null = [];

  public loadingBanks = false;

  /** El banco no se pudo deducir de la CLABE: lo elige la persona. */
  public chooseBank = false;

  /**
   * Autorizando o guardando: bloquea el doble envío y muestra el avance en el botón. Sin la capa de carga global:
   * al cerrarse junto con esta hoja dejaba la pantalla de atrás oculta para los lectores de pantalla.
   */
  public saving = false;

  public form = new FormGroup({
    accountNumber: new FormControl('', { nonNullable: true, validators: [Validators.required, c => this.validateAccount(c)] }),
    accountType: new FormControl<number>(SAVINGS_ACCOUNT, { nonNullable: true }),
    bankId: new FormControl<number | null>(null),
    name: new FormControl('', { nonNullable: true, validators: [c => this.validateName(c)] }),
    transferLimit: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.min(1)] })
  });

  constructor(
    protected modalController: ModalController,
    protected navParams: NavParams,
    private clientsService: ClientsService,
    private userService: UserService,
    private helpersService: HelpersService,
    private authorizationFlow: TransactionAuthorizationFlowService,
    private cdr: ChangeDetectorRef
  ) {
  }

  get editing(): boolean {
    return this.type === 'Update';
  }

  get canSave(): boolean {
    const bankReady = this.editing || this.kind !== 'other' || !!this.form.controls.bankId.value;
    return this.form.valid && bankReady && !this.saving;
  }

  ngOnInit() {
    const { data } = this.navParams;
    this.type = data.type;
    this.returnToTransfer = !!data.returnToTransfer;

    if (this.editing) {
      this.startEditing(data);
      return;
    }
    this.form.controls.accountNumber.valueChanges.subscribe(() => this.onAccountChanged());
    // «No encontramos esta cuenta» depende también del tipo: al cambiarlo se puede volver a intentar.
    this.form.controls.accountType.valueChanges.subscribe(() => this.form.controls.accountNumber.updateValueAndValidity());
    this.loadBanks();
  }

  /** Solo cambian el nombre y el límite: el servidor no acepta nada más. */
  private startEditing(data: Record<string, any>): void {
    const { id, name, accountNumber, transferLimit, accountType, source } = data;
    const digits = onlyDigits(accountNumber);
    this.id = id;
    this.kind = source === 'ext' ? 'other' : 'own';
    this.participantName = this.kind === 'other' ? findSpeiParticipant(digits)?.name || null : null;
    this.form.controls.accountNumber.disable({ emitEvent: false });
    this.form.controls.accountType.disable({ emitEvent: false });
    this.form.patchValue({
      accountNumber: digits,
      accountType: accountType?.id || SAVINGS_ACCOUNT,
      name: name || '',
      transferLimit: transferLimit ? String(transferLimit) : ''
    }, { emitEvent: false });
  }

  /** Lista del gateway. Si falla, el alta en la institución sigue disponible. */
  private loadBanks(): Promise<void> {
    this.loadingBanks = true;
    return firstValueFrom(this.clientsService.getBanks())
      .then((banks: Bank[]) => { this.banks = Array.isArray(banks) && banks.length ? banks : null; })
      .catch(() => { this.banks = null; })
      .finally(() => {
        this.loadingBanks = false;
        // La validez de una CLABE de otro banco depende de esta lista.
        this.form.controls.accountNumber.updateValueAndValidity();
        this.cdr.markForCheck();
      });
  }

  /** Con el número completo se sabe si la cuenta es de la institución o de qué banco es. */
  private onAccountChanged(): void {
    const digits = this.form.controls.accountNumber.value;
    const previousPrefix = this.clabePrefix;
    this.kind = accountKind(digits);
    this.clabePrefix = this.kind === 'other' ? digits.slice(0, 3) : '';
    this.participantName = this.kind === 'other' ? findSpeiParticipant(digits)?.name || null : null;

    const bank = this.kind === 'other' ? findBankOfClabe(digits, this.banks || []) : null;
    this.chooseBank = this.kind === 'other' && !bank && !!this.banks?.length;
    if (bank) {
      this.form.controls.bankId.setValue(bank.id);
    } else if (this.clabePrefix !== previousPrefix) {
      this.form.controls.bankId.setValue(null);
    }
  }

  private clabePrefix = '';

  /** Al pegar «012 345…» quedan solo los dígitos. */
  onAccountInput(value: unknown): void {
    this.keepDigits(this.form.controls.accountNumber, value, 18);
  }

  onLimitInput(value: unknown): void {
    this.keepDigits(this.form.controls.transferLimit, value, 5);
  }

  private keepDigits(control: FormControl<string>, value: unknown, max: number): void {
    const clean = onlyDigits(value).slice(0, max);
    if (clean !== control.value) {
      control.setValue(clean);
    }
  }

  /** Un número a medio escribir no se marca como error hasta salir del campo. */
  showError(name: 'accountNumber' | 'name' | 'transferLimit'): boolean {
    const control = this.form.controls[name];
    const incomplete = control.hasError('accountNumber') || control.hasError('required');
    return control.invalid && (control.touched || !incomplete);
  }

  private validateAccount(control: AbstractControl): ValidationErrors | null {
    const digits = String(control.value || '');
    if (!digits) {
      return null;
    }
    const kind = accountKind(digits);
    if (!kind) {
      return { accountNumber: true };
    }
    if (digits.length === 18 && !validateClabe(digits).ok) {
      return { clabeInvalid: true };
    }
    const number = ownAccountNumber(digits);
    if ((this.userService.myAccounts || []).some(a => String(a.accountNumber) === number)) {
      return { ownAccountAlreadyRegistered: true };
    }
    if (this.others().some(b => String(b.accountNumber) === number)) {
      return { beneficiaryAccountAlreadyRegistered: true };
    }
    return kind === 'other' && !this.banks ? { otherBanksUnavailable: true } : null;
  }

  private validateName(control: AbstractControl): ValidationErrors | null {
    const name = String(control.value || '').trim().toLowerCase();
    if (!name) {
      return { required: true };
    }
    return this.others().some(b => (b.name || '').trim().toLowerCase() === name) ? { beneficiaryAlreadyRegistered: true } : null;
  }

  /** Los demás beneficiarios guardados: sin las cuentas propias ni el que se está editando. */
  private others() {
    return (this.userService.beneficiaries || []).filter(b => !b.isOwnAccount && !(this.editing && b.id === this.id));
  }

  public dismissModal(result?: { returnToTransfer: boolean; beneficiary: CreatedBeneficiary }) {
    this.modalController.dismiss(result);
  }

  async submit(): Promise<void> {
    if (!this.canSave) { return; }

    this.saving = true;
    try {
      const created = this.kind === 'other' ? await this.saveOtherBank() : await this.saveOwnBank();
      if (created !== 'stopped') {
        this.dismissModal(created && this.returnToTransfer ? { returnToTransfer: true, beneficiary: created } : undefined);
      }
    } catch (err) {
      this.showSaveError(err);
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }

  /** Cuenta de la institución: /self/beneficiaries/tpt, con el NIP cuando el tenant lo protege. */
  private async saveOwnBank(): Promise<CreatedBeneficiary | 'stopped' | null> {
    const { accountNumber: digits, accountType } = this.form.getRawValue();
    const accountNumber = ownAccountNumber(digits);
    const { name, transferLimit } = this.nameAndLimit();

    // La oficina la toma el servidor de la cuenta. La autorización queda ligada al cuerpo exacto que se envía.
    const payload = { paymentType: 'SAME_BANK', currency: 'MXN', name, accountNumber, accountType, transferLimit };
    const summary = `${name} · •••• ${accountNumber.slice(-4)}`;
    const outcome = this.editing
      ? await this.authorizationFlow.authorizeIfRequired('UPDATE_BENEFICIARY', { beneficiaryId: Number(this.id), name, transferLimit }, summary)
      : await this.authorizationFlow.authorizeIfRequired('ADD_BENEFICIARY', payload, summary);
    if (outcome.kind === 'stopped') {
      if (outcome.leaving) {
        this.dismissModal();
      }
      return 'stopped';
    }
    const token = outcome.kind === 'authorized' ? outcome.token : undefined;

    if (this.editing) {
      await firstValueFrom(this.clientsService.putBeneficiariesTPT({ name, transferLimit }, String(this.id), token));
      return null;
    }
    const res = await firstValueFrom(this.clientsService.postBeneficiariesTPT({ locale: 'es', ...payload }, token));
    return { id: res?.resourceId, accountNumber, source: 'tpt' };
  }

  /** Cuenta de otro banco: /beneficiaries/ext, que solo ofrece el gateway de la institución. */
  private async saveOtherBank(): Promise<CreatedBeneficiary | null> {
    const { accountNumber, bankId } = this.form.getRawValue();
    const { name, transferLimit } = this.nameAndLimit();
    if (this.editing) {
      await firstValueFrom(this.clientsService.putBeneficiariesEXT({ name, transferLimit }, String(this.id)));
      return null;
    }
    const res = await firstValueFrom(this.clientsService.postBeneficiariesEXT({
      locale: 'es', name, alias: '', accountNumber, bankEntity: bankId, accountType: SAVINGS_ACCOUNT, transferLimit
    }));
    return { id: res?.resourceId, accountNumber, source: 'ext' };
  }

  private nameAndLimit(): { name: string; transferLimit: number } {
    const { name, transferLimit } = this.form.getRawValue();
    return { name: name.trim(), transferLimit: Number(transferLimit) };
  }

  /** Lo que se puede corregir sale en su campo. Un corte de red ya lo explica el interceptor, y nunca se reintenta solo. */
  private showSaveError(err: any): void {
    if (err?.status === 504 || err?.status === 0) {
      return;
    }
    const info = apiErrorInfo(err);
    // Fineract pone un código genérico arriba (validation.msg.domain.rule.violation) y el concreto en errors[0].
    const code = String(err?.error?.errors?.[0]?.userMessageGlobalisationCode || info.code);
    if (isPinError(info)) {
      this.helpersService.showErrorMessage('Transaction PIN', pinErrorMessage(info));
    } else if (code === 'error.msg.beneficiary.duplicate.name') {
      this.fail(this.form.controls.name, 'beneficiaryAlreadyRegistered');
    } else if (code.startsWith('error.msg.beneficiary.invalid.account.details.')) {
      this.fail(this.form.controls.accountNumber, 'accountNotFound');
    } else {
      this.helpersService.showErrorMessage();
    }
  }

  /** El error del servidor desaparece en cuanto la persona cambia el campo. */
  private fail(control: AbstractControl, error: string): void {
    control.setErrors({ [error]: true });
    control.markAsDirty();
    control.markAsTouched();
  }
}
