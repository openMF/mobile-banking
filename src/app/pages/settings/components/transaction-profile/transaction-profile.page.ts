/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, NavController, Platform } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { Subscription, firstValueFrom } from 'rxjs';
import { TransactionAuthorizationFlowService } from '@components/transaction-pin-authorize/transaction-authorization-flow.service';
import { BRAND } from '@core/brand/brand';
import { newSessionId } from '@services/kyc/media-utils';
import { apiErrorInfo, errorIs, isPinError, pinErrorMessage } from '@services/transaction-pin/transaction-pin-helpers';
import {
  EconomicActivity, PROFILE_FIELDS, PROFILE_GROUPS, ProfileChange, ProfileFieldChange, ProfileFieldInfo, ProfileFieldKey, ProfileGroup,
  ProfileValue, ProfileValues, TransactionProfileState, UPDATE_TRANSACTION_PROFILE, changedFields, emptyProfile, formatNumber, isAsked,
  parseAmount, profileFieldError, toDraft, toggleOption
} from '@services/transaction-profile/transaction-profile';
import { ProfileAuthorization, TransactionProfileService } from '@services/transaction-profile/transaction-profile.service';

type Step = 'loading' | 'error' | 'unavailable' | 'view' | 'edit' | 'activity' | 'confirm' | 'done' | 'history';

/** Before the Ionic router (0) and the session service (1); menus and modals (99, 100) go first. */
const BACK_PRIORITY = 10;

/** Pause while typing before searching. */
const SEARCH_DELAY_MS = 300;

/**
 * Ajustes › Actualizar perfil transaccional: shows the operations the person declared, lets them change the answers,
 * shows before and after, asks for the declaration and authorizes the update with the PIN or a code.
 * Nothing is kept on the phone.
 */
