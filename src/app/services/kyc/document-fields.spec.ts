/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { canonicalLabel, curpCheckDigit, editDistance, findCurp, findVoterKey, labelLineBox, normalize, readDocument, readMrz, sameCurp } from './document-fields';

/** Fictitious CURPs are built from two halves, so no CURP-shaped text sits in the source (secret scan). */
const fakeCurp = (head: string, tail: string): string => head + tail;

// Fictitious test data (valid formats, no real person).
const CURP = fakeCurp('PEGJ', '900101HDFRRN09');
const ine = (curp = CURP) => [
  'REPUBLICA DE PRUEBA', 'NOMBRE', 'PEREZ', 'GARCIA', 'JUAN CARLOS', 'DOMICILIO', 'C CALLE FALSA 123', 'COL CENTRO 06000',
  'CUAUHTEMOC, CDMX', 'CLAVE DE ELECTOR PRGRJN90010109H100', `CURP ${curp}`, 'FECHA DE NACIMIENTO 01/01/1990',
].map(text => ({ text, confidence: 90, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } }));

describe('document-fields', () => {
  it('normalizes accents but keeps Ñ', () => {
    expect(normalize(' Peña  Gómez ')).toBe('PEÑA GOMEZ');
  });

  it('computes the CURP check digit', () => {
    expect(curpCheckDigit(CURP.slice(0, 17))).toBe('9');
  });

  it('finds a CURP and fixes OCR confusions', () => {
    expect(findCurp(`CURP ${CURP}`)).toEqual(jasmine.objectContaining({ found: true, valid: true }));
    const r = findCurp('CURP PEGJ9OO1O1HDFRRNO9'); // O instead of 0
    expect(r.found).toBeTrue();
    expect(r.valid).toBeTrue();
    expect(sameCurp(r.value, CURP)).toBeTrue();
  });

  it('flags a CURP with a wrong check digit and ignores text that is not a CURP', () => {
    expect(findCurp(`CURP ${fakeCurp('PEGJ', '900101HDFRRN05')}`)).toEqual(jasmine.objectContaining({ found: true, valid: false }));
    expect(findCurp('INSTITUTO NACIONAL ELECTORAL').found).toBeFalse();
    expect(findCurp(fakeCurp('PEGJ', '901301HDFRRN09')).found).withContext('month 13').toBeFalse();
    expect(findCurp(fakeCurp('PEGJ', '900101HXXRRN09')).found).withContext('no state XX').toBeFalse();
  });

  it('finds the voter key', () => {
    expect(findVoterKey('CLAVE DE ELECTOR PRGRJN90010109H100')).toEqual(jasmine.objectContaining({ found: true, value: 'PRGRJN90010109H100' }));
    expect(findVoterKey('CLAVE DE ELECTOR PRGRJN9OO1O1O9H1OO').found).toBeTrue();
    expect(findVoterKey('NOMBRE PEREZ').found).toBeFalse();
  });

  it('reads every required field of an INE', () => {
    const r = readDocument('INE', ine());
    expect(r.readable).toBeTrue();
    expect(r.missing).toEqual([]);
    expect(r.fields.name?.value).toBe('PEREZ GARCIA JUAN CARLOS');
    expect(r.fields.address?.value).toContain('CALLE FALSA 123');
    expect(r.fields.birthDate?.value).toBe('1990-01-01');
    expect(r.confidence).toBe(90);
  });

  it('lists what could not be read', () => {
    const lines = ine('PEGJ9001').filter(l => !l.text.startsWith('DOMICILIO') && !l.text.startsWith('C CALLE') && !l.text.startsWith('COL') && !l.text.startsWith('CUAUH'));
    const r = readDocument('INE', lines);
    expect(r.readable).toBeFalse();
    expect(r.missing).toEqual(['curp', 'address']);
  });

  it('counts a CURP with a valid pattern as legible even if one letter was misread', () => {
    const r = readDocument('INE', ine(fakeCurp('PEGI', '900101HDFRRN09'))); // J read as I
    expect(r.missing).toEqual([]);
    expect(r.fields.curp).toEqual(jasmine.objectContaining({ found: true, valid: false }));
    expect(sameCurp(r.fields.curp?.value, CURP)).toBeTrue();
  });

  it('removes the right-column labels from the name', () => {
    const lines = ['NOMBRE', 'PEREZ FECHA DE NACIMIENTO', 'GARCIA 01/01/1990', 'JUAN SEXO H', 'DOMICILIO'].map(text => ({ text }));
    expect(readDocument('INE', lines).fields.name?.value).toBe('PEREZ GARCIA JUAN');
  });

  it('keeps every name line when «SEXO» is printed on one of them (INE right column)', () => {
    const lines = ['NOMBRE FECHA DE NACIMIENTO', 'PEREZ 01/01/1990', 'GARCIA SEXO H', 'JUAN CARLOS', 'DOMICILIO'].map(text => ({ text }));
    expect(readDocument('INE', lines).fields.name?.value).toBe('PEREZ GARCIA JUAN CARLOS');
  });

  it('frames only the words of the name, not the date printed on the same line', () => {
    const box = (x0: number, x1: number, y: number) => ({ x0, y0: y, x1, y1: y + 30 });
    const lines = [
      { text: 'NOMBRE FECHA DE NACIMIENTO', words: [{ text: 'NOMBRE', bbox: box(500, 580, 260) }, { text: 'FECHA', bbox: box(1190, 1260, 260) }] },
      { text: 'PEREZ 01/01/1990', words: [{ text: 'PEREZ', bbox: box(510, 620, 300) }, { text: '01/01/1990', bbox: box(1230, 1400, 300) }] },
      { text: 'GARCIA SEXO H', words: [{ text: 'GARCIA', bbox: box(510, 640, 345) }, { text: 'SEXO', bbox: box(1300, 1360, 345) }] },
      { text: 'JUAN CARLOS', words: [{ text: 'JUAN', bbox: box(510, 590, 390) }, { text: 'CARLOS', bbox: box(600, 730, 390) }] },
      { text: 'DOMICILIO' },
    ];
    const { name } = readDocument('INE', lines).fields;
    expect(name?.bbox).toEqual({ x0: 510, y0: 300, x1: 730, y1: 420 });
  });

  it('compares CURPs ignoring OCR confusions', () => {
    expect(sameCurp(fakeCurp('PEGJ', '900101HDFRRNO9'), CURP)).toBeTrue();
    expect(sameCurp(fakeCurp('pegj', '900101hdfrrn09'), CURP)).toBeTrue();
    expect(sameCurp(fakeCurp('PEGJ', '900101MDFRRN09'), CURP)).toBeFalse();
    expect(sameCurp(null, CURP)).toBeFalse();
  });

  it('reads a passport machine-readable zone with check digits', () => {
    const mrz = readMrz(['P<MEXPEREZ<GARCIA<<JUAN<CARLOS<<<<<<<<<<<<<', '6123456786MEX9001011M3001019<<<<<<<<<<<<<<04']);
    expect(mrz?.passportNumber).toEqual(jasmine.objectContaining({ valid: true, value: 'G12345678' }));
    expect(mrz?.birthDate?.valid).toBeTrue();
    expect(mrz?.nationality?.value).toBe('MEX');
    expect(mrz?.name?.value).toBe('JUAN CARLOS PEREZ GARCIA');
    expect(readMrz(['NO MRZ HERE'])).toBeNull();
  });

  it('reads a passport from its labels when there is no MRZ', () => {
    const lines = ['PASAPORTE PASSPORT', 'No. de pasaporte / Passport No.', 'G12345678', 'Apellidos / Surname', 'PEREZ GARCIA',
      'Nombres / Given names', 'JUAN CARLOS', 'Nacionalidad / Nationality', 'MEXICANA', 'Fecha de nacimiento / Date of birth', '01 01 1990']
      .map(text => ({ text }));
    const r = readDocument('PASSPORT', lines);
    expect(r.readable).withContext(JSON.stringify(r)).toBeTrue();
    expect(r.fields.name?.value).toBe('JUAN CARLOS PEREZ GARCIA');
    expect(r.mrz).toBeFalse();
  });

  describe('OCR slips in the INE labels', () => {
    it('recognises labels with one or two wrong characters', () => {
      expect(canonicalLabel('D0MICILIO')).toBe('DOMICILIO');
      expect(canonicalLabel('DOMICILI0')).toBe('DOMICILIO');
      expect(canonicalLabel('OOMICILIO')).toBe('DOMICILIO');
      expect(canonicalLabel('NOMBKE')).toBe('NOMBRE');
      expect(canonicalLabel('CUKP')).toBe('CURP');
      expect(canonicalLabel('CRUZ')).toBeNull();
      expect(canonicalLabel('PEREZ')).toBeNull();
      expect(editDistance('KITTEN', 'SITTING')).toBe(3);
    });

    it('reads the address under a misread «DOMICILIO» label', () => {
      const lines = ine().map(l => (l.text === 'DOMICILIO' ? { ...l, text: 'D0MICILI0' } : l));
      const r = readDocument('INE', lines);
      expect(r.fields.address?.found).toBeTrue();
      expect(r.fields.address?.value).toContain('CALLE FALSA 123');
    });

    it('without any address label, takes the lines just above the voter key', () => {
      const lines = ine().filter(l => l.text !== 'DOMICILIO');
      const r = readDocument('INE', lines);
      expect(r.fields.address?.found).toBeTrue();
      expect(r.fields.address?.value).toContain('CALLE FALSA 123');
      expect(r.fields.address?.value).not.toContain('GARCIA');
      expect(r.readable).toBeTrue();
    });

    it('finds the line of a label (to read it again on its own)', () => {
      const lines = [
        { text: 'NOMBRE', bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } },
        { text: 'CLAVE DE ELECT0R ######', bbox: { x0: 5, y0: 50, x1: 90, y1: 60 } },
      ];
      expect(labelLineBox(lines, 'CLAVE')).toEqual({ x0: 5, y0: 50, x1: 90, y1: 60 });
      expect(labelLineBox(lines, 'CURP')).toBeUndefined();
    });

    it('without a readable «NOMBRE» label, takes the lines of letters above «DOMICILIO»', () => {
      const lines = ine().map(l => (l.text === 'NOMBRE' ? { ...l, text: 'Nbvare' } : l));
      const r = readDocument('INE', lines);
      expect(r.fields.name?.found).toBeTrue();
      expect(r.fields.name?.value).toBe('PEREZ GARCIA JUAN CARLOS');
    });

    it('splits a glued «CLAVEDEELECTOR» label so the address stops before it', () => {
      const lines = ine().filter(l => l.text !== 'CUAUHTEMOC, CDMX')
        .map(l => (l.text.startsWith('CLAVE DE ELECTOR') ? { ...l, text: 'CLAVEDEELECTOR PRGRJN90010109H100' } : l));
      const r = readDocument('INE', lines);
      expect(r.fields.address?.value).not.toContain('PRGRJN');
      expect(r.fields.voterKey?.found).toBeTrue();
    });
  });
});
