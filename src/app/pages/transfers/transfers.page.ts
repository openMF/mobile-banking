/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Subscription, firstValueFrom } from 'rxjs';
import { TransferReviewComponent, TransferReview } from './components/transfer-review/transfer-review.component';
import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy, ElementRef, ViewChild } from '@angular/core';
import { ISettings } from '@components/card-account/card-account.component';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { ModalController } from '@ionic/angular/lazy';
import { Bank, CreatedBeneficiary, ManageAccountPage } from './components/manage-account/manage-account.page';
import { HelpersService } from '@services/helpers/helpers.service';
import { TranslateService } from '@ngx-translate/core';
import { Router } from '@angular/router';
import { ClientsService } from '@services/clients/clients.service';
import { Storage } from '@ionic/storage-angular';
import { Beneficiarie } from '@globals/interfaces/beneficiarie';
import { PersonalInfo } from '@globals/interfaces/personal-info';
import { CardAccount } from '@globals/classes/card-account';
import { UserService } from '@services/user/user.service';
import { LoginInfo } from '@globals/interfaces/login-info';
import * as CustomValidators from '@globals/custom.validator';
import { TransferSuccessPage } from './components/transfer-success/transfer-success.page';
import { CodesService } from '@services/catalogs/codes.service';
import { StepUpService } from '@services/stepup/step-up.service';
import {
  apiErrorInfo,
  isPinError,
  pinErrorMessage,
  transferAuthorizationPlan
} from '@services/transaction-pin/transaction-pin-helpers';
import { TransactionAuthorizationFlowService } from '@components/transaction-pin-authorize/transaction-authorization-flow.service';
import { toProductTitle } from '@globals/utils/loan';
import {
  buildTransferRequest,
  fineractTransferDate,
  stepUpPayload,
  transferRejectionCause,
  validateConcept,
  validateReference
} from './transfer-helpers';
import { BRAND, isOwnInstitutionAccountNumber } from '@core/brand/brand';

