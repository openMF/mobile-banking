/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular/lazy';
import { firstValueFrom } from 'rxjs';
import { BRAND } from '@core/brand/brand';
import { HelpersService } from '@services/helpers/helpers.service';
import { newSessionId } from '@services/kyc/media-utils';
import { SUPPORT_LIMITS, SupportOptions, SupportTopic } from '@services/support/support-request';
import { SupportService } from '@services/support/support.service';

type Step = 'loading' | 'error' | 'unavailable' | 'topic' | 'write' | 'done';

const COPIED_MS = 2500;

/**
 * Escríbenos (`/help/contact`): choose the area, write the message and get a folio. The server sends the e-mail to the
 * area and keeps the request in Actividad; nothing of the message stays on the phone.
 */
@Component({
  selector: 'app-contact',
  templateUrl: './contact.page.html',
  styleUrls: ['../../../settings/components/transaction-pin/transaction-pin.page.scss', './contact.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class ContactPage {

  @ViewChild(IonContent) content?: IonContent;

  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  public readonly limits = SUPPORT_LIMITS;

  public step: Step = 'loading';

  public options: SupportOptions = { topics: [], replyTo: null };

  public topic: SupportTopic | null = null;

  public subject = '';

  public message = '';

  public sending = false;

  /** i18n key. */
  public error: string | null = null;

  public folio = '';

  public copied = false;

  /** What the current `requestId` stands for: changing anything makes it a new request. */
  private attempt = { content: '', requestId: '' };

  private readonly support = inject(SupportService);

  private readonly helpers = inject(HelpersService);

  private readonly router = inject(Router);

  private readonly cdr = inject(ChangeDetectorRef);

  ionViewWillEnter() {
    this.reset();
    this.load();
  }

  ionViewDidLeave() {
    this.reset();
  }

  public get canSend(): boolean {
    const subject = this.subject.trim().length;
    const message = this.message.trim().length;
    return !this.sending && subject >= SUPPORT_LIMITS.subjectMin && message >= SUPPORT_LIMITS.messageMin;
  }

  public async load() {
    this.show('loading');
    try {
      this.options = await firstValueFrom(this.support.options());
      this.show(this.options.topics.length ? 'topic' : 'unavailable');
    } catch {
      this.show('error');
    }
  }

  public choose(topic: SupportTopic) {
    this.topic = topic;
    this.error = null;
    this.show('write');
  }

  /** Back to the areas; what was written stays. */
  public changeTopic() {
    this.show('topic');
  }

  public async send() {
    if (!this.canSend || !this.topic) {
      return;
    }
    const draft = { topic: this.topic.key, subject: this.subject.trim(), message: this.message.trim() };
    const content = JSON.stringify(draft);
    if (content !== this.attempt.content) {
      this.attempt = { content, requestId: newSessionId() };
    }
    this.sending = true;
    this.error = null;
    try {
      this.folio = await firstValueFrom(this.support.send({ ...draft, requestId: this.attempt.requestId }));
      this.sending = false;
      this.subject = '';
      this.message = '';
      this.show('done');
    } catch (err) {
      this.sending = false;
      this.error = this.reason(err);
      this.cdr.markForCheck();
    }
  }

  public async copyFolio() {
    try {
      await navigator.clipboard.writeText(this.folio);
      this.copied = true;
      this.cdr.markForCheck();
      setTimeout(() => {
        this.copied = false;
        this.cdr.markForCheck();
      }, COPIED_MS);
    } catch {
      await this.helpers.showErrorMessage('We could not copy it', 'Write down the folio or take a screenshot.');
    }
  }

  public openActivity() {
    this.router.navigate(['/notifications']);
  }

  public openHelp() {
    this.router.navigate(['/help']);
  }

  public trackByKey(_index: number, topic: SupportTopic) {
    return topic.key;
  }

  private reason(err: unknown): string {
    const { status, error } = (err ?? {}) as { status?: number; error?: { userMessageGlobalisationCode?: string } };
    if (status === 429) {
      return 'You have sent several messages in a short time. Try again in an hour or call us.';
    }
    if (error?.userMessageGlobalisationCode === 'error.msg.selfservice.support.unavailable') {
      return 'This area is not receiving messages right now. Choose another one or call us.';
    }
    return 'We could not confirm that your message was sent. Try again: it will not be sent twice.';
  }

  private show(step: Step) {
    this.step = step;
    this.content?.scrollToTop(0);
    this.cdr.markForCheck();
  }

  private reset() {
    this.step = 'loading';
    this.topic = null;
    this.subject = '';
    this.message = '';
    this.sending = false;
    this.error = null;
    this.folio = '';
    this.copied = false;
    this.attempt = { content: '', requestId: '' };
  }
}
