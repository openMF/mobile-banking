/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** One encrypted file: AES-GCM with its own IV. */
export interface SealedFile {
  name: string;
  iv: Uint8Array;
  data: ArrayBuffer;
}

const DB = 'pending-identification';
const STORE = 'files';

/** A database of its own: the app storage is wiped at every sign-out. Only encrypted data goes in. */
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'name' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Replaces everything that was stored, all or nothing. */
export async function writeFiles(files: SealedFile[]): Promise<void> {
  await run('readwrite', store => {
    store.clear();
    files.forEach(file => store.put(file));
  });
}

export async function readFiles(): Promise<SealedFile[]> {
  return await run<SealedFile[]>('readonly', store => store.getAll()) ?? [];
}

export async function clearFiles(): Promise<void> {
  await run('readwrite', store => store.clear() as IDBRequest<undefined>);
}
