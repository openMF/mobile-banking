/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';

/** Company documents of «Empresas» (plugin KycDocumentType). */
export type CompanyDocumentKind = 'INCORPORATION_DEED' | 'PROOF_OF_ADDRESS';

export interface CompanyDocument {
  kind: CompanyDocumentKind;
  blob: Blob;
  fileName: string;
  size: number;
  type: string;
}

export type CompanyDocumentError = 'type' | 'size' | 'empty';

/** Accepted files and limits (the same the plugin enforces for these types). */
export const COMPANY_DOCUMENT_RULES: Record<CompanyDocumentKind, { types: string[]; maxBytes: number }> = {
  INCORPORATION_DEED: { types: ['application/pdf', 'image/jpeg', 'image/png'], maxBytes: 20 * 1024 * 1024 },
  PROOF_OF_ADDRESS: { types: ['application/pdf', 'image/jpeg', 'image/png'], maxBytes: 10 * 1024 * 1024 },
};

export const COMPANY_DOCUMENT_KINDS: CompanyDocumentKind[] = ['INCORPORATION_DEED', 'PROOF_OF_ADDRESS'];

/**
 * Documents chosen during a company registration (acta constitutiva, comprobante de domicilio). In memory
 * only: they are stored as Fineract client documents after the activation, with the identity check
 * (PendingIdentificationService keeps an encrypted copy until then).
 */
@Injectable({ providedIn: 'root' })
export class CompanyDocumentsService {
  private readonly docs = new Map<CompanyDocumentKind, CompanyDocument>();

  get(kind: CompanyDocumentKind): CompanyDocument | null {
    return this.docs.get(kind) ?? null;
  }

  /** Every required document is present. */
  get complete(): boolean {
    return COMPANY_DOCUMENT_KINDS.every(k => this.docs.has(k));
  }

  /** Checks and keeps a chosen file; returns the reason when it is not accepted. */
  set(kind: CompanyDocumentKind, file: File | Blob, fileName = (file as File).name ?? 'document'): CompanyDocumentError | null {
    const rule = COMPANY_DOCUMENT_RULES[kind];
    const type = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
    if (!file.size) {
      return 'empty';
    }
    if (!rule.types.includes(type)) {
      return 'type';
    }
    if (file.size > rule.maxBytes) {
      return 'size';
    }
    this.docs.set(kind, { kind, blob: file, fileName, size: file.size, type });
    return null;
  }

  remove(kind: CompanyDocumentKind): void {
    this.docs.delete(kind);
  }

  /** Documents in upload order. */
  items(): CompanyDocument[] {
    return COMPANY_DOCUMENT_KINDS.map(k => this.docs.get(k)).filter((d): d is CompanyDocument => !!d);
  }

  reset(): void {
    this.docs.clear();
  }
}
