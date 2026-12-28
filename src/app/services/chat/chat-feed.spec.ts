/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChatMessage, agentName, mergeMessages, phaseOf, toChatMessage, toChatMessages, toChatState, toConversation, toPieces, toRows, toStatus
} from './chat-feed';

describe('chat-feed', () => {
  const url = 'https://gateway.example.org/chat/public/api/v1/inboxes/in/contacts/abc/conversations/42';
  const bot = { type: 'agent_bot', name: 'IA' };
  const laura = { type: 'user', name: 'Laura Ejemplo', available_name: 'Laura' };

  const raw = (id: number, message_type: number, content: string, sender: unknown = null) =>
    ({ id, message_type, content, sender, created_at: 1766561400 + id });
  const read = (...rows: unknown[]) => toChatMessages(rows);
  const local = (id: number, text: string, delivery: 'sending' | 'failed'): ChatMessage =>
    ({ id, sender: 'me', name: null, text, pieces: [{ text }], options: [], files: [], date: new Date(), delivery });

  it('accepts only an https conversation, and tells «off» from an answer that is not the API', () => {
    expect(toConversation({ folio: 'CHAT-1', conversationUrl: url, headers: { 'X-Api-Key': 'fake', bad: 1 } }))
      .toEqual({ folio: 'CHAT-1', url, headers: { 'X-Api-Key': 'fake' } });
    expect(() => toConversation({ folio: 'CHAT-1', conversationUrl: 'http://x.example.org/1' })).toThrowError();
    expect(toChatState({ enabled: false, conversation: null })).toEqual({ enabled: false, conversation: null });
    expect(() => toChatState('<html></html>')).toThrowError();
    expect(() => toChatMessages({})).toThrowError();
  });

  it('knows who writes: the person, the assistant or somebody of the team', () => {
    const [me, ai, agent, template] = read(raw(1, 0, 'Hola'), raw(2, 1, 'Hola', bot), raw(3, 1, 'Soy Laura', laura), raw(4, 3, 'Bienvenida'));
    expect([me.sender, ai.sender, agent.sender, template.sender]).toEqual(['me', 'bot', 'agent', 'bot']);
    expect(agent.name).toBe('Laura');
  });

  it('hides notes, system notices and empty messages; keeps only https files', () => {
    expect(toChatMessage({ ...raw(1, 1, 'nota', laura), private: true })).toBeNull();
    expect(toChatMessage(raw(1, 2, 'Laura se asignó'))).toBeNull();
    expect(toChatMessage(raw(1, 1, ' '))).toBeNull();
    const file = toChatMessage({ ...raw(1, 1, ''), attachments: [{ data_url: 'https://f.example.org/a.pdf' }, { data_url: 'javascript:x' }] });
    expect(file?.files).toEqual(['https://f.example.org/a.pdf']);
  });

  it('turns the format of the assistant into pieces and shows the real site of a link', () => {
    expect(toPieces('- **Monto**\n[tu banco](https://otro.example.org/x) o https://a.example.org/b.')).toEqual([
      { text: '• ' }, { text: 'Monto', bold: true }, { text: '\n' },
      { text: 'tu banco (otro.example.org)', href: 'https://otro.example.org/x' }, { text: ' o ' },
      { text: 'https://a.example.org/b', href: 'https://a.example.org/b' }, { text: '.' }
    ]);
    expect(toPieces('[x](javascript:alert(1)) <b>y</b>').some(p => p.href || p.bold)).toBeFalse();
  });

  it('merges without repeating: a message on its way waits, one that did arrive replaces the failed one', () => {
    const known = read(raw(1, 0, 'Hola'));
    const sending = mergeMessages([...known, local(-1, 'Dos', 'sending')], read(raw(1, 0, 'Hola'), raw(2, 0, 'Dos'), raw(3, 1, 'Sí', bot)));
    expect(sending.map(m => m.id)).toEqual([1, 3, -1]);
    const failed = mergeMessages([...known, local(-1, 'Dos', 'failed'), local(-2, 'Tres', 'failed')], read(raw(2, 0, 'Dos')));
    expect(failed.map(m => m.id)).toEqual([1, 2, -2]);
  });

  it('follows the handover: assistant, waiting, person, ended', () => {
    const talk = read(raw(1, 0, 'Hola'), raw(2, 1, 'Hola', bot));
    expect(phaseOf(talk, 'pending')).toBe('bot');
    expect(phaseOf(talk, 'open')).toBe('waiting');
    const withLaura = [...talk, ...read(raw(3, 1, 'Soy Laura', laura))];
    expect(phaseOf(withLaura, 'open')).toBe('agent');
    expect(phaseOf(withLaura, 'pending')).toBe('bot');
    expect(phaseOf(withLaura, 'resolved')).toBe('ended');
    expect(agentName(withLaura)).toBe('Laura');
  });

  it('finds the status of this conversation and groups the rows by sender', () => {
    expect(toStatus([{ id: 41, status: 'open' }, { id: 42, status: 'resolved' }], url)).toBe('resolved');
    expect(toStatus({}, url)).toBeNull();
    expect(toRows(read(raw(1, 0, 'a'), raw(2, 0, 'b'), raw(3, 1, 'c', bot))).map(r => r.first)).toEqual([true, false, true]);
  });
});
