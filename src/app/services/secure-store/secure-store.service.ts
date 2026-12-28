/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';

/** Dynamic keys (TOTP) of this phone by username. Kept on every sign-out: they work without a session. */
export const DYNAMIC_KEYS = 'dynamic-keys';

/**
 * Keys that contain sensitive data and must be stored in secure storage.
 * These keys are migrated from Ionic Storage to SecureStorage on first run.
 */
export const SENSITIVE_KEYS = [
  'token',
  'refreshToken',
  'login-info',
  'totpSecret', // old Banbi soft token: no longer written, still deleted on sign-out
  DYNAMIC_KEYS,
  'user-hash',
  'personal-info',
  'registration',
  'image-profile',
  'username',
  'last-client'
] as const;

type SensitiveKey = typeof SENSITIVE_KEYS[number];

/** Non-sensitive Ionic Storage flag recording that the first migration ran. */
export const SECURE_MIGRATION_FLAG = 'secure-storage-migrated-v1';

/**
 * SecureStoreService wraps @capnative/capacitor-secure-storage for native platforms
 * and provides an in-memory Map fallback for the web (ionic serve / browser).
 *
 * On native: values are encrypted with Android Keystore (alias: capacitor-secure-storage-key)
 *            and stored in SharedPreferences (capacitor_secure_storage).
 * On web:   values are kept in a Map that does NOT survive reload — acceptable for dev.
 *
 * The plugin intentionally rejects every call on the web with UNAVAILABLE, so we never
 * fall back to Ionic Storage or localStorage for sensitive data.
 */
@Injectable({
  providedIn: 'root'
})
export class SecureStoreService {
  private readonly webStore = new Map<string, string>();

  /**
   * Stores a value. Accepts objects, strings, null, undefined.
   * Values are JSON-serialized before storage.
   */
  async set(key: string, value: any): Promise<void> {
    const serialized = JSON.stringify(value);
    if (Capacitor.isNativePlatform()) {
      const { SecureStorage } = await import('@capnative/capacitor-secure-storage');
      await SecureStorage.set({ key, value: serialized });
    } else {
      this.webStore.set(key, serialized);
    }
  }

  /**
   * Retrieves a value and parses it as JSON.
   * Returns null if the key doesn't exist or on decryption failure.
   */
  async get<T>(key: string): Promise<T | null> {
    if (Capacitor.isNativePlatform()) {
      try {
        const { SecureStorage } = await import('@capnative/capacitor-secure-storage');
        const result = await SecureStorage.get({ key });
        if (result?.value) {
          return JSON.parse(result.value) as T;
        }
        return null;
      } catch (error: any) {
        // KEYSTORE_ERROR / DECRYPTION_ERROR: the Keystore key is gone (e.g. after device restore).
        // Remove the corrupted entry so the user can simply sign in again.
        if (error?.code === 'KEYSTORE_ERROR' || error?.code === 'DECRYPTION_ERROR') {
          await this.remove(key);
        }
        return null;
      }
    } else {
      const serialized = this.webStore.get(key);
      if (serialized) {
        return JSON.parse(serialized) as T;
      }
      return null;
    }
  }

  /**
   * Removes a single key.
   */
  async remove(key: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      const { SecureStorage } = await import('@capnative/capacitor-secure-storage');
      await SecureStorage.remove({ key });
    } else {
      this.webStore.delete(key);
    }
  }

  /**
   * Clears all SENSITIVE_KEYS except those listed in `keep`.
   * Used during logout to preserve user-hash, last-client, username across sessions.
   */
  async clear(keep: string[] = []): Promise<void> {
    const keepSet = new Set(keep);
    for (const key of SENSITIVE_KEYS) {
      if (!keepSet.has(key)) {
        await this.remove(key);
      }
    }
  }

  /**
   * Checks if a key exists (native only; web always returns false for missing keys).
   */
  async has(key: string): Promise<boolean> {
    if (Capacitor.isNativePlatform()) {
      try {
        const { SecureStorage } = await import('@capnative/capacitor-secure-storage');
        const result = await SecureStorage.get({ key });
        return !!result?.value;
      } catch {
        return false;
      }
    } else {
      return this.webStore.has(key);
    }
  }

  /**
   * One-time migration from Ionic Storage to SecureStorage.
   * Called on app start after Ionic Storage is ready.
   * For each SENSITIVE_KEYS entry:
   *   - if Ionic Storage has it, copy to SecureStoreService
   *   - verify the read-back
   *   - then remove from Ionic Storage
   * Runs on every start and sets the informational flag 'secure-storage-migrated-v1'.
   */
  async migrateFromIonicStorage(ionicStorage: any): Promise<void> {
    // Runs on EVERY start (cheap: one read per key). Any sensitive key found in Ionic Storage is
    // moved to secure storage (unless secure storage already has a value) and the plaintext copy
    // is deleted. This also cleans up copies left by earlier builds, so a regression can't persist.
    for (const key of SENSITIVE_KEYS) {
      try {
        const value = await ionicStorage.get(key);
        if (value === null || value === undefined) {
          continue;
        }
        const existing = await this.get(key);
        if (existing === null) {
          await this.set(key, value);
          // Verify the read-back before deleting the plaintext copy.
          if (await this.get(key) === null) {
            continue;
          }
        }
        await ionicStorage.remove(key);
      } catch (error) {
        // Leave the key in Ionic Storage; the next start retries.
        console.warn(`SecureStore migration failed for key: ${key}`);
      }
    }

    await ionicStorage.set(SECURE_MIGRATION_FLAG, true);
  }
}