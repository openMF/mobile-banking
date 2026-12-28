/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  Component, OnInit, Input, Output, EventEmitter, ChangeDetectionStrategy,
  ChangeDetectorRef, ElementRef, ViewChild
} from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { CardAccount } from '@globals/classes/card-account';
import { UserService } from '@services/user/user.service';
import { toProductTitle, loanProgressPercent } from '@globals/utils/loan';
import { BRAND } from '@core/brand/brand';

export interface ISettings {
  accountSize: string;
  balanceSize: string;
  cardWidth: string;
  spaceBetween: number;
  orientation: 'vertical' | 'horizontal';
}

@Component({
    selector: 'app-card-account',
    templateUrl: './card-account.component.html',
    styleUrls: ['./card-account.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CardAccountComponent implements OnInit {
  /** Active institution: card artwork (brands/<id>/brand.ts › cards). */
  public readonly brand = BRAND;

  @Input() tabIndexSelected = 0;

  @Input() settings: ISettings = {
    accountSize: 'large',
    balanceSize: 'x-large',
    cardWidth: '86%',
    spaceBetween: 1,
    orientation: 'vertical'
  };

  @Input() accounts: CardAccount[];

  @Input() hideEditButton = false;

  @Output() valueChange = new EventEmitter();

  @Output() initComponent = new EventEmitter();

  @ViewChild('track', { static: true }) private track: ElementRef<HTMLElement>;

  public array = Array;

  constructor(protected currencyPipe: CurrencyPipe, private userService: UserService, private cdr: ChangeDetectorRef) { }

  ngOnInit() {
    //this.userService.accountMovementsSelected = this.accounts[0];
    this.initComponent.emit(this.accounts?.[0]);
  }

  public trackByAccount(_index: number, account: CardAccount) {
    // Savings and loans can share an id, so include the type.
    return `${account?.accountType}-${account?.id}`;
  }

  /** Percentage of a loan already repaid (0–100). */
  /** Repayment %: the loan-detail figure when known, otherwise the same formula on the accounts-list values. */
  public loanProgress(account: CardAccount): number {
    if (account?.progressPercent !== null && account?.progressPercent !== undefined) {
      return account.progressPercent;
    }
    return loanProgressPercent(account?.amountPaid, account?.originalLoan);
  }

  /** Stroke offset of the loan progress ring (r = 62, circumference 389.56). */
  public loanRingOffset(account: CardAccount): number {
    return +(389.56 * (1 - this.loanProgress(account) / 100)).toFixed(2);
  }

  public productTitle(value: string): string {
    return toProductTitle(value || '');
  }

  /** Called on every scroll of the track; updates the selected account once the swipe lands on a new card. */
  public onTrackScroll() {
    const el = this.track?.nativeElement;
    if (!el || !el.clientWidth || !this.accounts?.length) {
      return;
    }
    const index = Math.min(this.accounts.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)));
    this.slideChanged(index);
  }

  /** Scrolls to an account (used by the pagination dots). */
  public goTo(index: number) {
    const el = this.track?.nativeElement;
    if (!el) {
      return;
    }
    el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' });
  }

  public slideChanged(index: number) {
    if (index === this.tabIndexSelected) {
      return;
    }
    this.tabIndexSelected = index;
    this.valueChange.emit(this.accounts[index]);
    // Zoneless app: make sure the active card and dot re-render.
    this.cdr.markForCheck();
  }
}
