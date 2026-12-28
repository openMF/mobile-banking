/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Storage } from '@ionic/storage-angular';
import { ENDPOINTS } from '@globals/endpoints';
import { OfficeService } from './office.service';
import type { BranchesProgress } from './office.service';

// Zócalo (CDMX) as the device position.
const ME = { lat: 19.4326, lng: -99.1332 };
const KEY = 'office-geolocation-v1';

/** In-memory stand-in for Ionic Storage. */
class FakeStorage {
  data: Record<string, unknown> = {};

  get(key: string) {
    return Promise.resolve(this.data[key]);
  }

  set(key: string, value: unknown) {
    this.data[key] = JSON.parse(JSON.stringify(value));
    return Promise.resolve(value);
  }
}

/** Lets the Promise-based start (list + device cache) run before expecting requests. */
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('OfficeService', () => {
  let service: OfficeService;
  let http: HttpTestingController;
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: Storage, useValue: storage }]
    });
    service = TestBed.inject(OfficeService);
    http = TestBed.inject(HttpTestingController);
    // These cases cover the list flow, used when the server has no /nearest (older plugin, 404).
    (service as unknown as { nearestUnavailable: boolean }).nearestUnavailable = true;
  });

  afterEach(() => http.verify());

  it('first load: list + ONLY /{id}/geolocation (never /address); results arrive progressively, closest first', async () => {
    const seen: BranchesProgress[] = [];
    service.nearbyBranches(ME.lat, ME.lng).subscribe(p => seen.push(p));

    http.expectOne(ENDPOINTS.selfOffices).flush([
      { id: 1, name: 'Oficina Matriz' },
      { id: 2, name: 'Sucursal Monterrey' },
      { id: 3, name: 'Sucursal Coyoacán' }
    ]);
    await tick();

    http.expectNone(r => r.url.endsWith('/address'));
    expect(seen[0]).toEqual(jasmine.objectContaining({ done: 0, total: 3, complete: false }));

    http.expectOne(`${ENDPOINTS.selfOffices}/2/geolocation`).flush({ latitude: 25.6866, longitude: -100.3161 });
    expect(seen[seen.length - 1].branches.map(b => b.name)).toEqual(['Sucursal Monterrey']); // usable already

    http.expectOne(`${ENDPOINTS.selfOffices}/3/geolocation`).flush({ latitude: '19.3467', longitude: '-99.1617', addressLine1: 'Av. Universidad 1' });
    http.expectOne(`${ENDPOINTS.selfOffices}/1/geolocation`).flush('', { status: 404, statusText: 'Not Found' });

    const last = seen[seen.length - 1];
    expect(last.complete).toBeTrue();
    expect(last.branches.map(b => b.name)).toEqual(['Sucursal Coyoacán', 'Sucursal Monterrey']);
    expect(last.branches[0].address).toBe('Av. Universidad 1');
    expect(last.branches[0].distanceKm).toBeGreaterThan(9);
    expect(last.branches[0].distanceKm).toBeLessThan(11);
  });

  it('second visit: coordinates come from the device; only the list is requested', async () => {
    const now = Date.now();
    storage.data[KEY] = {
      2: { at: now, point: { address: '', lat: 25.6866, lng: -100.3161 } },
      3: { at: now, point: { address: '', lat: 19.3467, lng: -99.1617 } },
      1: { at: now, point: null } // no coordinates: not asked again
    };
    let last: BranchesProgress;
    service.nearbyBranches(ME.lat, ME.lng).subscribe(p => (last = p));
    http.expectOne(ENDPOINTS.selfOffices).flush([{ id: 1, name: 'Matriz' }, { id: 2, name: 'Monterrey' }, { id: 3, name: 'Coyoacán' }]);
    await tick();

    http.expectNone(r => r.url.includes('/geolocation'));
    expect(last.complete).toBeTrue();
    expect(last.branches.map(b => b.name)).toEqual(['Coyoacán', 'Monterrey']);
  });

  it('only new or expired offices are asked; the cache drops offices no longer listed', async () => {
    const old = Date.now() - 8 * 24 * 60 * 60 * 1000; // older than 7 days
    storage.data[KEY] = {
      2: { at: Date.now(), point: { address: '', lat: 25.6866, lng: -100.3161 } },
      3: { at: old, point: { address: '', lat: 19.3467, lng: -99.1617 } },
      99: { at: Date.now(), point: { address: '', lat: 20, lng: -100 } } // closed office
    };
    service.nearbyBranches(ME.lat, ME.lng).subscribe();
    http.expectOne(ENDPOINTS.selfOffices).flush([{ id: 2, name: 'Monterrey' }, { id: 3, name: 'Coyoacán' }, { id: 4, name: 'Nueva' }]);
    await tick();

    http.expectNone(`${ENDPOINTS.selfOffices}/2/geolocation`);
    http.expectOne(`${ENDPOINTS.selfOffices}/3/geolocation`).flush({ latitude: 19.3467, longitude: -99.1617 });
    http.expectOne(`${ENDPOINTS.selfOffices}/4/geolocation`).flush({ latitude: 19.5, longitude: -99.2 });
    await tick();

    expect(Object.keys(storage.data[KEY] as object).sort()).toEqual(['2', '3', '4']);
  });

  it('a network error on one office is not cached (asked again next time); a 404 is cached as "no coordinates"', async () => {
    service.nearbyBranches(ME.lat, ME.lng).subscribe();
    http.expectOne(ENDPOINTS.selfOffices).flush([{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);
    await tick();
    http.expectOne(`${ENDPOINTS.selfOffices}/1/geolocation`).error(new ProgressEvent('error'));
    http.expectOne(`${ENDPOINTS.selfOffices}/2/geolocation`).flush('', { status: 404, statusText: 'Not Found' });
    await tick();

    const saved = storage.data[KEY] as Record<string, unknown>;
    expect(saved['1']).toBeUndefined();
    expect(saved['2']).toEqual(jasmine.objectContaining({ point: null }));
  });

  it('offices that already carry coordinates in the list need no extra request', async () => {
    let last: BranchesProgress;
    service.nearbyBranches(ME.lat, ME.lng).subscribe(p => (last = p));
    http.expectOne(ENDPOINTS.selfOffices).flush([{ id: 7, name: 'Con coordenadas', latitude: 19.4, longitude: -99.1 }]);
    await tick();
    http.expectNone(r => r.url.includes('/geolocation'));
    expect(last.complete).toBeTrue();
    expect(last.branches.length).toBe(1);
  });

  it('an error on the list reaches the page; clearCache asks the list again', async () => {
    let failed = false;
    service.nearbyBranches(ME.lat, ME.lng).subscribe({ error: () => (failed = true) });
    http.expectOne(ENDPOINTS.selfOffices).flush('boom', { status: 500, statusText: 'Server Error' });
    await tick();
    expect(failed).toBeTrue();

    service.clearCache();
    service.nearbyBranches(ME.lat, ME.lng).subscribe();
    http.expectOne(ENDPOINTS.selfOffices).flush([]);
    await tick();
  });

  it('getNearbyBranches: final list only', async () => {
    let result = null;
    service.getNearbyBranches(ME.lat, ME.lng).subscribe(r => (result = r));
    http.expectOne(ENDPOINTS.selfOffices).flush([{ id: 7, name: 'X', latitude: 19.4, longitude: -99.1 }]);
    await tick();
    expect(result.length).toBe(1);
  });

  it('without a device position: no distances', () => {
    const branches = OfficeService.toBranches([{ officeId: 9, name: 'X', address: '', lat: 19, lng: -99 }], NaN, NaN);
    expect(branches[0].distanceKm).toBeNull();
  });
});

