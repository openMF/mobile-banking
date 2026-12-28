/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, OnDestroy, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { BRAND } from '@core/brand/brand';
import {
  CHAT_MAX_LENGTH, ChatConversation, ChatMessage, ChatPhase, ChatRow, agentName, mergeMessages, phaseOf, toRows
} from '@services/chat/chat-feed';
import { ChatService } from '@services/chat/chat.service';
import { HelpersService } from '@services/helpers/helpers.service';
import { newSessionId } from '@services/kyc/media-utils';
import { relativeDay } from '@services/activity/activity-feed';

type View = 'loading' | 'error' | 'unavailable' | 'chat';

/** Time between two looks at the server; it grows while it does not answer. */
export const POLL_MS = 3000;
export const POLL_MAX_MS = 20000;
/** The status changes less often than the messages: one look out of this many. */
const STATUS_EVERY = 3;
/** Failed looks in a row before saying so. */
const OFFLINE_AFTER = 2;
/** How long «preparing the answer» is believable. */
export const TYPING_MS = 45000;
/** Chatwoot sends the messages in pages of this size. */
const PAGE_SIZE = 20;

/**
 * Chat (`/help/chat`, and `?folio=` from Actividad). An AI assistant answers first and Chatwoot hands the conversation
 * over to a person. It starts in the server with the first message, so opening the page leaves no trace. The messages
 * are forgotten on leaving; coming back loads them again.
 */
