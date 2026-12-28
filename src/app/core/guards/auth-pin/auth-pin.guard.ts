/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { environment } from '@env';

@Injectable({
  providedIn: 'root'
})
export class AuthPinGuard  {

  constructor(
    private router: Router,
    private secureStore: SecureStoreService
  ) { }

  canActivate(): Observable<boolean | UrlTree> | Promise<boolean | UrlTree> | boolean | UrlTree { 

      if (environment.MOCK_LOGIN) {
        return true;
      }

      return this.secureStore.get('user-hash')
        .then(response => {
          if (response) {
            this.router.navigate(['/second-login', 'login']);
            return false;
          } 
          return true; 
        })
        .catch( () => true ); 
     
  }
  
}
