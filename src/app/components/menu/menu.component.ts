/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  Component, OnInit, OnDestroy, ViewEncapsulation, ChangeDetectionStrategy, ChangeDetectorRef, HostListener
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

import { PersonalInfo } from '@globals/interfaces/personal-info';
import { UserService } from '@services/user/user.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { AuthenticationService } from '@services/user/authentication.service';
import { MenuController } from '@ionic/angular/lazy';
import { APP_VERSION } from '@globals/constants/app-info';
import { BRAND } from '@core/brand/brand';


interface MenuItem {
  title: string;
  icon: string;
  /** Route to open; items without a url run `action` instead (opens outside the app, chevron ↗). */
  url?: string;
  action?: () => void;
  revealIndex?: number;
}

interface MenuGroup {
  title: string;
  items: MenuItem[];
  revealIndex?: number;
}

@Component({
    selector: 'app-menu',
    templateUrl: './menu.component.html',
    styleUrls: ['./menu.component.scss'],
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MenuComponent implements OnInit, OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  public groups: MenuGroup[] = [
    {
      title: 'Banking',
      items: [
        { title: 'Home', url: '/dashboard', icon: 'home-outline' },
        { title: 'Transfers', url: '/transfers', icon: 'swap-horizontal-outline' }
      ]
    },
    {
      title: 'My account',
      items: [
        { title: 'Settings', url: '/settings', icon: 'settings-outline' }
      ]
    },
    {
      title: 'More',
      items: [
        { title: 'Offices', url: '/branches', icon: 'location-outline' },
        { title: 'About Us', url: '/about-us', icon: 'information-circle-outline' },
        { title: 'Help', url: '/help', icon: 'help-circle-outline' }
      ]
    }
  ];

  public footerRevealIndex = 0;

  public appVersion = APP_VERSION;

  public personalInfo: PersonalInfo;

  public shortName = '';

  public maskedPhone = '';

  public avatarUrl = '';

  public hasPhoto = false;

  /** Re-applied on every open so the staggered entrance plays each time. */
  public isOpen = false;

  private activeUrl = '';

  private routerSub: Subscription;

  constructor(
    public userService: UserService,
    private secureStore: SecureStoreService,
    private authentication: AuthenticationService,
    private router: Router,
    private menu: MenuController,
    private cdr: ChangeDetectorRef
  ) {
    // Stagger order: brand (0), profile (1), then each group title and its items, then the footer.
    let i = 2;
    for (const group of this.groups) {
      group.revealIndex = i++;
      for (const item of group.items) {
        item.revealIndex = i++;
      }
    }
    this.footerRevealIndex = i;
  }

  ngOnInit() {
    this.activeUrl = this.router.url;
    this.routerSub = this.router.events
      .pipe(filter(e => e instanceof NavigationEnd))
      .subscribe((e: NavigationEnd) => {
        this.activeUrl = e.urlAfterRedirects;
        this.cdr.markForCheck();
      });
    this.loadProfile();
  }

  ngOnDestroy() {
    this.routerSub?.unsubscribe();
  }

  /** ion-menu events bubble up from the parent <ion-menu>. */
  @HostListener('document:ionWillOpen')
  onMenuWillOpen() {
    // Refresh the profile (the menu outlives sign-in changes) and replay the entrance.
    this.loadProfile();
    this.isOpen = false;
    this.cdr.markForCheck();
    requestAnimationFrame(() => {
      this.isOpen = true;
      this.cdr.markForCheck();
    });
  }

  @HostListener('document:ionDidClose')
  onMenuDidClose() {
    this.isOpen = false;
    this.cdr.markForCheck();
  }

  public isActive(item: MenuItem): boolean {
    return !!item.url && (this.activeUrl === item.url || this.activeUrl.startsWith(`${item.url  }/`));
  }

  public open(item: MenuItem) {
    if (item.url) {
      this.router.navigate([item.url]);
    } else if (item.action) {
      item.action();
    }
  }

  private async loadProfile() {
    try {
      const [info, image, username] = await Promise.all([
        this.secureStore.get<any>('personal-info'),
        this.secureStore.get<string>('image-profile'),
        this.secureStore.get<string>('username')
      ]);
      this.personalInfo = info;
      const words = String(info?.displayName || '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 2);
      this.shortName = words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      this.userService.shortName = this.shortName;
      const phone = String(info?.mobileNo || username || '').replace(/\D/g, '');
      this.maskedPhone = phone.length >= 4 ? `•••• ${phone.slice(-4)}` : '';
      this.hasPhoto = !!image;
      this.avatarUrl = image || '';
    } catch (e) {
      // Keep whatever was shown before.
    }
    this.cdr.markForCheck();
  }

  public logout() {
    this.authentication.logout();
    this.menu.enable(false);
  }
}
