/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { checkModel } from './document-ocr.service';
import { OcrError } from './ocr-error';

describe('DocumentOcrService checkModel', () => {
  const respond = (body: BodyInit | null, status = 200) => spyOn(window, 'fetch').and.resolveTo(new Response(body, { status }));

  it('accepts the gzip model (served without the .gz extension)', async () => {
    respond(new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0]));
    await expectAsync(checkModel('/assets/models/tesseract/spa.traineddata')).toBeResolved();
  });

  it('accepts an uncompressed traineddata file', async () => {
    respond(new Uint8Array([0x17, 0, 0, 0, 1, 2]));
    await expectAsync(checkModel('/m')).toBeResolved();
  });

  it('fails fast with «model» when the file is missing', async () => {
    respond(null, 404);
    await expectAsync(checkModel('/m')).toBeRejectedWith(jasmine.objectContaining({ reason: 'model' }));
  });

  it('fails with «model» when a server answers an HTML page for the missing file', async () => {
    respond('<!DOCTYPE html><html></html>');
    const error = await checkModel('/m').catch(e => e);
    expect(error instanceof OcrError).toBeTrue();
    expect(error.reason).toBe('model');
  });

  it('fails with «model» when the request cannot be made', async () => {
    spyOn(window, 'fetch').and.rejectWith(new TypeError('offline'));
    await expectAsync(checkModel('/m')).toBeRejectedWith(jasmine.objectContaining({ reason: 'model' }));
  });
});
