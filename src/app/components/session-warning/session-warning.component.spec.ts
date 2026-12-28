/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular/lazy';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { SessionWarningComponent } from './session-warning.component';
import { SessionWarningModule } from './session-warning.module';

describe('SessionWarningComponent («¿Sigues ahí?»)', () => {
  const build = (seconds: number) => {
    TestBed.configureTestingModule({ imports: [SessionWarningModule, IonicModule.forRoot(), TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(SessionWarningComponent);
    const seconds$ = new BehaviorSubject(seconds);
    const choose = jasmine.createSpy('choose');
    fixture.componentRef.setInput('seconds$', seconds$);
    fixture.componentRef.setInput('choose', choose);
    fixture.detectChanges();
    return { fixture, seconds$, choose, host: fixture.nativeElement as HTMLElement };
  };

  it('cuenta los segundos y cambia de tono en los últimos 10', () => {
    const { fixture, seconds$, host } = build(30);
    expect(host.querySelector('.sw__seconds')?.textContent).toBe('30');
    expect(host.querySelector('.sw--last')).toBeNull();
    seconds$.next(10);
    fixture.detectChanges();
    expect(host.querySelector('.sw__seconds')?.textContent).toBe('10');
    expect(host.querySelector('.sw--last')).not.toBeNull();
  });

  it('sigue visible al llegar a 0, hasta que la sesión se cierra', () => {
    expect(build(0).host.querySelector('.sw__seconds')?.textContent).toBe('0');
  });

  it('los botones deciden y su toque no llega al documento (no cuenta como actividad)', () => {
    const { host, choose } = build(30);
    document.body.appendChild(host);
    const outside = jasmine.createSpy('outside');
    document.addEventListener('touchstart', outside);
    document.addEventListener('click', outside);
    const logout = host.querySelector<HTMLButtonElement>('.sw__secondary')!;
    logout.dispatchEvent(new Event('touchstart', { bubbles: true }));
    logout.click();
    host.querySelector<HTMLButtonElement>('.sw__primary')!.click();
    document.removeEventListener('touchstart', outside);
    document.removeEventListener('click', outside);
    expect(choose.calls.allArgs()).toEqual([['logout'], ['stay']]);
    expect(outside).not.toHaveBeenCalled();
  });
});