@Component({
  selector: 'app-chat',
  templateUrl: './chat.page.html',
  styleUrls: ['./chat.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class ChatPage implements OnDestroy {

  @ViewChild(IonContent) content?: IonContent;

  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  public readonly maxLength = CHAT_MAX_LENGTH;

  /** i18n keys. They are sent as if the person had written them. */
  public readonly starters = [
    'I do not recognise a transaction', 'How do I make a transfer?', 'I want to know my transfer limits'
  ];

  public view: View = 'loading';

  public conversation: ChatConversation | null = null;

  public rows: ChatRow[] = [];

  public phase: ChatPhase = 'bot';

  public agent: string | null = null;

  public draft = '';

  /** The assistant has the last message and has not answered yet. */
  public typing = false;

  /** The server stopped answering; it keeps trying. */
  public offline = false;

  public hasOlder = false;

  public loadingOlder = false;

  /** New messages below what is on screen. */
  public unseen = false;

  private messages: ChatMessage[] = [];

  private status: string | null = null;

  /** Kept until the conversation exists, so a second attempt does not open another one. */
  private startId = '';

  private starting: Promise<ChatConversation> | null = null;

  private localId = 0;

  /** Changes on leaving the page or the conversation: late answers are ignored. */
  private visit = 0;

  private looks = 0;

  private failures = 0;

  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  private typingTimer: ReturnType<typeof setTimeout> | null = null;

  private atBottom = true;

  private readonly chat = inject(ChatService);

  private readonly helpers = inject(HelpersService);

  private readonly translate = inject(TranslateService);

  private readonly router = inject(Router);

  private readonly cdr = inject(ChangeDetectorRef);

  ionViewWillEnter() {
    this.open(this.router.parseUrl(this.router.url).queryParams.folio);
  }

  ionViewDidLeave() {
    this.clear();
  }

  ngOnDestroy() {
    this.clear();
  }

  /** Nothing is asked in the background; coming back looks at once. */
  @HostListener('document:visibilitychange')
  public onVisibility() {
    if (this.conversation && this.view === 'chat' && this.phase !== 'ended') {
      this.schedule(0);
    }
  }

  public async open(folio?: string) {
    this.clear();
    const visit = this.visit;
    this.view = 'loading';
    this.cdr.markForCheck();
    try {
      const state = folio
        ? { enabled: true, conversation: await firstValueFrom(this.chat.find(folio)) }
        : await firstValueFrom(this.chat.state());
      if (visit !== this.visit) {
        return;
      }
      if (!state.enabled) {
        this.view = 'unavailable';
      } else {
        if (state.conversation) {
          await this.loadConversation(state.conversation, visit, !folio);
        }
        if (visit !== this.visit) {
          return;
        }
        this.view = 'chat';
        this.scrollDown(0);
      }
    } catch (err) {
      if (visit !== this.visit) {
        return;
      }
      const code = (err as { error?: { userMessageGlobalisationCode?: string } })?.error?.userMessageGlobalisationCode;
      this.view = code === 'error.msg.selfservice.chat.disabled' ? 'unavailable' : 'error';
    }
    this.cdr.markForCheck();
  }

  public retryOpen() {
    this.open(this.router.parseUrl(this.router.url).queryParams.folio);
  }

  /** The one that ended stays in Actividad with its folio. */
  public startNew() {
    this.clear();
    this.view = 'chat';
    this.cdr.markForCheck();
  }

  public get canSend(): boolean {
    return !!this.draft.trim() && this.phase !== 'ended';
  }

  public sendDraft() {
    if (!this.canSend) {
      return;
    }
    const text = this.draft.trim();
    this.draft = '';
    this.deliver(text);
  }

  /** A suggestion or an option of the assistant. */
  public sendText(key: string) {
    this.deliver(this.translate.instant(key));
  }

  public askForPerson() {
    this.sendText('I want to talk to a person');
  }

  public retry(message: ChatMessage) {
    this.setMessages(this.messages.filter(m => m !== message));
    this.deliver(message.text);
  }

  public async end() {
    const chat = this.conversation;
    if (!chat) {
      return;
    }
    const visit = this.visit;
    try {
      await this.helpers.showAlert(
        this.translate.instant('End the conversation?'),
        this.translate.instant('You can read it again in Activity, with its folio.'),
        { accept: 'End conversation' });
    } catch {
      return;
    }
    try {
      // It may have been closed by the institution in the meantime, and the switch would open it again.
      if (await firstValueFrom(this.chat.status(chat)) !== 'resolved') {
        await firstValueFrom(this.chat.end(chat));
      }
      if (visit === this.visit) {
        this.status = 'resolved';
        this.setMessages(this.messages);
        this.stopTimers();
        this.scrollDown();
      }
    } catch {
      await this.helpers.showErrorMessage();
    }
  }

  public async loadOlder() {
    const first = this.messages.find(m => m.id > 0);
    if (!this.conversation || !first || this.loadingOlder) {
      return;
    }
    const visit = this.visit;
    this.loadingOlder = true;
    this.cdr.markForCheck();
    try {
      const scroller = await this.content?.getScrollElement();
      const fromEnd = scroller ? scroller.scrollHeight - scroller.scrollTop : 0;
      const older = await firstValueFrom(this.chat.messages(this.conversation, first.id));
      if (visit === this.visit) {
        this.hasOlder = older.length >= PAGE_SIZE;
        this.setMessages(mergeMessages(this.messages, older));
        // What the person was reading stays in its place.
        setTimeout(() => scroller?.scrollTo(0, scroller.scrollHeight - fromEnd));
      }
    } catch {
      // The button stays there to try again.
    }
    this.loadingOlder = false;
    this.cdr.markForCheck();
  }

  public async onScroll() {
    const scroller = await this.content?.getScrollElement();
    if (!scroller) {
      return;
    }
    this.atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
    if (this.atBottom && this.unseen) {
      this.unseen = false;
      this.cdr.markForCheck();
    }
  }

  public scrollDown(duration = 250) {
    this.unseen = false;
    this.atBottom = true;
    setTimeout(() => this.content?.scrollToBottom(duration), 30);
  }

  public dayLabel(date: Date | null) {
    return relativeDay(date);
  }

  /** The options of the assistant are only useful until something else is said. */
  public isLast(row: ChatRow): boolean {
    return row === this.rows[this.rows.length - 1];
  }

  public writeToUs() {
    this.router.navigate(['/help/contact']);
  }

  public trackById(_index: number, row: ChatRow) {
    return row.message.id;
  }

  private async deliver(text: string) {
    const visit = this.visit;
    const local: ChatMessage = {
      id: --this.localId, sender: 'me', name: null, text, pieces: [{ text }], options: [], files: [], date: new Date(), delivery: 'sending'
    };
    this.setMessages([...this.messages, local]);
    this.scrollDown();
    try {
      const chat = this.conversation ?? await this.begin();
      if (visit !== this.visit) {
        return;
      }
      const sent = await firstValueFrom(this.chat.send(chat, text, newSessionId()));
      if (visit !== this.visit) {
        return;
      }
      this.setMessages(mergeMessages(this.messages.filter(m => m !== local), [sent]).map(m => m.id === sent.id ? sent : m));
      this.waitForAnswer();
      this.schedule(1200);
    } catch (err) {
      if (visit === this.visit) {
        this.setMessages(this.messages.map(m => m === local ? { ...local, delivery: 'failed' as const } : m));
        if ((err as { status?: number })?.status === 429) {
          this.helpers.showErrorMessage('Too many conversations', 'You have started several conversations in a short time. Try again in an hour or call us.');
        }
      }
    }
  }

  /** Opens the conversation once, even if two messages are sent in a row. */
  private begin(): Promise<ChatConversation> {
    if (!this.starting) {
      const visit = this.visit;
      this.startId = this.startId || newSessionId();
      this.starting = firstValueFrom(this.chat.start(this.startId)).then(chat => {
        if (visit === this.visit) {
          this.conversation = chat;
          this.schedule();
        }
        return chat;
      }).finally(() => {
        if (visit === this.visit) {
          this.starting = null;
        }
      });
    }
    return this.starting;
  }

  /** `resume`: an old chat that has ended is not offered again; a new one starts. */
  private async loadConversation(chat: ChatConversation, visit: number, resume: boolean) {
    const [status, messages] = await Promise.all([
      firstValueFrom(this.chat.status(chat)), firstValueFrom(this.chat.messages(chat))
    ]);
    if (visit !== this.visit || (resume && status === 'resolved')) {
      return;
    }
    this.conversation = chat;
    this.status = status;
    this.hasOlder = messages.length >= PAGE_SIZE;
    this.setMessages(mergeMessages([], messages));
    if (this.phase !== 'ended') {
      this.schedule();
    }
  }

  private schedule(delay = Math.min(POLL_MS * 2 ** this.failures, POLL_MAX_MS)) {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
    }
    this.pollTimer = setTimeout(() => this.look(), delay);
  }

  private async look() {
    const chat = this.conversation;
    const visit = this.visit;
    if (!chat || document.hidden) {
      return;
    }
    const withStatus = this.looks++ % STATUS_EVERY === 0;
    try {
      const [messages, status] = await Promise.all([
        firstValueFrom(this.chat.messages(chat)),
        withStatus ? firstValueFrom(this.chat.status(chat)) : Promise.resolve(this.status)
      ]);
      if (visit !== this.visit) {
        return;
      }
      this.failures = 0;
      this.offline = false;
      this.receive(messages, status);
    } catch {
      if (visit !== this.visit) {
        return;
      }
      this.failures++;
      this.offline = this.failures >= OFFLINE_AFTER;
    }
    this.cdr.markForCheck();
    if (this.phase !== 'ended') {
      this.schedule();
    }
  }

  private receive(messages: ChatMessage[], status: string | null) {
    const last = Math.max(0, ...this.messages.map(m => m.id));
    const answer = messages.some(m => m.id > last && m.sender !== 'me');
    const changed = status !== this.status || messages.some(m => m.id > last);
    this.status = status;
    if (!changed) {
      return;
    }
    if (answer) {
      this.stopTyping();
    }
    this.setMessages(mergeMessages(this.messages, messages));
    if (this.phase !== 'bot') {
      this.stopTyping();
    }
    if (this.atBottom) {
      this.scrollDown();
    } else {
      this.unseen = answer;
    }
  }

  private setMessages(messages: ChatMessage[]) {
    this.messages = messages;
    this.rows = toRows(messages);
    this.phase = phaseOf(messages, this.status);
    this.agent = agentName(messages);
    this.cdr.markForCheck();
  }

  private waitForAnswer() {
    if (this.phase !== 'bot') {
      return;
    }
    this.stopTyping();
    this.typing = true;
    this.typingTimer = setTimeout(() => {
      this.typing = false;
      this.cdr.markForCheck();
    }, TYPING_MS);
    this.scrollDown();
  }

  private stopTyping() {
    this.typing = false;
    if (this.typingTimer) {
      clearTimeout(this.typingTimer);
      this.typingTimer = null;
    }
  }

  private stopTimers() {
    this.stopTyping();
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private clear() {
    this.visit++;
    this.stopTimers();
    this.conversation = null;
    this.status = null;
    this.startId = '';
    this.starting = null;
    this.draft = '';
    this.offline = false;
    this.hasOlder = false;
    this.loadingOlder = false;
    this.unseen = false;
    this.looks = 0;
    this.failures = 0;
    this.atBottom = true;
    this.setMessages([]);
  }
}
