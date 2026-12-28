/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Chat of Ayuda, kept in Chatwoot (client API, `/public/api/v1/inboxes/…`). Pure helpers: they validate the answers,
 * say who is writing and turn the text into safe pieces. Nothing the server sends is ever rendered as HTML.
 */

/** A chat of the signed-in person (selfservice-plugin `/self/chat`). */
export interface ChatConversation {
  folio: string;
  /** Address of the conversation at the gateway. It opens this conversation: never log or store it. */
  url: string;
  /** Subscription key of the gateway, when it needs one. */
  headers: Record<string, string>;
}

export interface ChatState {
  enabled: boolean;
  /** Last chat, when it is recent. */
  conversation: ChatConversation | null;
}

/** `me`: the person; `bot`: the AI assistant or an automatic message; `agent`: a person of the institution. */
export type ChatSender = 'me' | 'bot' | 'agent';

/** Part of a line: plain, bold or a link. */
export interface ChatPiece {
  text: string;
  bold?: boolean;
  href?: string;
}

export interface ChatMessage {
  /** Id in Chatwoot; negative while the message only exists in this phone. */
  id: number;
  sender: ChatSender;
  /** Name of the agent. */
  name: string | null;
  text: string;
  pieces: ChatPiece[];
  /** Quick answers the assistant offers. */
  options: string[];
  /** Files of the institution (https only). */
  files: string[];
  date: Date | null;
  /** Only for messages of this phone. */
  delivery?: 'sending' | 'failed';
}

/** Who is attending: the assistant, nobody yet (waiting for a person), a person, or it has ended. */
export type ChatPhase = 'bot' | 'waiting' | 'agent' | 'ended';

export interface ChatRow {
  message: ChatMessage;
  /** First message of a day. */
  newDay: boolean;
  /** First message in a row of the same sender: it shows who writes. */
  first: boolean;
}

/** Longest message the app lets write. */
export const CHAT_MAX_LENGTH = 1000;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown): string | null {
  const clean = typeof value === 'string' ? value.trim() : '';
  return clean || null;
}

const isHttps = (value: unknown): value is string => typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value);

export function toConversation(response: unknown): ChatConversation {
  const body = record(response);
  const folio = text(body.folio);
  if (!folio || !isHttps(body.conversationUrl)) {
    throw new Error('unexpected chat response');
  }
  const headers = Object.entries(record(body.headers)).filter((h): h is [string, string] => typeof h[1] === 'string');
  return { folio, url: body.conversationUrl, headers: Object.fromEntries(headers) };
}

export function toChatState(response: unknown): ChatState {
  const body = record(response);
  if (typeof body.enabled !== 'boolean') {
    // Not this API: an error, never «the chat is off».
    throw new Error('unexpected chat response');
  }
  return { enabled: body.enabled, conversation: body.conversation ? toConversation(body.conversation) : null };
}

/** `**bold**`, `[text](https://…)` and addresses, which is what assistants write. Anything else stays as text. */
export function toPieces(value: string): ChatPiece[] {
  const clean = value.replace(/^[ \t]*[-*][ \t]+/gm, '• ').replace(/^#{1,6}[ \t]+/gm, '');
  const pieces: ChatPiece[] = [];
  const pattern = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s<>()]*[^\s<>().,;:!?])/gi;
  let from = 0;
  for (const m of clean.matchAll(pattern)) {
    if (m.index > from) {
      pieces.push({ text: clean.slice(from, m.index) });
    }
    if (m[1]) {
      pieces.push({ text: m[1], bold: true });
    } else {
      const href = m[3] ?? m[4];
      // The real site stays in sight: a text such as «your bank» cannot hide another address.
      pieces.push({ text: m[2] && m[2] !== href ? `${m[2]} (${new URL(href).hostname})` : href, href });
    }
    from = m.index + m[0].length;
  }
  if (from < clean.length) {
    pieces.push({ text: clean.slice(from) });
  }
  return pieces;
}