describe('OfficeService (lectura defensiva de campos)', () => {
  it('asList: arreglo, pageItems o content', () => {
    expect(OfficeService.asList([{ id: 1 }]).length).toBe(1);
    expect(OfficeService.asList({ pageItems: [{ id: 1 }, { id: 2 }] }).length).toBe(2);
    expect(OfficeService.asList({ content: [{ id: 1 }] }).length).toBe(1);
    expect(OfficeService.asList(null)).toEqual([]);
  });

  it('coordinates: latitude/longitude, lat/lng, lon, anidado y en arreglo', () => {
    expect(OfficeService.coordinates({ latitude: 19.4, longitude: -99.1 })).toEqual({ lat: 19.4, lng: -99.1 });
    expect(OfficeService.coordinates({ lat: '19.4', lng: '-99.1' })).toEqual({ lat: 19.4, lng: -99.1 });
    expect(OfficeService.coordinates({ lat: 19.4, lon: -99.1 })).toEqual({ lat: 19.4, lng: -99.1 });
    expect(OfficeService.coordinates({ geolocation: { latitude: 19.4, longitude: -99.1 } })).toEqual({ lat: 19.4, lng: -99.1 });
    expect(OfficeService.coordinates([{}, { latitude: 19.4, longitude: -99.1 }])).toEqual({ lat: 19.4, lng: -99.1 });
    expect(OfficeService.coordinates({ latitude: null, lat: 19.4, lng: -99.1 })).toEqual({ lat: 19.4, lng: -99.1 });
  });

  it('coordinates: descarta vacíos, 0,0 y fuera de rango', () => {
    expect(OfficeService.coordinates({ latitude: '', longitude: '-99.1' })).toBeNull();
    expect(OfficeService.coordinates({ latitude: 0, longitude: 0 })).toBeNull();
    expect(OfficeService.coordinates({ latitude: 95, longitude: -99 })).toBeNull();
    expect(OfficeService.coordinates(null)).toBeNull();
  });

  it('addressText: une los campos con texto y sin repetir', () => {
    expect(OfficeService.addressText([{ addressLine1: 'Calle 1', city: 'Toluca', townVillage: 'Toluca', postalCode: 50000 }]))
      .toBe('Calle 1, Toluca, 50000');
    expect(OfficeService.addressText({})).toBe('');
  });

  it('distanceKm: CDMX → Monterrey ≈ 705 km', () => {
    const km = OfficeService.distanceKm(19.4326, -99.1332, 25.6866, -100.3161);
    expect(km).toBeGreaterThan(690);
    expect(km).toBeLessThan(720);
  });
});


