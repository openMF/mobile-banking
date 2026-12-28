/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();
const PBKDF2_ITERATIONS = 100000;
const AES_KEY_SIZE = 256;
const GCM_IV_LENGTH = 12;
const SALT_LENGTH = 16;
/** Ciphertexts written by aesEncrypt start with this prefix: v2:base64(salt || iv || ciphertext). */
const V2_PREFIX = 'v2:';
/** Salt used by the previous format (no prefix). Kept ONLY to read data stored before v2. */
const LEGACY_FIXED_SALT = 'banca-movil-pbkdf2-salt-v1';

/**
 * Secure cryptographic utilities using the Web Crypto API (window.crypto.subtle).
 * Replaces crypto-js with standard, maintained browser APIs.
 *
 * - SHA-256 for password hashing
 *   AES-GCM with PBKDF2-derived keys for symmetric encryption
 *
 * All operations are asynchronous and return Promises.
 */
@Injectable({
  providedIn: 'root'
})
export class CryptoService {

  /**
   * SHA-256 hash of a string, returned as a lowercase hex string.
   * Replaces CryptoJS.SHA256(data).toString(CryptoJS.enc.Hex).
   */
  static async sha256(data: string): Promise<string> {
    const dataBuffer = ENCODER.encode(data);
    const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Derive an AES-GCM key from a passphrase using PBKDF2-SHA-256 (100,000 iterations).
   * Every new encryption uses its own random salt (stored with the ciphertext), so the same
   * passphrase never yields the same key across users or across encryptions.
   */
  private static async deriveKey(passphrase: string, salt: BufferSource): Promise<CryptoKey> {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      ENCODER.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: AES_KEY_SIZE },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Encrypt a plaintext string with AES-256-GCM using a passphrase-derived key.
   * Returns 'v2:' + base64(salt[16] || iv[12] || ciphertext), with a fresh random salt and IV.
   */
  static async aesEncrypt(plaintext: string, passphrase: string): Promise<string> {
    const data = ENCODER.encode(plaintext);
    const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
    const iv = crypto.getRandomValues(new Uint8Array(GCM_IV_LENGTH));
    const key = await this.deriveKey(passphrase, salt);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
    const combined = new Uint8Array(salt.length + iv.length + ciphertext.byteLength);
    combined.set(salt);
    combined.set(iv, salt.length);
    combined.set(new Uint8Array(ciphertext), salt.length + iv.length);
    return V2_PREFIX + uint8ArrayToBase64(combined);
  }

  /**
   * Decrypt a value produced by aesEncrypt.
   * - 'v2:' values carry their own random salt.
   * - Values without the prefix were written by the previous version (fixed salt, IV || ciphertext);
   *   they are still readable so existing installs keep working. Sign-in rewrites them as v2.
   */
  static async aesDecrypt(ciphertextB64: string, passphrase: string): Promise<string> {
    let salt: BufferSource;
    let payload: Uint8Array;
    if (ciphertextB64.startsWith(V2_PREFIX)) {
      const combined = base64ToUint8Array(ciphertextB64.slice(V2_PREFIX.length));
      if (combined.length <= SALT_LENGTH + GCM_IV_LENGTH) {
        throw new Error('Invalid ciphertext: too short');
      }
      salt = combined.slice(0, SALT_LENGTH);
      payload = combined.slice(SALT_LENGTH);
    } else {
      salt = ENCODER.encode(LEGACY_FIXED_SALT);
      payload = base64ToUint8Array(ciphertextB64);
    }
    if (payload.length <= GCM_IV_LENGTH) {
      throw new Error('Invalid ciphertext: too short for IV');
    }
    const iv = payload.slice(0, GCM_IV_LENGTH);
    const ciphertext = payload.slice(GCM_IV_LENGTH);
    const key = await this.deriveKey(passphrase, salt);
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    return DECODER.decode(decrypted);
  }
}

/**
 * Base64-encode a Uint8Array without relying on btoa with large arrays.
 */
function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Base64-decode a string into a Uint8Array.
 */
function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  return new Uint8Array(binary.length).map((_, i) => binary.charCodeAt(i));
}