/** Null for what the person should not see: notes, system notices and empty messages. */
export function toChatMessage(raw: unknown): ChatMessage | null {
  const row = record(raw);
  const id = Number(row.id);
  const type = row.message_type;
  const mine = type === 0 || type === 'incoming';
  const theirs = type === 1 || type === 3 || type === 'outgoing' || type === 'template';
  if (!Number.isFinite(id) || row.id === null || row.private === true || (!mine && !theirs)) {
    return null;
  }
  const content = text(row.content) ?? '';
  const files = (Array.isArray(row.attachments) ? row.attachments : []).map(file => record(file).data_url).filter(isHttps);
  if (!content && !files.length) {
    return null;
  }
  const from = record(row.sender);
  const sender: ChatSender = mine ? 'me' : from.type === 'user' ? 'agent' : 'bot';
  const items = record(row.content_attributes).items;
  const seconds = Number(row.created_at);
  return {
    id,
    sender,
    name: sender === 'agent' ? text(from.available_name) ?? text(from.name) : null,
    text: content,
    pieces: mine ? [{ text: content }] : toPieces(content),
    options: row.content_type === 'input_select' && Array.isArray(items)
      ? items.map(item => text(record(item).title)).filter((title): title is string => !!title).slice(0, 6) : [],
    files,
    date: Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null
  };
}

export function toChatMessages(response: unknown): ChatMessage[] {
  if (!Array.isArray(response)) {
    throw new Error('unexpected chat response');
  }
  return response.map(toChatMessage).filter((message): message is ChatMessage => message !== null);
}

/** Status of the conversation at `url` in the list of conversations of its contact. */
export function toStatus(response: unknown, url: string): string | null {
  const id = url.slice(url.lastIndexOf('/') + 1);
  const found = Array.isArray(response) ? response.map(record).find(row => String(row.id) === id) : undefined;
  return text(found?.status);
}

/**
 * Messages of the server in order, followed by those of this phone it does not have yet. While one is on its way, an
 * own message that was unknown waits for the next update: it may be that very one. One that seemed to fail but did
 * arrive replaces the failed one.
 */
export function mergeMessages(current: ChatMessage[], received: ChatMessage[]): ChatMessage[] {
  const known = new Map(current.filter(m => m.id > 0).map(m => [m.id, m]));
  let local = current.filter(m => m.id < 0);
  const sending = local.some(m => m.delivery === 'sending');
  for (const message of received) {
    if (message.sender === 'me' && !known.has(message.id)) {
      if (sending) {
        continue;
      }
      const failed = local.find(m => m.text === message.text);
      local = local.filter(m => m !== failed);
    }
    known.set(message.id, message);
  }
  return [...[...known.values()].sort((a, b) => a.id - b.id), ...local];
}

export function toRows(messages: ChatMessage[]): ChatRow[] {
  return messages.map((message, i) => {
    const previous = messages[i - 1];
    const newDay = !previous || !!message.date && message.date.toDateString() !== previous.date?.toDateString();
    return { message, newDay, first: newDay || previous.sender !== message.sender || previous.name !== message.name };
  });
}

/**
 * Chatwoot keeps a conversation `pending` while the assistant attends it and `open` once it is handed over to the
 * team.
 */
export function phaseOf(messages: ChatMessage[], status: string | null): ChatPhase {
  if (status === 'resolved') {
    return 'ended';
  }
  if (status === null || status === 'pending') {
    const last = [...messages].reverse().find(m => m.sender !== 'me');
    return status === null && last?.sender === 'agent' ? 'agent' : 'bot';
  }
  return messages.some(m => m.sender === 'agent') ? 'agent' : 'waiting';
}

/** Name of the last person of the institution who wrote. */
export function agentName(messages: ChatMessage[]): string | null {
  return [...messages].reverse().find(m => m.sender === 'agent')?.name ?? null;
}