describe('OfficeService: detalles de la tarjeta (respuestas reales de producción)', () => {
  /** GET /self/offices/312/services */
  const SERVICES = [
    { serviceId: 841, serviceName: 'Sucursal Telegráfica (ST) - 9003 SAN PEDRO EJEMPLO', serviceExternalId: 'CPO-TIPO', serviceWorkingHours: null },
    { serviceId: 844, serviceName: 'Horario de oficina', serviceExternalId: 'CPO-HORARIO-OFICINA', serviceWorkingHours: 'LUN-VIE 08:00-15:30; SÁB 09:00-13:00' },
    { serviceId: 849, serviceName: 'Atención al público', serviceExternalId: 'CPO-HORARIO-PUBLICO', serviceWorkingHours: 'LUN-VIE 08:00-15:00; SÁB 09:00-12:45' }
  ];
  /** GET /self/offices/5/address */
  const ADDRESS = [{
    officeAddressId: 4, officeId: 5, isActive: true, street: 'CALLE EJEMPLO', addressLine1: 'NÚM. EXT. 231',
    addressLine2: 'ENTRE GRAL. IGNACIO ZARAGOZA Y 16 DE SEPTIEMBRE', addressLine3: 'CLAVE INEGI 010010001 - SEMI METRÓPOLI',
    townVillage: 'ZONA CENTRO', city: 'AGUASCALIENTES', countyDistrict: 'AGUASCALIENTES', postalCode: '20000', latitude: null, longitude: null
  }];

  it('toDetails: tipo, horarios, servicios y dirección', () => {
    expect(OfficeService.toDetails(SERVICES, ADDRESS)).toEqual({
      kind: 'Sucursal Telegráfica (ST)',
      publicHours: 'LUN-VIE 08:00-15:00; SÁB 09:00-12:45',
      officeHours: 'LUN-VIE 08:00-15:30; SÁB 09:00-13:00',
      services: [],
      address: 'Calle Ejemplo Núm. Ext. 231, Zona Centro, Aguascalientes, C.P. 20000',
      reference: 'Entre Gral. Ignacio Zaragoza y 16 de Septiembre'
    });
  });

  it('toDetails: otros servicios como chips (sin el sufijo de la oficina); /address 204 -> sin dirección', () => {
    const d = OfficeService.toDetails([...SERVICES, { serviceName: 'Pago de remesas - 9003 SAN PEDRO EJEMPLO', serviceExternalId: 'CPO-REMESAS' }], null);
    expect(d.services).toEqual(['Pago de remesas']);
    expect(d.address).toBe('');
  });

  it('displayName y region', () => {
    expect(OfficeService.displayName('9030 COL. LINDAVISTA')).toEqual({ code: '9030', title: 'Col. Lindavista' });
    expect(OfficeService.displayName('9003 SAN PEDRO EJEMPLO')).toEqual({ code: '9003', title: 'San Pedro Ejemplo' });
    expect(OfficeService.displayName('Oficina Matriz')).toEqual({ code: '', title: 'Oficina Matriz' });
    expect(OfficeService.region({ parentName: 'Entidad 09 - Ciudad de México' })).toBe('Ciudad de México');
  });
});

