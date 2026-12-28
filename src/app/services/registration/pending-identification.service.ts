/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { ToastController } from '@ionic/angular/lazy';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { type LoginInfo } from '@globals/interfaces/login-info';
import { KycSessionService, type KycState } from '@services/kyc/kyc-session.service';
import { KycUploadService } from '@services/kyc/kyc-upload.service';
import { SecureStoreService } from '@services/secure-store/secure-store.service';
import { type CompanyDocumentKind, CompanyDocumentsService } from './company-documents.service';
import { type SealedFile, clearFiles, readFiles, writeFiles } from './pending-files.store';

/** Whose files are stored, since when, and the key that opens them (Android Keystore). */
export interface PendingIdentification {
  username: string;
  isCompany: boolean;
  createdAt: string;
  key: string;
}

export const PENDING_IDENTIFICATION_KEY = 'pending-identification';

/** The same life as the pending activation: after it the files are deleted. */
export const PENDING_IDENTIFICATION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const ID_FILE_WARNING = 'Your account was created, but we could not save your identification file. We will contact you to complete it.';

/** saved: everything is in the client file · incomplete: something was refused · retry: nothing could be sent. */
export type StoreOutcome = 'saved' | 'incomplete' | 'retry';

interface Manifest {
  state: KycState;
  videoType: string | null;
  documents: { kind: CompanyDocumentKind; fileName: string; type: string }[];
}

/**
 * Identification file (ID photos, selfie, video and company documents) of an account that is not active
 * yet. It is kept encrypted on the phone from the registration until it is stored in Fineract: right after
 * the activation, or at the first sign-in when the person chose «Activar después» or the app was closed.
 * Then, or after 7 days, it is deleted.
 */
@Injectable({ providedIn: 'root' })
export class PendingIdentificationService {
  private readonly secureStore = inject(SecureStoreService);

  private readonly kyc = inject(KycSessionService);

  private readonly kycUpload = inject(KycUploadService);

  private readonly companyDocs = inject(CompanyDocumentsService);

  private readonly toastCtrl = inject(ToastController);

  private readonly translate = inject(TranslateService);

  private sending = false;