@Component({
  selector: 'app-transaction-profile',
  templateUrl: './transaction-profile.page.html',
  styleUrls: ['../transaction-pin/transaction-pin.page.scss', './transaction-profile.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class TransactionProfilePage {

  @ViewChild(IonContent) content?: IonContent;

  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  /** The questions of this institution. */
  public groups: ProfileGroup[] = [];

  public step: Step = 'loading';

  public state: TransactionProfileState | null = null;

  public draft: ProfileValues = emptyProfile();

  /** What is written in the number fields. */
  public typed: Partial<Record<ProfileFieldKey, string>> = {};

  /** Errors are shown after the first «Continuar», and then follow what is written. */
  public checked = false;

  public changes: ProfileFieldChange[] = [];

  public accepted = false;

  public sending = false;

  /** i18n key. */
  public error: string | null = null;

  public result: ProfileChange | null = null;

  public history: ProfileChange[] = [];

  public historyStatus: 'loading' | 'error' | 'ready' = 'loading';

  public hasMore = false;

  public query = '';

  public activities: EconomicActivity[] = [];

  public searchStatus: 'loading' | 'error' | 'ready' = 'loading';

  /** The activity chosen in this visit, to show its name. */
  private picked: EconomicActivity | null = null;

  private searchTimer?: ReturnType<typeof setTimeout>;

  /** Only the answer to the latest search is used. */
  private search = 0;

  private historyOffset = 0;

  /** What the current `requestId` stands for: changing anything makes it a new request. */
  private attempt = { content: '', requestId: '' };

  /** Only the answers of the current visit are used. */
  private visit = 0;

  private backButton?: Subscription;

  private readonly service = inject(TransactionProfileService);

  private readonly authorizationFlow = inject(TransactionAuthorizationFlowService);

  private readonly translate = inject(TranslateService);

  private readonly router = inject(Router);

  private readonly navController = inject(NavController);

  private readonly platform = inject(Platform);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  ionViewWillEnter() {
    this.backButton?.unsubscribe();
    this.backButton = this.platform.backButton.subscribeWithPriority(BACK_PRIORITY, () => this.back());
    this.reset();
    this.load();
  }

  ionViewWillLeave() {
    this.backButton?.unsubscribe();
  }

  ionViewDidLeave() {
    this.reset();
  }

  /** Inside the flow, back returns to the previous step; while sending it does nothing. */
  public back() {
    if (this.sending) {
      return;
    }
    if (this.step === 'confirm') {
      this.error = null;
      this.show('edit');
    } else if (this.step === 'activity') {
      this.closeActivities();
    } else if (this.step === 'edit' || this.step === 'history') {
      this.error = null;
      this.show('view');
    } else {
      this.navController.navigateBack('/settings');
    }
  }

  public async load() {
    const visit = this.visit;
    this.show('loading');
    try {
      const state = await firstValueFrom(this.service.get());
      if (visit === this.visit) {
        this.state = state;
        this.groups = PROFILE_GROUPS
          .map(group => ({ ...group, fields: group.fields.filter(field => isAsked(field, state)) }))
          .filter(group => group.fields.length);
        this.show(state.enabled ? 'view' : 'unavailable');
      }
    } catch (err) {
      if (visit === this.visit) {
        // An older server does not have it.
        this.show((err as { status?: number })?.status === 404 ? 'unavailable' : 'error');
      }
    }
  }

  public get canEdit(): boolean {
    return !!this.state?.authentication && !this.state.pending;
  }

  /** There is a profile, but it was declared before some of the questions existed. */
  public get incomplete(): boolean {
    const { state } = this;
    return !!state?.profile && PROFILE_FIELDS.some(field => isAsked(field, state) && state.profile![field.key] === null);
  }

  public edit() {
    if (!this.state) {
      return;
    }
    this.draft = toDraft(this.state);
    this.typed = {};
    this.picked = null;
    for (const field of PROFILE_FIELDS) {
      const value = this.draft[field.key];
      if (typeof value === 'number') {
        this.typed[field.key] = formatNumber(value);
      }
    }
    this.checked = false;
    this.error = null;
    this.show('edit');
  }

  public options(field: ProfileFieldInfo) {
    return this.state?.catalogs[field.key] ?? [];
  }

  public choose(field: ProfileFieldInfo, value: ProfileValue) {
    this.draft[field.key] = value;
    this.error = null;
  }

  public isChosen(field: ProfileFieldInfo, key: string): boolean {
    const value = this.draft[field.key];
    return Array.isArray(value) && value.includes(key);
  }

  public toggle(field: ProfileFieldInfo, key: string) {
    this.choose(field, toggleOption(this.draft[field.key], key));
  }

  public openActivities() {
    this.query = '';
    this.activities = [];
    this.error = null;
    this.show('activity');
    this.loadActivities();
  }

  public searchActivities(query: string | null | undefined) {
    this.query = query ?? '';
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.loadActivities(), SEARCH_DELAY_MS);
  }

  public async loadActivities() {
    const search = ++this.search;
    this.searchStatus = 'loading';
    this.cdr.markForCheck();
    try {
      const found = await firstValueFrom(this.service.activities(this.query.trim()));
      if (search !== this.search) {
        return;
      }
      this.activities = found;
      this.searchStatus = 'ready';
    } catch {
      if (search !== this.search) {
        return;
      }
      this.searchStatus = 'error';
    }
    this.cdr.markForCheck();
  }

  public pickActivity(activity: EconomicActivity) {
    this.picked = activity;
    this.draft.activitySector = activity.sectorKey;
    this.draft.economicActivity = activity.key;
    this.closeActivities();
  }

  public type(field: ProfileFieldInfo, raw: string | number | null | undefined) {
    const value = String(raw ?? '');
    this.typed[field.key] = value;
    this.choose(field, parseAmount(value));
  }

  /** On leaving the field: «15000» → «15,000». */
  public tidy(field: ProfileFieldInfo) {
    const value = this.draft[field.key];
    if (typeof value === 'number') {
      this.typed[field.key] = formatNumber(value);
    }
  }

  public errorOf(field: ProfileFieldInfo): string | null {
    return this.checked && this.state ? profileFieldError(field, this.draft, this.state) : null;
  }

  public review() {
    this.checked = true;
    if (PROFILE_FIELDS.some(field => this.errorOf(field))) {
      this.error = 'Check the fields marked in red.';
      this.showFirstError();
      return;
    }
    const profile = this.state?.profile ?? null;
    this.changes = changedFields(profile, this.draft).map(field => ({
      field,
      previous: profile ? profile[field.key] : null,
      current: this.draft[field.key],
      previousNames: this.state?.names[field.key] ?? [],
      currentNames: this.namesOf(field)
    }));
    if (!this.changes.length) {
      this.error = 'You have not changed anything.';
      return;
    }
    this.error = null;
    this.accepted = false;
    this.show('confirm');
  }

  public async confirm() {
    if (!this.accepted || this.sending || !this.state) {
      return;
    }
    const visit = this.visit;
    const values = { ...this.draft };
    const content = JSON.stringify(values);
    if (content !== this.attempt.content) {
      this.attempt = { content, requestId: newSessionId() };
    }
    this.sending = true;
    this.error = null;
    try {
      const authorization = await this.authorize(values, this.state);
      if (authorization && visit === this.visit) {
        const { requestId } = this.attempt;
        const declarationVersion = this.state.declaration.version;
        const result = await firstValueFrom(this.service.update({ requestId, values, declarationVersion }, authorization));
        if (visit === this.visit) {
          this.result = result;
          this.show('done');
        }
      }
    } catch (err) {
      if (visit === this.visit) {
        this.error = this.reason(err);
      }
    } finally {
      if (visit === this.visit) {
        this.sending = false;
        this.cdr.markForCheck();
      }
    }
  }

  public finish() {
    this.navController.navigateBack('/settings');
  }

  public openActivity() {
    this.router.navigate(['/notifications']);
  }

  /** After an update, the profile in force is asked for again. */
  public seeProfile() {
    this.reset();
    this.load();
  }

  public openHistory() {
    this.history = [];
    this.historyOffset = 0;
    this.show('history');
    this.loadHistory();
  }

  public async loadHistory() {
    const visit = this.visit;
    this.historyStatus = 'loading';
    this.cdr.markForCheck();
    try {
      const page = await firstValueFrom(this.service.history(this.historyOffset));
      if (visit !== this.visit) {
        return;
      }
      const known = new Set(this.history.map(change => change.folio));
      this.history = this.history.concat(page.items.filter(change => !known.has(change.folio)));
      this.historyOffset += page.received;
      this.hasMore = page.hasMore;
      this.historyStatus = 'ready';
    } catch {
      if (visit !== this.visit) {
        return;
      }
      this.historyStatus = 'error';
    }
    this.cdr.markForCheck();
  }

  /** The value as the person reads it. `names`: how the server calls what was chosen. */
  public display(field: ProfileFieldInfo, value: ProfileValue, names: string[] = []): string {
    if (value === null) {
      return '—';
    }
    switch (field.kind) {
      case 'flag':
        return this.translate.instant(value ? 'Yes' : 'No');
      case 'amount':
        return `$${formatNumber(Number(value))} ${this.state?.currency ?? ''}`.trim();
      default:
        return names.join(', ') || String(value);
    }
  }

  public get sectorName(): string {
    const sector = PROFILE_FIELDS.find(field => field.kind === 'sector')!;
    return this.display(sector, this.draft.activitySector, this.namesOf(sector));
  }

  /** Names of what the form has now. */
  public namesOf(field: ProfileFieldInfo): string[] {
    const value = this.draft[field.key];
    if (value === null) {
      return [];
    }
    if (field.kind === 'activity' || field.kind === 'sector') {
      const name = field.kind === 'activity' ? this.picked?.name : this.picked?.sectorName;
      return name ? [name] : this.state?.names[field.key] ?? [];
    }
    return this.options(field).filter(option => ([] as ProfileValue[]).concat(value).includes(option.key)).map(option => option.name);
  }

  public statusLabel(change: ProfileChange): string {
    switch (change.status) {
      case 'PENDING_REVIEW':
        return 'In review';
      case 'REJECTED':
        return 'Not approved';
      default:
        return 'Applied';
    }
  }

  public trackByKey(_index: number, item: { key: string }) {
    return item.key;
  }

  public trackByFolio(_index: number, change: ProfileChange) {
    return change.folio;
  }

  /** null: the person cancelled, or was already told why they cannot go on. */
  private async authorize(values: ProfileValues, state: TransactionProfileState): Promise<ProfileAuthorization | null> {
    if (state.authentication === 'PIN') {
      const summary = this.translate.instant('Update your transaction profile');
      const outcome = await this.authorizationFlow.authorizeIfRequired(UPDATE_TRANSACTION_PROFILE, { ...values }, summary);
      if (outcome.kind === 'authorized') {
        return { kind: 'PIN', token: outcome.token };
      }
      if (outcome.kind === 'stopped') {
        return null;
      }
      throw new Error('the status of the PIN is not available');
    }
    const token = await this.authorizationFlow.requestOtpToken(UPDATE_TRANSACTION_PROFILE, { ...values });
    return token ? { kind: 'CODE', token } : null;
  }

  private reason(err: unknown): string {
    const info = apiErrorInfo(err);
    if (isPinError(info)) {
      return pinErrorMessage(info);
    }
    if (errorIs(info, 'transactionprofile.pending')) {
      return 'You already have an update in review. When we finish, you can send another one.';
    }
    if (errorIs(info, 'transactionprofile.rate.limited')) {
      return 'You have updated your profile several times today. Try again tomorrow.';
    }
    if (errorIs(info, 'transactionprofile.unchanged')) {
      return 'You have not changed anything.';
    }
    if (errorIs(info, 'stepup.invalid')) {
      return 'Your verification expired. Try again.';
    }
    return 'We could not confirm the update. Try again: it will not be applied twice.';
  }

  /** Back to the form, where the person left it. */
  private closeActivities() {
    clearTimeout(this.searchTimer);
    this.search++;
    this.step = 'edit';
    this.cdr.markForCheck();
    setTimeout(() => this.host.nativeElement.querySelector('.field--activity')?.scrollIntoView({ block: 'center' }), 50);
  }

  /** The form is longer than the screen. Waits until the errors are painted. */
  private showFirstError() {
    setTimeout(() => this.host.nativeElement.querySelector('.field--error')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  }

  private show(step: Step) {
    this.step = step;
    this.content?.scrollToTop(0);
    this.cdr.markForCheck();
  }

  private reset() {
    this.visit++;
    this.search++;
    clearTimeout(this.searchTimer);
    this.picked = null;
    this.query = '';
    this.activities = [];
    this.groups = [];
    this.step = 'loading';
    this.state = null;
    this.draft = emptyProfile();
    this.typed = {};
    this.checked = false;
    this.changes = [];
    this.accepted = false;
    this.sending = false;
    this.error = null;
    this.result = null;
    this.history = [];
    this.attempt = { content: '', requestId: '' };
  }
}