describe('OfficeService.getDetails', () => {
  let service: OfficeService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: Storage, useValue: new FakeStorage() }]
    });
    service = TestBed.inject(OfficeService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('pide /services y /address una sola vez por oficina; 204 en /address no es error', async () => {
    const first = service.getDetails(312);
    const again = service.getDetails(312);
    await tick();
    http.expectOne(`${ENDPOINTS.selfOffices}/312/services`).flush([
      { serviceName: 'Atención al público', serviceExternalId: 'CPO-HORARIO-PUBLICO', serviceWorkingHours: 'LUN-VIE 08:00-15:00' }
    ]);
    http.expectOne(`${ENDPOINTS.selfOffices}/312/address`).flush(null, { status: 204, statusText: 'No Content' });
    const d = await first;
    expect(await again).toBe(d);
    expect(d.publicHours).toBe('LUN-VIE 08:00-15:00');
    expect(d.address).toBe('');
  });

  it('un error no se guarda: la siguiente vista lo vuelve a pedir', async () => {
    const p = service.getDetails(7);
    await tick();
    http.expectOne(`${ENDPOINTS.selfOffices}/7/services`).flush('x', { status: 500, statusText: 'Server Error' });
    http.expectOne(`${ENDPOINTS.selfOffices}/7/address`).flush([]);
    await expectAsync(p).toBeRejected();

    service.getDetails(7);
    await tick();
    http.expectOne(`${ENDPOINTS.selfOffices}/7/services`).flush([]);
    http.expectOne(`${ENDPOINTS.selfOffices}/7/address`).flush([]);
  });
});


