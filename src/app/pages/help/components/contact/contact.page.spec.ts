/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HelpersService } from '@services/helpers/helpers.service';
import { SUPPORT_TOPICS } from '@services/support/support-request';
import { SupportService } from '@services/support/support.service';
import { ContactPage } from './contact.page';

describe('ContactPage', () => {
  let support: jasmine.SpyObj<SupportService>;
  let router: jasmine.SpyObj<Router>;

  /** The page with an empty template (logic only), with the areas loaded. */
  async function create(): Promise<ContactPage> {
    const page = TestBed.createComponent(ContactPage).componentInstance;
    await page.load();
    return page;
  }

  function write(page: ContactPage) {
    page.choose(SUPPORT_TOPICS[1]);
    page.subject = ' Cargo ';
    page.message = ' No reconozco un cargo ';
  }

  const sentIds = () => support.send.calls.allArgs().map(([draft]) => draft.requestId);

  beforeEach(() => {
    support = jasmine.createSpyObj('SupportService', ['options', 'send']);
    support.options.and.returnValue(of({ topics: SUPPORT_TOPICS, replyTo: 'a***@example.org' }));
    support.send.and.returnValue(of('UNE-20261224-7K3M9Q'));
    router = jasmine.createSpyObj('Router', ['navigate']);
    TestBed.configureTestingModule({
      declarations: [ContactPage],
      providers: [
        { provide: SupportService, useValue: support },
        { provide: Router, useValue: router },
        { provide: HelpersService, useValue: jasmine.createSpyObj('HelpersService', ['showErrorMessage']) }
      ]
    }).overrideComponent(ContactPage, { set: { template: '', styleUrls: [] } });
  });

  it('starts with the areas; none or an error are explained', async () => {
    const page = await create();
    expect(page.step).toBe('topic');
    support.options.and.returnValue(of({ topics: [], replyTo: null }));
    await page.load();
    expect(page.step).toBe('unavailable');
    support.options.and.returnValue(throwError(() => ({ status: 404 })));
    await page.load();
    expect(page.step).toBe('error');
  });

  it('sends the message to the chosen area and shows its folio', async () => {
    const page = await create();
    write(page);
    await page.send();
    const [draft] = support.send.calls.mostRecent().args;
    expect(draft).toEqual({ topic: 'UNE', subject: 'Cargo', message: 'No reconozco un cargo', requestId: jasmine.any(String) as unknown as string });
    expect(page.step).toBe('done');
    expect(page.folio).toBe('UNE-20261224-7K3M9Q');
    expect(page.message).toBe('');
    page.openActivity();
    expect(router.navigate).toHaveBeenCalledWith(['/notifications']);
  });

  it('needs a subject and a message; changing the area keeps what was written', async () => {
    const page = await create();
    page.choose(SUPPORT_TOPICS[0]);
    page.subject = 'ab';
    page.message = 'corto';
    expect(page.canSend).toBeFalse();
    await page.send();
    expect(support.send).not.toHaveBeenCalled();
    write(page);
    page.changeTopic();
    page.choose(SUPPORT_TOPICS[2]);
    expect(page.canSend).toBeTrue();
  });

  it('a new attempt repeats the id only while the message is the same', async () => {
    support.send.and.returnValue(throwError(() => ({ status: 500 })));
    const page = await create();
    write(page);
    await page.send();
    await page.send();
    page.message += ' de ayer';
    await page.send();
    const [first, second, third] = sentIds();
    expect(first).toBe(second);
    expect(third).not.toBe(first);
    expect(page.step).toBe('write');
    expect(page.message).toContain('de ayer');
  });

  it('explains why it was not sent', async () => {
    const page = await create();
    write(page);
    support.send.and.returnValue(throwError(() => ({ status: 429 })));
    await page.send();
    expect(page.error).toContain('several messages');
    support.send.and.returnValue(throwError(() => ({ status: 400, error: { userMessageGlobalisationCode: 'error.msg.selfservice.support.unavailable' } })));
    await page.send();
    expect(page.error).toContain('This area');
    support.send.and.returnValue(throwError(() => ({ status: 0 })));
    await page.send();
    expect(page.error).toContain('will not be sent twice');
  });

  it('forgets the message on leaving', async () => {
    const page = await create();
    write(page);
    page.ionViewDidLeave();
    expect(page.subject + page.message).toBe('');
  });
});