@Component({
    selector: 'app-tranfers',
    templateUrl: './transfers.page.html',
    styleUrls: ['./transfers.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TransfersPage implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  /** Same card as the Dashboard (account number and balance printed on the card). */
  public settings: ISettings = {
    accountSize: 'small',
    balanceSize: 'large',
    cardWidth: '78%',
    spaceBetween: 0,
    orientation: 'vertical'
  };

  private accountSelected: CardAccount;
  public accounts: CardAccount[] = [];

  /** Opciones de cuenta de origen del template (para armar el origen sin usar loginInfo). */
  public fromAccountOptions: any[] = [];

  /** Todas las cuentas/beneficiarios disponibles (propias + TPT + EXT). */
  public savedAccounts: Beneficiarie[] = [];
  public savedAccountsFiltered: Beneficiarie[] = [];
  public myAccounts: Beneficiarie[] = [];

  public transferForm: UntypedFormGroup;
  public isBeneficiarieSelected = false;

  private personalInfo: PersonalInfo;
  private loginInfo: LoginInfo;
  private beneficiarieSelected: Beneficiarie;

  public banks = {};
  public flag = false;

  /** No cargó lo indispensable (templates/datos del usuario): la pantalla muestra un estado de error con «Reintentar». */
  public loadError = false;

  /** No cargaron las cuentas de otros bancos o el catálogo de bancos (APIs de staff): aviso dentro del paso 2. */
  public extUnavailable = false;

  public retrying = false;

  public showRFC = false;
  public beneficiarieSearch = '';

  /** True from "Continuar" until the flow ends (blocks double taps). */
  public isSubmitting = false;
  private formSubs: Subscription[] = [];

  private globalConfig: any;

  /** «Para» carousel: one destination card per screen, like the «Desde» card. */
  @ViewChild('toTrack') private toTrack?: ElementRef<HTMLElement>;

  /** The page is scrolling: the bottom bar turns translucent (frosted glass). */
  public barScrolling = false;

  public toIndex = 0;

  /** Above this many destinations the dots become a «3 / 12» counter. */
  public readonly maxDots = 8;

  constructor(
    public formBuilder: UntypedFormBuilder,
    public modalController: ModalController,
    public helpersService: HelpersService,
    public translate: TranslateService,
    public router: Router,
    private clientsService: ClientsService,
    private userService: UserService,
    private codesService: CodesService,
    private storage: Storage,
    private cdr: ChangeDetectorRef,
    private stepUpService: StepUpService,
    private authorizationFlow: TransactionAuthorizationFlowService
  ) {
    this.transferForm = formBuilder.group({
      transferAmount: ['', Validators.required],
      transferDescription: [''], // referencia: opcional, 1-7 dígitos
      concept: [''] // concepto: opcional, máx. 40 chars, Apéndice B
    });
    // Clean inputs as the user types: one subscription per field (not one per keystroke).
    // Concepto: sin mayúsculas, validador del Apéndice B, contador n/40.
    this.formSubs.push(
      this.toOnlyRegex('transferDescription', '[^0-9]', false, 7)
    );
  }

  ngOnDestroy() {
    this.formSubs.forEach(sub => sub.unsubscribe());
  }

  /** Amount typed by the user as a number ("1,500.00" -> 1500). */
  get amountValue(): number {
    return parseFloat(String(this.transferForm.get('transferAmount')?.value || '').replace(/,/g, '')) || 0;
  }

  get availableBalance(): number {
    return Number(this.accountSelected?.accountBalance) || 0;
  }

  get selectedBeneficiary(): Beneficiarie | null {
    return this.beneficiarieSelected || null;
  }

  /** Display helpers for the beneficiary cards. */
  displayName(item: Beneficiarie): string {
    // El alias de un beneficiario de la institución es siempre «Beneficiario»: su nombre está en `name`.
    return ((item?.source !== 'tpt' && item?.alias) || item?.name || '').trim();
  }

  initials(item: Beneficiarie): string {
    const words = this.displayName(item).split(/\s+/).filter(Boolean);
    return ((words[0] || '').charAt(0) + (words[1] || '').charAt(0)).toUpperCase() || '·';
  }

  bankName(item: Beneficiarie): string {
    return item?.bankEntity ? (this.banks[item.bankEntity]?.description || '') : this.brand.name;
  }

  /** Segunda línea de la tarjeta: el nombre que le puso la persona, si es distinto del titular, y el banco. */
  cardSubtitle(item: Beneficiarie): string {
    const bank = this.bankName(item) || this.translate.instant('Other bank');
    const nickname = item?.source === 'tpt' ? (item.name || '').trim() : '';
    return nickname && nickname.toLowerCase() !== this.cardTitle(item).toLowerCase() ? `${nickname} · ${bank}` : bank;
  }

  mask(account: string): string {
    const digits = String(account || '');
    return digits.length > 4 ? `•••• ${digits.slice(-4)}` : digits;
  }

  /** Card style and badge: own account, beneficiary at this institution (TPT) or another bank (SPEI). Display only. */
  destinationKind(item: Beneficiarie): 'own' | 'tpt' | 'spei' {
    if (item?.source === 'ext' || this.isSpei(item)) {
      return 'spei';
    }
    return item?.source === 'tpt' ? 'tpt' : 'own';
  }

  /** Big line on the card: the product for own accounts, the holder for everyone else. */
  cardTitle(item: Beneficiarie): string {
    if (this.destinationKind(item) === 'own') {
      const product = toProductTitle(item?.productName || '');
      return product || this.translate.instant(item?.accountType?.id === 1 ? 'Loan' : 'Saving');
    }
    const generic = ['beneficiario', 'cuenta propia'];
    const alias = (item?.alias || '').trim();
    const holder = (item?.clientName || item?.name || '').trim();
    return (item?.source === 'ext' && alias && !generic.includes(alias.toLowerCase()) ? alias : holder) || alias;
  }

  /** Account kind under the masked number: Ahorro / Préstamo / CLABE / Tarjeta. */
  accountKindLabel(item: Beneficiarie): string {
    const { length } = String(item?.accountNumber || '');
    if (this.destinationKind(item) === 'spei') {
      return length === 18 ? 'CLABE' : this.translate.instant(length === 16 ? 'Card' : 'Account');
    }
    return this.translate.instant(item?.accountType?.id === 1 ? 'Loan' : 'Saving');
  }

  /** Card initials for third parties (own accounts show an icon). */
  cardInitials(item: Beneficiarie): string {
    const words = this.cardTitle(item).split(/\s+/).filter(Boolean);
    return ((words[0] || '').charAt(0) + (words[1] || '').charAt(0)).toUpperCase() || '·';
  }

  get activeDestination(): Beneficiarie | null {
    return this.savedAccountsFiltered[this.toIndex] || null;
  }

  /** Swipe on the «Para» track: moves the visible card (choosing it still needs a tap). */
  onToScroll() {
    const el = this.toTrack?.nativeElement;
    if (!el || !el.clientWidth || !this.savedAccountsFiltered.length) {
      return;
    }
    const index = Math.min(this.savedAccountsFiltered.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)));
    if (index !== this.toIndex) {
      this.toIndex = index;
      this.cdr.markForCheck();
    }
  }

  /** Dots, arrows and selection after creating a beneficiary. */
  goToDestination(index: number, smooth = true) {
    if (index < 0 || index >= this.savedAccountsFiltered.length) {
      return;
    }
    this.toIndex = index;
    this.cdr.markForCheck();
    const el = this.toTrack?.nativeElement;
    el?.scrollTo({ left: index * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  }

  /** After the list changes (search, origin account, reload): back to the first card. */
  private resetDestinationCarousel() {
    this.toIndex = 0;
    const el = this.toTrack?.nativeElement;
    if (el) {
      el.scrollLeft = 0;
    }
  }

  /** SPEI (other bank, CLABE / card) vs. transfer between accounts of this institution (brand.institution.accountNumberLengths). */
  isSpei(item: Beneficiarie): boolean {
    return !isOwnInstitutionAccountNumber(String(item?.accountNumber || ''));
  }

  /** Concepto válido contra el Apéndice B (para mostrar errores en tiempo real). */
  get conceptValid(): boolean {
    return validateConcept(this.transferForm.get('concept').value || '').ok;
  }

  /** Referencia válida: 1-7 dígitos u opcional. */
  get referenceValid(): boolean {
    return validateReference(this.transferForm.get('transferDescription').value || '').ok;
  }

  ngOnInit() {
    this.transferForm.get('transferAmount').valueChanges.subscribe((data: string) => {
      const stringText = (data || '').replace(/[^0-9]/g, '');
      let text: string;
      const len = stringText.length;
      if (len === 0 || parseInt(stringText) === 0) {
        text = '';
      } else if (len >= 3) {
        const pos = len - 2;
        text = `${stringText.slice(stringText.slice(0, 1) === '0' && len > 3 ? 1 : 0, pos)}.${stringText.slice(pos)}`;
      } else {
        text = `0.${stringText}`;
      }
      this.transferForm.get('transferAmount').setValue(text.replace(/\B(?=(\d{3})+(?!\d))/g, ','), { emitEvent: false });
    });
  }

  ionViewDidEnter() {
    this.initialize();
  }

  private initialize(): Promise<any> {
    this.flag = false;
    this.isBeneficiarieSelected = false;
    // Zoneless app: initialize() also runs from async callbacks (e.g. after the receipt closes).
    this.cdr.markForCheck();

    this.loadError = false;
    this.extUnavailable = false;

    // Opcionales: cuentas de otros bancos y catálogo de bancos. Hoy son APIs de staff y pueden
    // responder 401/403; si fallan, la pantalla sigue con cuentas propias y beneficiarios de la institución.
    const optional = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => {
      this.extUnavailable = true;
      return null;
    });

    return Promise.all([
      firstValueFrom(this.clientsService.accountTransfersTemplate(false)),   // cuentas propias (origen y destino)
      firstValueFrom(this.clientsService.accountTransfersTemplate(true)),    // beneficiarios TPT
      optional(firstValueFrom(this.clientsService.getBeneficiariesEXT())),  // beneficiarios EXT (SPEI-EXT)
      this.clientsService.getPersonalInfo() as Promise<PersonalInfo>,
      this.clientsService.getLoginInfo() as Promise<LoginInfo>,
      this.storage.get('globals'),
      optional(firstValueFrom(this.clientsService.getBanks())),
      // Id, nombre y límite de cada beneficiario TPT (el template no los trae). Sin ellos no se ofrece editar ni eliminar.
      firstValueFrom(this.clientsService.getBeneficiariesTPT()).catch((): unknown[] => [])
    ])
      .then(async res => {
        const ownTemplate = res[0] as any;
        const tptTemplate = res[1] as any;
        const extBeneficiaries = (Array.isArray(res[2]) ? res[2] : []).map((b: Record<string, unknown>) => ({ ...b, source: 'ext' }));
        this.personalInfo = res[3];
        this.loginInfo = res[4];
        this.globalConfig = res[5];
        this.banks = {};
        (Array.isArray(res[6]) ? res[6] : []).forEach((bank: Bank) => this.banks[bank.id] = bank);

        // Las cuentas propias de origen y destino vienen del template sin type.
        const fromOptions = ownTemplate?.fromAccountOptions || [];
        const toOptions = ownTemplate?.toAccountOptions || [];

        this.fromAccountOptions = fromOptions;

        // Cuentas propias de destino: del template, excluyendo la cuenta origen (se filtra al seleccionar origen).
        const ownDestinations = toOptions.map((o: any) => this.toBeneficiarie(o, true)).filter((b: any) => b !== null);

        // Beneficiarios TPT: del template ?type=tpt (solo cuentas de beneficiarios registrados).
        const tptDestinations = (tptTemplate?.toAccountOptions || []).map((o: any) => this.toBeneficiarie(o, false, Array.isArray(res[7]) ? res[7] : [])).filter((b: any) => b !== null);

        this.savedAccounts = [...ownDestinations, ...tptDestinations, ...extBeneficiaries];
        this.userService.beneficiaries = this.savedAccounts;
        this.savedAccountsFiltered = this.savedAccounts;

        await this.getAccounts(fromOptions);

        this.userService.myAccounts = this.myAccounts;
        return res;
      })
      .catch(() => {
        // Sin alerta modal y sin cerrar sesión: estado de error dentro de la pantalla con «Reintentar».
        // (Un 401 de /self/ ya lo resolvió el interceptor con refresh o logout.)
        this.loadError = true;
      })
      .finally(() => {
        this.flag = true;
        this.retrying = false;
        // Zoneless app: announce the async result.
        this.cdr.markForCheck();
      });
  }

  /** «Reintentar» del estado de error o del aviso de cuentas de otros bancos. */
  public retryLoad(): Promise<unknown> {
    this.retrying = true;
    this.cdr.markForCheck();
    return this.initialize();
  }

  public goHome(): void {
    this.router.navigate(['/dashboard']);
  }

  /** Convierte una opción de template en un Beneficiarie. */
  private toBeneficiarie(o: any, isOwnAccount: boolean, registered: any[] = []): Beneficiarie | null {
    if (!o.accountType?.id) {
      // Template inválido: no tiene tipo de cuenta. Se descarta y se registra sin console.*.
      return null;
    }
    const accountTypeObj = o.accountType;
    const source = isOwnAccount ? 'own' : (this.fromAccountOptions.some((f: any) => f.accountId === o.accountId) ? 'own' : 'tpt');
    const b = new Beneficiarie(
      o.clientName || o.name || '',
      isOwnAccount ? 'Cuenta propia' : 'Beneficiario',
      o.accountId,
      o.accountNo,
      accountTypeObj,
      o.clientId,
      o.clientName || '',
      o.officeId,
      o.officeName,
      source
    );
    // Product shown on the destination card («Ahorro Monedero», «Crédito …»); display only.
    b.productName = o.productName || '';
    // El constructor marca todo como cuenta propia; un beneficiario se transfiere como TPT_TRANSFER y se puede editar.
    b.isOwnAccount = source === 'own';
    const saved = b.isOwnAccount ? null : registered.find(r => r?.accountNumber === o.accountNo);
    if (saved) {
      b.id = saved.id;
      b.name = saved.name || b.name;
      b.transferLimit = saved.transferLimit ?? b.transferLimit;
    }
    return b;
  }


  /** Bottom bar › Transferir while already here: back to the top of the flow («Desde»). */
  public scrollToTop() {
    this.content?.scrollToTop(400);
  }

  get content(): any {
    return document.querySelector('#transfers-content') as any;
  }

  identify(index: number, item: Beneficiarie) {
    return item.accountNumber;
  }

  toOnlyRegex(key: string, regex: string, uppercase = true, maxLength?: number): Subscription {
    const inputName = this.transferForm.get(key);
    const pattern = new RegExp(regex, 'g');
    return inputName.valueChanges.subscribe(value => {
      let clean = (uppercase ? String(value || '').toUpperCase() : String(value || '')).replace(pattern, '');
      if (maxLength) {
        clean = clean.slice(0, maxLength);
      }
      if (clean !== (value || '')) {
        inputName.setValue(clean, { emitEvent: false });
      }
    });
  }

  async onManageAccount(index?: number) {
    if (index === undefined) {
      const modal = await this.modalController.create({
        component: ManageAccountPage,
        componentProps: {
          'type': 'Create',
          'returnToTransfer': true
        }
      });
      modal.onDidDismiss().then(async (data: any) => {
        await this.initialize();
        const created: CreatedBeneficiary | undefined = data?.data?.returnToTransfer ? data.data.beneficiary : undefined;
        if (created) {
          // La tarjeta nueva tiene que estar pintada para poder deslizar hasta ella.
          await new Promise(resolve => setTimeout(resolve, 50));
          this.selectCreated(created);
        }
      });
      return await modal.present();
    } else {
      this.translate.get(['Update', 'Do you want to update the bank account?']).subscribe(async translate => {
        this.helpersService
          .showAlert(translate.Update, translate['Do you want to update the bank account?'])
          .then(async () => {
            const modal = await this.modalController.create({
              component: ManageAccountPage,
              componentProps: {
                'type': 'Update',
                ...this.savedAccountsFiltered[index]
              }
            });
            modal.onDidDismiss().then(() => {
              this.initialize();
            });
            return await modal.present();
          });
      });
    }
  }

  /** Elige al beneficiario recién dado de alta. Si la lista aún no lo trae, se queda como está. */
  private selectCreated(created: CreatedBeneficiary): void {
    const index = this.savedAccountsFiltered.findIndex(b => b.source === created.source
      && ((!!created.id && String(b.id) === String(created.id)) || b.accountNumber === created.accountNumber));
    if (index >= 0) {
      this.selectAccount(index, this.savedAccountsFiltered[index]);
    }
  }

  async onDelete(id, accountNumber, index) {
    const t = await firstValueFrom(this.translate.get(['Delete', 'Do you want to delete the beneficiary?']));
    this.helpersService
      .showAlert(t.Delete, t['Do you want to delete the beneficiary?'], { accept: 'Yes, delete', danger: true })
      .then(() => this.deleteBeneficiarie(id, accountNumber, this.cardTitle(this.savedAccountsFiltered[index])))
      .catch(() => undefined);
  }

  public selectAccount(index: number, item: Beneficiarie) {
    if (this.accountSelected.blocked) {
      this.helpersService.showErrorMessage('Origin account blocked', 'The origin account selected is blocked. Please select another to transfer to the selected beneficiary');
      return;
    }
    if (this.accountSelected.accountNo === item.accountNumber) {
      this.helpersService.showErrorMessage('Same account', 'You cannot transfer to the same account. Please select another to transfer to the selected beneficiary');
      return;
    }
    const prevSelected = this.savedAccountsFiltered.find((account: Beneficiarie) => account.selected);
    if (prevSelected) {
      prevSelected.color = '';
      prevSelected.selected = false;
    }
    item.selected = true;
    item.color = 'light';
    const cardIndex = this.savedAccountsFiltered.indexOf(item);
    if (cardIndex >= 0 && cardIndex !== this.toIndex) {
      this.goToDestination(cardIndex);
    }
    this.beneficiarieSelected = item;
    this.isBeneficiarieSelected = true;

    // borro validadores del formulario de transferencia
    this.transferForm.clearValidators();
    // seteo validador de transfer amount
    this.transferForm.setValidators([CustomValidators.ValidateTransferAmountLimit('transferAmount', this.beneficiarieSelected.transferLimit)])
    // RFC ya no se usa (solo concepto y referencia)
    this.showRFC = false;
    // reseteo valores de formulario
    this.transferForm.reset();
    this.cdr.markForCheck();
    setTimeout(() => {
      const details = document.getElementById('transfer-details');
      if (details) {
        this.content?.scrollToPoint(0, Math.max(0, details.offsetTop - 16), 600);
      }
    }, 150);
  }

  async onMakeTransfer() {
    if (this.isSubmitting || this.transferForm.invalid || !this.beneficiarieSelected) {
      return;
    }
    const form = { ...this.transferForm.value };
    // The field holds formatted text ("1,500.00"): compare numbers, not strings.
    if (this.amountValue > this.availableBalance) {
      this.transferForm.controls.transferAmount.setErrors({ transferAmountExceeded: true });
      this.cdr.markForCheck();
      return;
    }

    // Sin restricción de horario: las transferencias (propias, TPT y SPEI) operan 7x24, todos los días del año.
    // Si el servidor rechaza una operación, su error se muestra como cualquier otro.

    this.isSubmitting = true;
    this.cdr.markForCheck();
    try {
      // 1) Review everything that will happen.
      const review: TransferReview = {
        amount: this.amountValue,
        fromAccountNo: this.accountSelected?.accountNo,
        toName: this.beneficiarieSelected.clientName || this.beneficiarieSelected.name,
        toAccountNumber: this.beneficiarieSelected.accountNumber,
        toBank: this.isSpei(this.beneficiarieSelected) ? (this.banks[this.beneficiarieSelected.bankEntity]?.description || null) : null,
        isOwnAccount: !!this.beneficiarieSelected.isOwnAccount,
        isSpei: this.isSpei(this.beneficiarieSelected),
        concept: form.concept || '',
        reference: form.transferDescription || '',
        rfc: null
      };
      const sheet = await this.modalController.create({
        component: TransferReviewComponent,
        componentProps: { review },
        cssClass: 'transfer-review-modal',
        breakpoints: [0, 1],
        initialBreakpoint: 1,
        handle: true
      });
      await sheet.present();
      const reviewResult = await sheet.onDidDismiss();
      if (!reviewResult.data?.confirm) {
        return;
      }

      // 2) Authorize with step-up.
      // Construimos primero el cuerpo para derivar el payload del challenge (S5: mismos 5 valores, toBe).
      const today = fineractTransferDate();
      // Origen desde fromAccountOptions (template), no de loginInfo (B3).
      const fromOpt = this.fromAccountOptions.find((f: any) => f.accountId === this.accountSelected.id);
      if (!fromOpt) {
        this.helpersService.showErrorMessage('We could not identify your source account', 'Choose another source account and try again.');
        return;
      }
      const transfer = buildTransferRequest(
        {
          accountId: this.accountSelected.id,
          accountType: { id: this.accountSelected.accountType },
          officeId: fromOpt.officeId,
          clientId: fromOpt.clientId
        },
        {
          accountId: this.beneficiarieSelected.accountId,
          accountType: { id: this.beneficiarieSelected.accountType?.id || 2 },
          officeId: this.beneficiarieSelected.officeId,
          clientId: this.beneficiarieSelected.clientId
        },
        this.amountValue,
        form.concept || '',
        form.transferDescription || '',
        today
      );
      const stepUpPayloadValue = stepUpPayload(transfer);

      const config = await this.stepUpService.getConfig();
      const isTpt = !this.beneficiarieSelected.isOwnAccount && this.isBeneficiaryTpt(this.beneficiarieSelected);
      const action = isTpt ? 'TPT_TRANSFER' : 'OWN_TRANSFER';
      // NIP de transacciones. Sin estado (servidor sin la función, error) → step-up;
      // el servidor sigue siendo quien exige el NIP si el tenant lo activó.
      const pinStatus = await this.authorizationFlow.getStatus().catch(() => null);
      const plan = transferAuthorizationPlan(config, pinStatus, action, this.amountValue, this.stepUpService.maxAmountWithoutSecondFactor);

      switch (plan.kind) {
        case 'pin': {
          // Autorización con NIP: challenge de la operación → NIP → (código si el servidor lo pide)
          // → enviar con X-Transaction-Authorization.
          const outcome = await this.authorizationFlow.authorize(action, stepUpPayloadValue, `$${form.transferAmount} · ${review.toName}`);
          if (outcome.kind !== 'authorized') {
            return;
          }
          await this.makeTransfer(undefined, transfer, outcome.token);
          break;
        }
        case 'otp': {
          // Step-up requerido: challenge → verify (dentro del modal) → enviar con X-Step-Up-Token
          const token = await this.authorizationFlow.requestOtpToken(action, stepUpPayloadValue, config);
          if (!token) {
            return;
          }
          await this.makeTransfer(token, transfer);
          break;
        }
        case 'block':
          // Monto > umbral y sin step-up protegido → bloquear
          this.helpersService.showErrorMessage(
            this.translate.instant('Second factor required'),
            this.translate.instant('Second factor message')
          );
          return;
        case 'pin-setup':
        case 'pin-reset':
        case 'pin-locked':
        case 'pin-disabled':
          await this.authorizationFlow.explainBlocked(plan);
          return;
        default:
          // Monto ≤ umbral → enviar sin factor adicional
          await this.makeTransfer(undefined, transfer);
      }
    } catch (err) {
      const pinInfo = apiErrorInfo(err);
      if (isPinError(pinInfo)) {
        this.helpersService.showErrorMessage('Transaction PIN', pinErrorMessage(pinInfo));
        return;
      }
      const cause = transferRejectionCause(err);
      this.helpersService.showErrorMessage('Transfer error', cause);
      this.cdr.markForCheck();
    } finally {
      this.isSubmitting = false;
      this.cdr.markForCheck();
    }
  }

  private makeTransfer(stepUpToken?: string, transfer?: any, transactionAuthorization?: string): Promise<void> {
    if (!transfer) {
      this.helpersService.showErrorMessage('We could not prepare the transfer', 'Choose another source account and try again.');
      return;
    }
    const form = { ...this.transferForm.value };

    // Clasificación por origen del dato (no por longitud del número).
    const isTpt = !this.beneficiarieSelected.isOwnAccount && this.isBeneficiaryTpt(this.beneficiarieSelected);

    const _today = fineractTransferDate();

    const body = transfer;

    const transferSuccess: any = {};
    transferSuccess.accountNumber = this.beneficiarieSelected.accountNumber;
    transferSuccess.clientName = this.beneficiarieSelected.clientName ? this.beneficiarieSelected.clientName : this.beneficiarieSelected.name;
    transferSuccess.transferAmount = form.transferAmount;
    transferSuccess.reference = form.transferDescription;
    transferSuccess.concept = form.concept;
    transferSuccess.rfc = null;
    transferSuccess.accountNoSelected = this.accountSelected.accountNo;
    transferSuccess.beneficiary = this.beneficiarieSelected.isOwnAccount ? null : transferSuccess.clientName;
    transferSuccess.ownerFullName = this.personalInfo.displayName;
    transferSuccess.destinationBank = this.isSpei(this.beneficiarieSelected) && this.banks[this.beneficiarieSelected.bankEntity] && this.banks[this.beneficiarieSelected.bankEntity].description || null;
    transferSuccess.interbankNo = this.accountSelected.interbankNo;

    this.helpersService.presentLoading('Transfering...');

    return this.clientsService.accountTransfers(body, { tpt: isTpt, stepUpToken, transactionAuthorization }).toPromise()
      .then((response: any) => {
        transferSuccess.folio = response?.resourceId;
        transferSuccess.transactionId = this.isSpei(this.beneficiarieSelected) ? response?.transactionId : null;
        transferSuccess.transactionDate = body.transferDate;
        this.transferForm.reset();
        this.openSuccessModal(transferSuccess);
      })
      .catch(err => {
        const cause = transferRejectionCause(err);
        if (err?.status === 0 || err?.status === 504 || err?.name === 'TimeoutError') {
          // The request may have reached the bank: don't invite a blind retry (double transfer).
          this.helpersService.showErrorMessage('We could not confirm your transfer', 'Check your movements before trying again.');
        } else {
          this.helpersService.showErrorMessage('Transfer error', cause);
        }
        // The form keeps the user's data so they can adjust and retry.
      })
      .finally(() => this.helpersService.hideLoading());
  }

  /** Determina si un beneficiario es TPT (del template ?type=tpt) por su accountId. */
  private isBeneficiaryTpt(b: Beneficiarie): boolean {
    return b.source === 'tpt';
  }

  private async openSuccessModal(transfer: any) {
    const modal = await this.modalController.create({
      component: TransferSuccessPage,
      componentProps: {
        'type': 'Create',
        ...transfer,
      }
    });
    modal.onDidDismiss().then(() => {
      this.beneficiarieSelected = null;
      this.isBeneficiarieSelected = false;
      this.resetBeneficiariesList();
      this.cdr.markForCheck();
      this.initialize();
    });

    return await modal.present();
  }

  // traemos los accounts del cliente (origen desde el template, no de loginInfo)
  private async getAccounts(fromOptions?: any[]): Promise<any> {
    if (fromOptions) {
      this.fromAccountOptions = fromOptions;
    }
    const opts = this.fromAccountOptions;
    return this.translate.get(['Own Account', 'Own Loan']).toPromise().then(async translate => {
      return this.clientsService.getSavingsAccounts()
        .then((savings: any) => {
          this.accounts = [];
          this.myAccounts = [];

          const savingsById: any = {};
          (savings || []).forEach((s: any) => { savingsById[s.id] = s; });

          (opts || []).forEach((opt: any) => {
            const saving = savingsById[opt.accountId];
            const accountNo = saving?.accountNo || opt.accountNo;
            const availableBalance = saving?.availableBalance;
            const interbankNo = saving?.interbankNo;
            const accountTypeId = opt.accountType?.id || 2;
            const account: CardAccount = new CardAccount(
              opt.accountId,
              accountNo,
              availableBalance,
              this.personalInfo?.displayName,
              accountTypeId,
              !!saving?.subStatus?.block,
              interbankNo
            );
            this.accounts.push(account);

            const accountTypeObj = opt.accountType || { id: accountTypeId, code: '', value: '' };
            const ownBeneficiarieAccount: Beneficiarie = new Beneficiarie(
              this.personalInfo.displayName,
              translate['Own Account'],
              opt.accountId,
              accountNo,
              accountTypeObj,
              opt.clientId,
              this.personalInfo.displayName,
              opt.officeId,
              opt.officeName,
              'own'
            );
            this.myAccounts.push(ownBeneficiarieAccount);
          });

          const accountNumberDefault = this.accounts[0]?.accountNo;
          this.resetBeneficiariesList(accountNumberDefault);
          return this.accounts;
        });
    })
  }

  /** Baja de un beneficiario. Los de la institución (TPT) piden el NIP cuando el tenant los protege. */
  public async deleteBeneficiarie(id: string, accountNumber: string, name?: string): Promise<void> {
    const isTpt = accountNumber.length === 9 || accountNumber.length === 11;
    try {
      let authorization: string | undefined;
      if (isTpt) {
        const outcome = await this.authorizationFlow.authorizeIfRequired(
          'DELETE_BENEFICIARY', { beneficiaryId: Number(id) }, `${this.translate.instant('Delete')} · ${name || accountNumber}`
        );
        if (outcome.kind === 'stopped') {
          return;
        }
        authorization = outcome.kind === 'authorized' ? outcome.token : undefined;
      }
      this.helpersService.presentLoading('Deleting beneficiary...');
      await (isTpt
        ? this.clientsService.deleteBeneficiarieTPT(id, authorization)
        : this.clientsService.deleteBeneficiarieEXT(id)).toPromise();
      // The list may be filtered (search active): remove the beneficiary by identity.
      this.savedAccounts = this.savedAccounts.filter(b => !(String(b.id) === String(id) && b.accountNumber === accountNumber));
      this.userService.beneficiaries = this.savedAccounts;
      if (this.beneficiarieSelected && this.beneficiarieSelected.accountNumber === accountNumber) {
        this.beneficiarieSelected = null;
        this.isBeneficiarieSelected = false;
      }
      this.onChangeText(this.beneficiarieSearch || '');
    } catch (err) {
      const info = apiErrorInfo(err);
      if (isPinError(info)) {
        this.helpersService.showErrorMessage('Transaction PIN', pinErrorMessage(info));
      } else {
        this.helpersService.showErrorMessage();
      }
    } finally {
      this.helpersService.hideLoading();
      this.cdr.markForCheck();
    }
  }

  public onChangeText(text: string) {
    if (this.beneficiarieSelected) {
      this.beneficiarieSelected.selected = false;
      this.beneficiarieSelected.color = '';
    }
    this.isBeneficiarieSelected = false;
    this.beneficiarieSelected = null;
    // filtramos la cuenta seleccionada
    this.savedAccountsFiltered = this.savedAccounts.filter(u => (u.isOwnAccount && u.accountNumber !== this.accountSelected.accountNo) || !u.isOwnAccount);
    // filtramos por el texto introducido
    const query = String(text || '').toLowerCase();
    this.savedAccountsFiltered = this.savedAccountsFiltered.filter(b => 
      (b.name || '').toLowerCase().includes(query) || (b.alias || '').toLowerCase().includes(query)
      || String(b.accountNumber || '').includes(query));
    this.resetDestinationCarousel();
    this.cdr.markForCheck();
  }

  public onChangeAccount(param: CardAccount) {
    // seteamos nueva cuenta
    this.accountSelected = param;
    this.resetBeneficiariesList(this.accountSelected.accountNo);
  }

  public onInitCardAccount(param: CardAccount) {
    // seteamos nueva cuenta
    this.accountSelected = param;
  }

  private resetBeneficiariesList(accountNumber?: string) {
    // reseteamos el filtro
    this.savedAccountsFiltered = this.savedAccounts;
    this.savedAccountsFiltered = this.savedAccounts.filter(u => (u.isOwnAccount && u.accountNumber != accountNumber) || !u.isOwnAccount);
    this.beneficiarieSearch = '';
    this.resetDestinationCarousel();
  }
}