describe('OfficeService: GET /self/offices/nearest (selfservice-plugin)', () => {
  let service: OfficeService;
  let http: HttpTestingController;
  let storage: FakeStorage;
  const NEAREST = `${ENDPOINTS.selfOffices}/nearest`;

  /** Shape of SelfOfficesApiResource#retrieveNearestOffices (NearestOfficeData). */
  const ITEM = {
    id: 312, name: '9003 SAN PEDRO EJEMPLO', externalId: 'CPO-9003', parentId: 3, parentName: 'Entidad 09 - Ciudad de México',
    distanceMeters: 1240, openNow: true,
    address: { streetAndNumber: 'CALLE EJEMPLO', addressLine1: 'NÚM. EXT. 231', addressLine2: 'ENTRE A Y B', townVillage: 'ZONA CENTRO',
      municipality: 'TLALPAN', state: 'CIUDAD DE MÉXICO', postalCode: '14000' },
    geolocation: { latitude: 19.225457, longitude: -99.200634, source: 'OFFICE_GEOLOCATION' },
    schedule: { officeId: 312, days: [
      { weekday: 'MONDAY', enabled: true, openingTime: '09:00', closingTime: '17:00' },
      { weekday: 'SUNDAY', enabled: false, openingTime: '10:00', closingTime: '14:00' }
    ] },
    services: [
      { serviceId: 841, serviceName: 'Sucursal Telegráfica (ST) - 9003 SAN PEDRO EJEMPLO', serviceExternalId: 'CPO-TIPO', serviceWorkingHours: null },
      { serviceId: 849, serviceName: 'Atención al público', serviceExternalId: 'CPO-HORARIO-PUBLICO', serviceWorkingHours: 'LUN-VIE 08:00-15:00' }
    ]
  };

  beforeEach(() => {
    storage = new FakeStorage();
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule], providers: [{ provide: Storage, useValue: storage }] });
    service = TestBed.inject(OfficeService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('ONE request (radiusKm=25, limit=20) gives the cards complete: distance, address, hours, services; no other calls', async () => {
    let last: BranchesProgress;
    service.nearbyBranches(ME.lat, ME.lng).subscribe(p => (last = p));
    await tick();
    const req = http.expectOne(r => r.url === NEAREST);
    expect(req.request.params.get('latitude')).toBe('19.432600');
    expect(req.request.params.get('longitude')).toBe('-99.133200');
    expect(req.request.params.get('radiusKm')).toBe('25');
    expect(req.request.params.get('limit')).toBe('20');
    req.flush([ITEM]);
    await tick();

    http.expectNone(r => r.url !== NEAREST);
    expect(last.complete).toBeTrue();
    const b = last.branches[0];
    expect(b.distanceKm).toBe(1.24);
    expect(b.region).toBe('Ciudad de México');
    expect(b.details.kind).toBe('Sucursal Telegráfica (ST)');
    expect(b.details.publicHours).toBe('LUN-VIE 08:00-15:00');
    expect(b.details.address).toBe('Calle Ejemplo Núm. Ext. 231, Zona Centro, Tlalpan, Ciudad de México, C.P. 14000');
    expect(b.details.schedule[1]).toEqual([{ open: 540, close: 1020 }]); // lunes
    expect(b.details.schedule[0]).toEqual([]); // domingo deshabilitado
  });

  it('nothing within 25 km → 150 km → no radius (last resort)', async () => {
    service.nearbyBranches(ME.lat, ME.lng).subscribe();
    await tick();
    http.expectOne(r => r.url === NEAREST && r.params.get('radiusKm') === '25').flush([]);
    await tick();
    http.expectOne(r => r.url === NEAREST && r.params.get('radiusKm') === '150').flush([]);
    await tick();
    http.expectOne(r => r.url === NEAREST && !r.params.has('radiusKm')).flush([ITEM]);
    await tick();
  });

  it('limit above the server max (400) → retried without limit, and later requests omit it', async () => {
    service.nearbyBranches(ME.lat, ME.lng).subscribe();
    await tick();
    http.expectOne(r => r.url === NEAREST && r.params.get('limit') === '20')
      .flush({ errors: [{ parameterName: 'limit' }] }, { status: 400, statusText: 'Bad Request' });
    await tick();
    http.expectOne(r => r.url === NEAREST && !r.params.has('limit')).flush([ITEM]);
    await tick();

    service.branchesAround(19.3, -99.1).subscribe();
    await tick();
    http.expectOne(r => r.url === NEAREST && !r.params.has('limit')).flush([]);
    await tick();
    http.expectOne(r => r.url === NEAREST && r.params.get('radiusKm') === '150').flush([ITEM]);
    await tick();
  });

  it('older plugin (404 on /nearest) → the office list, and /nearest is not asked again', async () => {
    let last: BranchesProgress;
    service.nearbyBranches(ME.lat, ME.lng).subscribe(p => (last = p));
    await tick();
    http.expectOne(r => r.url === NEAREST).flush('', { status: 404, statusText: 'Not Found' });
    await tick();
    http.expectOne(ENDPOINTS.selfOffices).flush([{ id: 7, name: 'Con coordenadas', geolocation: { latitude: 19.43, longitude: -99.13 } }]);
    await tick();
    expect(last.branches.map(b => b.name)).toEqual(['Con coordenadas']);

    service.nearbyBranches(ME.lat, ME.lng).subscribe();
    await tick();
    http.expectNone(r => r.url === NEAREST);
  });

  it('reopening within 1 km paints the stored result at once, then the fresh one', async () => {
    service.nearbyBranches(ME.lat, ME.lng).subscribe();
    await tick();
    http.expectOne(r => r.url === NEAREST).flush([ITEM]);
    await tick();

    const seen: BranchesProgress[] = [];
    const again = TestBed.inject(OfficeService); // same instance; the device cache is what matters
    again.nearbyBranches(ME.lat + 0.001, ME.lng).subscribe(p => seen.push(p));
    await tick();
    expect(seen.length).toBe(1); // cached, before the network answers
    expect(seen[0].branches[0].name).toBe('9003 SAN PEDRO EJEMPLO');
    http.expectOne(r => r.url === NEAREST).flush([{ ...ITEM, name: '9003 SAN PEDRO EJEMPLO (ACTUALIZADA)' }]);
    await tick();
    expect(seen.length).toBe(2);
    expect(seen[1].branches[0].name).toBe('9003 SAN PEDRO EJEMPLO (ACTUALIZADA)');
  });

  it('without a position: ONE list request when the list embeds geolocation and address (current plugin)', async () => {
    let last: BranchesProgress;
    service.nearbyBranches(NaN, NaN).subscribe(p => (last = p));
    http.expectOne(ENDPOINTS.selfOffices).flush([
      { id: 1, name: 'A', parentName: 'Entidad 01 - Aguascalientes', geolocation: { latitude: 21.88, longitude: -102.29 },
        address: { streetAndNumber: 'CALLE EJEMPLO', postalCode: '20000', municipality: 'AGUASCALIENTES' } },
      { id: 2, name: 'B sin coordenadas' }
    ]);
    await tick();
    // Only the office without coordinates falls back to /{id}/geolocation.
    http.expectOne(`${ENDPOINTS.selfOffices}/2/geolocation`).flush('', { status: 404, statusText: 'Not Found' });
    await tick();
    expect(last.complete).toBeTrue();
    expect(last.branches[0].address).toBe('Calle Ejemplo, Aguascalientes, C.P. 20000');
    expect(last.branches[0].region).toBe('Aguascalientes');
  });

  it('toWeekSchedule: closing after midnight splits across two days; nothing usable → null', () => {
    const week = OfficeService.toWeekSchedule({ days: [{ weekday: 'FRIDAY', enabled: true, openingTime: '20:00', closingTime: '02:00' }] });
    expect(week[5]).toEqual([{ open: 1200, close: 1440 }]);
    expect(week[6]).toEqual([{ open: 0, close: 120 }]);
    expect(OfficeService.toWeekSchedule({ days: [] })).toBeNull();
    expect(OfficeService.toWeekSchedule(null)).toBeNull();
  });

  it('toNearestBranch: empty address object and coordinates only in the address', () => {
    const b = OfficeService.toNearestBranch({ id: 9, name: 'X', distanceMeters: 50, address: { latitude: 19.4, longitude: -99.1 } });
    expect(b.lat).toBe(19.4);
    expect(b.distanceKm).toBe(0.05);
    expect(OfficeService.toNearestBranch({ id: 10, name: 'Sin coords', address: {} })).toBeNull();
  });
});
