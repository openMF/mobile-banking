/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { Router, ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { AuthenticationService } from '@services/user/authentication.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';

@Injectable({
  providedIn: 'root'
})
export class AuthGuard  {

  constructor(
    private authenticationService: AuthenticationService,
    private router: Router,
    private secureStore: SecureStoreService
  ) { }

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): Promise<boolean> | boolean {
    const isAuth: boolean = this.authenticationService.isAuthenticated();
    if (!isAuth) {
      if (route.routeConfig.path === 'second-login') {
        return this.secureStore.get('user-hash').then( hash => {
          if (!hash) { throw new Error; }
          return true;
        } ).catch( () => {
          this.router.navigate(['/login']);
          return false;
        } );
      }
      this.router.navigate(['/login']);
      return false;
    }
    return true;
  }
}