  /** Keeps the captures of this registration. Without space it does nothing: they are still in memory. */
  async save(username: string, isCompany: boolean): Promise<boolean> {
    await this.remove();
    if (!username || !this.kyc.complete) {
      return false;
    }
    try {
      const { state } = this.kyc;
      const video = state.liveness?.video ?? null;
      const docs = isCompany ? this.companyDocs.items() : [];
      const manifest: Manifest = {
        state: { ...state, liveness: state.liveness && { ...state.liveness, video: null } },
        videoType: video?.type ?? null,
        documents: docs.map(({ kind, fileName, type }) => ({ kind, fileName, type })),
      };
      const raw = crypto.getRandomValues(new Uint8Array(32));
      const key = await importKey(raw);
      const parts: [string, ArrayBuffer | Uint8Array][] = [['manifest', new TextEncoder().encode(JSON.stringify(manifest))]];
      if (video) {
        parts.push(['video', await video.arrayBuffer()]);
      }
      for (const doc of docs) {
        parts.push([doc.kind, await doc.blob.arrayBuffer()]);
      }
      const sealed: SealedFile[] = [];
      for (const [name, data] of parts) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        sealed.push({ name, iv, data: await crypto.subtle.encrypt(params(iv, username, name), key, data as BufferSource) });
      }
      await writeFiles(sealed);
      await this.secureStore.set(PENDING_IDENTIFICATION_KEY, {
        username, isCompany, createdAt: new Date().toISOString(), key: btoa(String.fromCharCode(...raw)),
      } satisfies PendingIdentification);
      return true;
    } catch {
      await this.remove();
      return false;
    }
  }

  /** Files waiting for this user; expired ones are deleted. Also called when the app starts. */
  async find(username?: string, now = Date.now()): Promise<PendingIdentification | null> {
    const value = await this.secureStore.get<PendingIdentification>(PENDING_IDENTIFICATION_KEY).catch(() => null);
    const age = now - Date.parse(value?.createdAt ?? '');
    if (!value?.key || !(age >= 0 && age < PENDING_IDENTIFICATION_MAX_AGE_MS)) {
      await this.remove();
      return null;
    }
    return username && value.username !== username ? null : value;
  }

  /** Without the key the files cannot be opened, so the key goes first. */
  async remove(): Promise<void> {
    await this.secureStore.remove(PENDING_IDENTIFICATION_KEY).catch(() => undefined);
    await clearFiles().catch(() => undefined);
  }

  /** Stores the captures in memory in the client file of the user. */
  async upload(clientId: number, authKey: string, isCompany: boolean): Promise<StoreOutcome> {
    // A company's selfie is its legal representative's: not used as the client picture.
    const result = await this.kycUpload.uploadAll(clientId, authKey, undefined, { profilePicture: !isCompany });
    if (result.unsupported) {
      return 'incomplete';
    }
    if (!result.stored.length) {
      return 'retry';
    }
    let ok = !result.failed.length;
    const docs = this.companyDocs.items();
    if (docs.length) {
      const extra = await this.kycUpload.uploadDocuments(clientId, authKey,
        docs.map(d => ({ type: d.kind, blob: d.blob, fileName: d.fileName })));
      ok = ok && !extra.unsupported && !extra.failed.length;
    }
    const selfie = this.kyc.state.liveness?.selfie;
    if (selfie && !isCompany) {
      await this.secureStore.set('image-profile', selfie).catch(() => undefined);
    }
    return ok ? 'saved' : 'incomplete';
  }

  /** After a sign-in: sends the files that were waiting for this user, in the background. */
  async sendAfterSignIn(): Promise<void> {
    if (this.sending) {
      return;
    }
    this.sending = true;
    try {
      const login = await this.secureStore.get<LoginInfo>('login-info').catch(() => null);
      const token = await this.secureStore.get<string>('token').catch(() => null);
      const clientId = login?.clients?.[0];
      if (!login?.username || !clientId || !token) {
        return;
      }
      const pending = await this.find(login.username);
      if (!pending) {
        return;
      }
      if (!await this.restore(pending)) {
        await this.remove();
        await this.toast(ID_FILE_WARNING);
        return;
      }
      const outcome = await this.upload(clientId, token, pending.isCompany);
      if (outcome === 'retry') {
        return; // no connection: the next sign-in tries again
      }
      await this.remove();
      await this.toast(outcome === 'saved' ? 'We saved your identification file.' : ID_FILE_WARNING);
    } catch {
      // The files stay for the next sign-in.
    } finally {
      this.kyc.reset();
      this.companyDocs.reset();
      this.sending = false;
    }
  }

  /** Opens the stored files into memory; false when they cannot be read. */
  private async restore(pending: PendingIdentification): Promise<boolean> {
    try {
      const key = await importKey(Uint8Array.from(atob(pending.key), c => c.charCodeAt(0)));
      const files = new Map<string, ArrayBuffer>();
      for (const file of await readFiles()) {
        files.set(file.name, await crypto.subtle.decrypt(params(file.iv, pending.username, file.name), key, file.data));
      }
      const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest'))) as Manifest;
      const { state } = manifest;
      const video = files.get('video');
      this.kyc.restore({
        ...state,
        liveness: state.liveness && { ...state.liveness, video: video ? new Blob([video], { type: manifest.videoType ?? '' }) : null },
      });
      this.companyDocs.reset();
      for (const doc of manifest.documents) {
        this.companyDocs.set(doc.kind, new Blob([files.get(doc.kind) as ArrayBuffer], { type: doc.type }), doc.fileName);
      }
      return true;
    } catch {
      return false;
    }
  }

  private async toast(key: string): Promise<void> {
    const message = await firstValueFrom(this.translate.get(key)) as string;
    const toast = await this.toastCtrl.create({ message, duration: 6000, position: 'top' });
    await toast.present();
  }
}

function importKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** The user and the name of the file are part of the seal: a file cannot be opened as another one. */
function params(iv: Uint8Array, username: string, name: string): AesGcmParams {
  return { name: 'AES-GCM', iv: iv as BufferSource, additionalData: new TextEncoder().encode(`${username}:${name}`) };
}
