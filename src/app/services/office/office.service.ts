/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Storage } from '@ionic/storage-angular';
import { Observable, defer, from, of } from 'rxjs';
import { catchError, map, mergeMap, scan, startWith, switchMap } from 'rxjs/operators';
import { ENDPOINTS } from '@globals/endpoints';
import { WeekSchedule } from '@globals/utils/opening-hours';

/** One branch ready for the map and the cards. */
export interface Branch {
  id: string;
  officeId: number | string;
  name: string;
  address: string;
  /** State from the parent office ("Entidad 09 - Ciudad de México" → "Ciudad de México"). */
  region: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
  /** Card details already in the response (GET /self/offices/nearest): no /services or /address call. */
  details?: OfficeDetails;
}

/** What a branch card shows besides the list data; loaded only for the cards in view. */
export interface OfficeDetails {
  /** Branch type from service CPO-TIPO, e.g. "Sucursal Telegráfica (ST)". */
  kind: string | null;
  /** serviceWorkingHours of CPO-HORARIO-PUBLICO ("Atención al público"). */
  publicHours: string | null;
  /** serviceWorkingHours of CPO-HORARIO-OFICINA ("Horario de oficina"). */
  officeHours: string | null;
  /** Other services offered at the branch. */
  services: string[];
  /** "Calle Ejemplo Núm. Ext. 231, Zona Centro, Aguascalientes, C.P. 20000" ('' when /address has none). */
  address: string;
  /** Reference line, e.g. "Entre Gral. Ignacio Zaragoza y 16 de Septiembre". */
  reference: string;
  /** Structured weekly schedule (nearest `schedule.days`), null when the office has none. */
  schedule?: WeekSchedule | null;
}

/** One office as the server sends it (fields vary by deployment, so nothing is assumed). */
export type OfficeRecord = Record<string, unknown>;

/** Office with coordinates, before the distance is known. */
export interface OfficePoint {
  officeId: number | string;
  name: string;
  address: string;
  region?: string;
  lat: number;
  lng: number;
}

/** Progressive result: the page draws what is known while the rest loads. */
export interface BranchesProgress {
  /** Branches with coordinates found so far, closest first. */
  branches: Branch[];
  /** Offices checked so far (from the device cache or the server) and in total. */
  done: number;
  total: number;
  complete: boolean;
}

/** Geolocation requests in flight at once on the first load. */
const DETAIL_CONCURRENCY = 10;

/** Coordinates kept on the device: branches do not move. After this, they are asked again. */
const DEVICE_CACHE_MS = 7 * 24 * 60 * 60 * 1000;

/** The office list itself is reused in memory for this long within the session. */
const LIST_CACHE_MS = 10 * 60 * 1000;

const STORAGE_KEY = 'office-geolocation-v1';

/**
 * GET /self/offices/nearest (selfservice-plugin, SelfOfficesApiResource#retrieveNearestOffices):
 * one request returns the nearest offices, closest first, with distanceMeters, address, geolocation,
 * schedule and services. The server sorts in memory every office that passes the SQL filters, and
 * `radiusKm` turns into a SQL bounding box, so the app always sends a radius and only widens it
 * when nothing is found (null = no radius, the last resort).
 */
const NEAREST_RADII_KM: (number | null)[] = [25, 150, null];

/** Offices asked to /nearest (= cards in the carousel). Above the server's configured max → 400 → retried with its default. */
export const NEAREST_LIMIT = 20;

/** Last /nearest result kept on the device: reopening near the same place paints at once, then refreshes. */
const NEAREST_KEY = 'offices-nearest-v1';
const NEAREST_CACHE_MS = 24 * 60 * 60 * 1000;
const NEAREST_CACHE_KM = 1;

/** schedule.days[].weekday (Java DayOfWeek) → JS day (0 = Sunday). */
const WEEKDAYS: Record<string, number> = { SUNDAY: 0, MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6 };

/** Services and address per office (hours may change: kept one day). */
const DETAILS_KEY = 'office-details-v1';
const DETAILS_CACHE_MS = 24 * 60 * 60 * 1000;

/** Service external ids of the institution's catalogue (GET /self/offices/{id}/services). */
const SERVICE_KIND = 'CPO-TIPO';
const SERVICE_PUBLIC_HOURS = 'CPO-HORARIO-PUBLICO';
const SERVICE_OFFICE_HOURS = 'CPO-HORARIO-OFICINA';

/** Words kept in lower case inside a title ("Col. Valle de Bravo"). */
const SMALL_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'a', 'al', 'por', 'con']);

/** Device cache is written after this many new answers (and at the end). */
const SAVE_EVERY = 25;

const ADDRESS_FIELDS = [
  'addressLine1', 'addressLine2', 'addressLine3', 'street',
  'townVillage', 'city', 'countyDistrict', 'stateName', 'stateProvince', 'postalCode'
];

/** What the device remembers per office: its coordinates, or null when it has none. */
interface CachedGeo {
  at: number;
  point: Omit<OfficePoint, 'officeId' | 'name'> | null;
}

type GeoCache = Record<string, CachedGeo>;

/**
 * Sucursales from the self-service API.
 *
 * Fast path:
 * 1. GET /self/offices (one request). If an office already carries coordinates, no more calls for it.
 * 2. Coordinates already on the device (Ionic Storage, 7 days) are used at once.
 * 3. Only offices missing from that cache are asked: GET /self/offices/{id}/geolocation, 10 at a time.
 *    /{id}/address is NOT called: on the server it answers 204 No Content (screen recording 08-dic-2026).
 * 4. Results are emitted as they arrive, so the page shows the nearest branches found so far.
 * There is no "nearest" search on the server: distance is computed on the device.
 */
@Injectable({ providedIn: 'root' })
export class OfficeService {

  private readonly http = inject(HttpClient);

  private readonly storage = inject(Storage);

  private list: { at: number; offices: OfficeRecord[] } | null = null;

  /** Details already loaded or loading in this session (one request pair per office at most). */
  private details = new Map<string, Promise<OfficeDetails>>();

  /** The server has no /nearest (older plugin, 404): use the list for the rest of the session. */
  private nearestUnavailable = false;

  /** The server rejected limit=NEAREST_LIMIT (its configured max is lower): send no limit (its default). */
  private nearestNoLimit = false;

  /** Progressive branches around (lat, lng). Pass NaN, NaN when the device position is unknown. */
  nearbyBranches(latitude: number, longitude: number): Observable<BranchesProgress> {
    if (OfficeService.validCoordinates(latitude, longitude) && !this.nearestUnavailable) {
      return this.nearestWithCache(latitude, longitude).pipe(
        catchError(error => {
          if (error?.status === 404) {
            this.nearestUnavailable = true; // older plugin: fall back to the list
            return this.listBranches(latitude, longitude);
          }
          throw error;
        })
      );
    }
    return this.listBranches(latitude, longitude);
  }

  /**
   * «Buscar en esta zona»: nearest offices around another point (the map centre). Not cached.
   * Distances in the result are from that point; the page recomputes them from the person.
   */
  branchesAround(latitude: number, longitude: number): Observable<Branch[]> {
    if (this.nearestUnavailable) {
      return this.getNearbyBranches(latitude, longitude);
    }
    return defer(() => from(this.fetchNearest(latitude, longitude)));
  }

  /** Cached result first (when close to where it was taken), then the fresh one. */
  private nearestWithCache(latitude: number, longitude: number): Observable<BranchesProgress> {
    return new Observable<BranchesProgress>(subscriber => {
      let cancelled = false;
      (async () => {
        const cached = await this.readNearestCache(latitude, longitude);
        if (cached && !cancelled) {
          subscriber.next({ branches: cached, done: 1, total: 1, complete: true });
        }
        const fresh = await this.fetchNearest(latitude, longitude);
        if (!cancelled) {
          subscriber.next({ branches: fresh, done: 1, total: 1, complete: true });
          subscriber.complete();
          this.writeNearestCache(latitude, longitude, fresh);
        }
      })().catch(error => {
        if (!cancelled) {
          subscriber.error(error);
        }
      });
      return () => {
        cancelled = true;
      };
    });
  }

  /** /nearest with the radius ladder and the limit fallback. Usually ONE request. */
  private async fetchNearest(latitude: number, longitude: number): Promise<Branch[]> {
    for (const radiusKm of NEAREST_RADII_KM) {
      const body = await this.requestNearest(latitude, longitude, radiusKm);
      const branches = OfficeService.asList(body)
        .map(o => OfficeService.toNearestBranch(o))
        .filter((b): b is Branch => b !== null);
      if (branches.length || radiusKm === null) {
        return branches;
      }
    }
    return [];
  }

  private async requestNearest(latitude: number, longitude: number, radiusKm: number | null): Promise<unknown> {
    const params: Record<string, string> = { latitude: latitude.toFixed(6), longitude: longitude.toFixed(6) };
    if (radiusKm !== null) {
      params.radiusKm = String(radiusKm);
    }
    if (!this.nearestNoLimit) {
      params.limit = String(NEAREST_LIMIT);
    }
    try {
      return await this.http.get<unknown>(`${ENDPOINTS.selfOffices}/nearest`, { params }).toPromise();
    } catch (error) {
      if ((error as { status?: number })?.status === 400 && !this.nearestNoLimit) {
        this.nearestNoLimit = true; // limit above the server max (default 5): use its default
        return this.requestNearest(latitude, longitude, radiusKm);
      }
      throw error;
    }
  }

  private async readNearestCache(latitude: number, longitude: number): Promise<Branch[] | null> {
    try {
      const c = await this.storage.get(NEAREST_KEY) as { at: number; lat: number; lng: number; branches: Branch[] } | null;
      if (!c || !Array.isArray(c.branches) || Date.now() - c.at > NEAREST_CACHE_MS
        || OfficeService.distanceKm(latitude, longitude, c.lat, c.lng) > NEAREST_CACHE_KM) {
        return null;
      }
      // Distances from where the person is now.
      return c.branches
        .map(b => ({ ...b, distanceKm: OfficeService.distanceKm(latitude, longitude, b.lat, b.lng) }))
        .sort((a, b) => a.distanceKm - b.distanceKm);
    } catch {
      return null;
    }
  }

  private writeNearestCache(latitude: number, longitude: number, branches: Branch[]) {
    this.storage.set(NEAREST_KEY, { at: Date.now(), lat: latitude, lng: longitude, branches }).catch(() => undefined);
  }

  /**
   * Without a usable /nearest (no GPS, or an older plugin): the office list. On the current plugin
   * GET /self/offices already embeds geolocation and address for every office, so this is ONE request;
   * only offices without coordinates in the list fall back to /{id}/geolocation (older plugin).
   */
  private listBranches(latitude: number, longitude: number): Observable<BranchesProgress> {
    return defer(() => from(Promise.all([this.officeList(), this.readCache()]))).pipe(
      switchMap(([offices, cache]) => this.resolve(offices, cache)),
      map(state => ({
        branches: OfficeService.toBranches(state.points, latitude, longitude),
        done: state.done,
        total: state.total,
        complete: state.done >= state.total
      }))
    );
  }

  /** Final list only (kept for callers that do not need progress). */
  getNearbyBranches(latitude: number, longitude: number): Observable<Branch[]> {
    return new Observable<Branch[]>(subscriber => {
      let last: Branch[] = [];
      return this.nearbyBranches(latitude, longitude).subscribe({
        next: p => (last = p.branches),
        error: e => subscriber.error(e),
        complete: () => {
          subscriber.next(last);
          subscriber.complete();
        }
      });
    });
  }

  /**
   * Services, hours and address of one office: GET /{id}/services and /{id}/address in parallel,
   * only when its card is in view. Kept in memory for the session and on the device for 24 h.
   * A failed request is not cached (the next look tries again); /address 204 means "no address".
   */
  getDetails(officeId: number | string, knownAddress = ''): Promise<OfficeDetails> {
    const id = String(officeId);
    const known = this.details.get(id);
    if (known) {
      return known;
    }
    const load = (async () => {
      const cache = await this.readDetailsCache();
      const hit = cache[id];
      if (hit && Date.now() - hit.at < DETAILS_CACHE_MS) {
        return hit.details;
      }
      const base = `${ENDPOINTS.selfOffices}/${encodeURIComponent(id)}`;
      // The current plugin already embeds the address in the office list: then only /services is needed.
      const [services, address] = await Promise.all([
        this.http.get<unknown>(`${base}/services`).toPromise(),
        knownAddress ? Promise.resolve(null) : this.http.get<unknown>(`${base}/address`).toPromise().catch(e => {
          if (e?.status === 404) {
            return null;
          }
          throw e;
        })
      ]);
      const details = OfficeService.toDetails(services, address);
      if (knownAddress && !details.address) {
        details.address = knownAddress;
      }
      this.writeDetailsCache(id, details);
      return details;
    })();
    this.details.set(id, load);
    load.catch(() => this.details.delete(id));
    return load;
  }

  private async readDetailsCache(): Promise<Record<string, { at: number; details: OfficeDetails }>> {
    try {
      const value = await this.storage.get(DETAILS_KEY);
      return value && typeof value === 'object' ? value as Record<string, { at: number; details: OfficeDetails }> : {};
    } catch {
      return {};
    }
  }

  private async writeDetailsCache(id: string, details: OfficeDetails) {
    try {
      const cache = await this.readDetailsCache();
      const now = Date.now();
      const kept: Record<string, { at: number; details: OfficeDetails }> = {};
      Object.keys(cache).filter(k => now - cache[k].at < DETAILS_CACHE_MS).forEach(k => (kept[k] = cache[k]));
      kept[id] = { at: now, details };
      await this.storage.set(DETAILS_KEY, kept);
    } catch {
      // Device storage is a convenience only.
    }
  }

  /** "Intentar de nuevo" after an error: ask the list again (device coordinates are kept). */
  clearCache() {
    this.list = null;
  }

  private async officeList(): Promise<OfficeRecord[]> {
    if (this.list && Date.now() - this.list.at < LIST_CACHE_MS) {
      return this.list.offices;
    }
    const body = await this.http.get<unknown>(ENDPOINTS.selfOffices).toPromise();
    const offices = OfficeService.asList(body).filter(o => o?.id !== undefined && o?.id !== null);
    this.list = { at: Date.now(), offices };
    return offices;
  }

  private resolve(offices: OfficeRecord[], cache: GeoCache): Observable<{ points: OfficePoint[]; done: number; total: number }> {
    const now = Date.now();
    const known: OfficePoint[] = [];
    const pending: OfficeRecord[] = [];

    for (const office of offices) {
      const own = OfficeService.toPoint(office, null);
      if (own) {
        known.push(own); // the list already has coordinates for this office
        continue;
      }
      const hit = cache[String(office.id)];
      if (hit && now - hit.at < DEVICE_CACHE_MS) {
        if (hit.point) {
          known.push({ officeId: office.id as string | number, name: OfficeService.officeName(office), region: OfficeService.region(office), ...hit.point });
        }
        continue;
      }
      pending.push(office);
    }

    const total = offices.length;
    const first = { points: known, done: total - pending.length, total };
    if (!pending.length) {
      return of(first);
    }

    const fresh: GeoCache = {};
    return from(pending).pipe(
      mergeMap(office => this.http.get<unknown>(`${ENDPOINTS.selfOffices}/${encodeURIComponent(String(office.id))}/geolocation`).pipe(
        map(geo => ({ office, point: OfficeService.toPoint(office, geo), failed: false })),
        // 404 = this office has no geolocation (remember it); anything else may be temporary (ask again next time).
        catchError(error => of({ office, point: null as OfficePoint | null, failed: error?.status !== 404 }))
      ), DETAIL_CONCURRENCY),
      scan((state, { office, point, failed }) => {
        if (!failed) {
          // 404 / no coordinates is remembered too (as null) so it is not asked on every visit.
          fresh[String(office.id)] = { at: Date.now(), point: point ? { address: point.address, lat: point.lat, lng: point.lng } : null };
        }
        const done = state.done + 1;
        // Saved every SAVE_EVERY answers and at the end: leaving the screen early keeps the progress.
        if (done === total || (done - first.done) % SAVE_EVERY === 0) {
          this.writeCache({ ...cache, ...fresh }, offices);
        }
        return { points: point ? [...state.points, point] : state.points, done, total };
      }, first),
      startWith(first)
    );
  }

  private async readCache(): Promise<GeoCache> {
    try {
      const value = await this.storage.get(STORAGE_KEY);
      return value && typeof value === 'object' ? value as GeoCache : {};
    } catch {
      return {};
    }
  }

  /** Keeps only offices still in the list, so closed offices drop out. */
  private writeCache(cache: GeoCache, offices: OfficeRecord[]) {
    const ids = new Set(offices.map(o => String(o.id)));
    const kept: GeoCache = {};
    Object.keys(cache).filter(id => ids.has(id)).forEach(id => (kept[id] = cache[id]));
    this.storage.set(STORAGE_KEY, kept).catch(() => undefined);
  }

  // ---------- Pure helpers (field names vary by deployment: read them defensively) ----------

  /** `[...]`, `{ pageItems: [...] }` or `{ content: [...] }` → array. */
  static asList(body: unknown): OfficeRecord[] {
    if (Array.isArray(body)) {
      return body;
    }
    const b = body as { pageItems?: unknown; content?: unknown } | null;
    if (Array.isArray(b?.pageItems)) {
      return b.pageItems as OfficeRecord[];
    }
    if (Array.isArray(b?.content)) {
      return b.content as OfficeRecord[];
    }
    return [];
  }

  /** First valid { lat, lng } in an object or array: latitude/longitude, lat/lng (or lon), or a nested geolocation. */
  static coordinates(value: unknown): { lat: number; lng: number } | null {
    const items = Array.isArray(value) ? value : [value];
    for (const item of items) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const o = item as OfficeRecord;
      const lat = OfficeService.num(o.latitude ?? o.lat);
      const lng = OfficeService.num(o.longitude ?? o.lng ?? o.lon);
      if (OfficeService.validCoordinates(lat, lng)) {
        return { lat, lng };
      }
      const nested = OfficeService.coordinates(o.geolocation ?? o.geoLocation ?? o.location);
      if (nested) {
        return nested;
      }
    }
    return null;
  }

  /** null, undefined and '' are "no value" (Number('') would be 0). */
  static num(value: unknown): number {
    return value === null || value === undefined || (typeof value === 'string' && !value.trim()) ? NaN : Number(value);
  }

  static validCoordinates(lat: number, lng: number): boolean {
    return Number.isFinite(lat) && Number.isFinite(lng)
      && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      && !(lat === 0 && lng === 0);
  }

  /** "Calle 1, Colonia, Ciudad, Estado, 01000" from the first item that has address text. */
  static addressText(value: unknown): string {
    const items = Array.isArray(value) ? value : [value];
    for (const item of items) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const o = item as OfficeRecord;
      const parts = ADDRESS_FIELDS
        .map(k => o[k])
        .map(p => (p === null || p === undefined ? '' : String(p).trim()))
        .filter(Boolean);
      const unique = parts.filter((p, i) => parts.indexOf(p) === i);
      if (unique.length) {
        return unique.join(', ');
      }
    }
    return '';
  }

  static officeName(office: OfficeRecord): string {
    return String(office?.name || office?.nameDecorated || office?.officeName || '').trim();
  }

  /** Coordinates from the geolocation response, else from the office itself; address text from either. */
  static toPoint(office: OfficeRecord, geo: unknown): OfficePoint | null {
    const coords = OfficeService.coordinates(geo) ?? OfficeService.coordinates(office);
    if (!coords) {
      return null;
    }
    return {
      officeId: office.id as string | number,
      name: OfficeService.officeName(office),
      address: OfficeService.addressText(geo) || OfficeService.embeddedAddress(office) || OfficeService.addressText(office),
      region: OfficeService.region(office),
      ...coords
    };
  }

  static toBranches(points: OfficePoint[], latitude: number, longitude: number): Branch[] {
    const hasMe = OfficeService.validCoordinates(latitude, longitude);
    return points
      .map(p => ({
        id: String(p.officeId),
        officeId: p.officeId,
        name: p.name,
        address: p.address,
        region: p.region || '',
        lat: p.lat,
        lng: p.lng,
        distanceKm: hasMe ? OfficeService.distanceKm(latitude, longitude, p.lat, p.lng) : null
      }))
      .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  }

  /** Address object embedded in a list item (`address: {...}`), formatted; '' when absent or empty. */
  static embeddedAddress(office: OfficeRecord): string {
    const a = office?.address;
    return a && typeof a === 'object' && !Array.isArray(a) ? OfficeService.formatAddress(a as OfficeRecord) : '';
  }

  /**
   * One item of GET /self/offices/nearest → Branch with its card details inline.
   * { id, name, externalId, parentId, parentName, distanceMeters, openNow, address{…}, geolocation{latitude, longitude, source},
   *   schedule{officeId, days[{weekday, enabled, openingTime, closingTime}]}, services[{serviceName, serviceExternalId, serviceWorkingHours}] }
   */
  static toNearestBranch(o: OfficeRecord): Branch | null {
    const coords = OfficeService.coordinates(o?.geolocation) ?? OfficeService.coordinates(o?.address);
    if (!coords || o?.id === undefined || o?.id === null) {
      return null;
    }
    const meters = OfficeService.num(o.distanceMeters);
    const address = o.address && typeof o.address === 'object' ? o.address : null;
    const details = OfficeService.toDetails(o.services, address);
    details.schedule = OfficeService.toWeekSchedule(o.schedule);
    return {
      id: String(o.id),
      officeId: o.id as string | number,
      name: OfficeService.officeName(o),
      address: details.address,
      region: OfficeService.region(o),
      lat: coords.lat,
      lng: coords.lng,
      distanceKm: Number.isFinite(meters) ? meters / 1000 : null,
      details
    };
  }

  /**
   * schedule.days → WeekSchedule. "HH:mm" times; a closing time at or before the opening time runs past
   * midnight (as the server's OfficeOpeningHours does) and is split across the two days. Null when empty.
   */
  static toWeekSchedule(schedule: unknown): WeekSchedule | null {
    const days = (schedule as { days?: unknown })?.days;
    if (!Array.isArray(days)) {
      return null;
    }
    const minutes = (t: unknown) => {
      const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? ''));
      return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
    };
    const week: WeekSchedule = [[], [], [], [], [], [], []];
    let found = false;
    for (const raw of days as OfficeRecord[]) {
      const day = WEEKDAYS[String(raw?.weekday ?? '').trim().toUpperCase()];
      const open = minutes(raw?.openingTime);
      const close = minutes(raw?.closingTime);
      if (day === undefined || raw?.enabled === false || !Number.isFinite(open) || !Number.isFinite(close)) {
        continue;
      }
      if (close > open) {
        week[day].push({ open, close });
      } else {
        week[day].push({ open, close: 24 * 60 });
        if (close > 0) {
          week[(day + 1) % 7].push({ open: 0, close });
        }
      }
      found = true;
    }
    week.forEach(d => d.sort((a, b) => a.open - b.open));
    return found ? week : null;
  }

  /** "Entidad 09 - Ciudad de México" → "Ciudad de México". */
  static region(office: OfficeRecord): string {
    return String(office?.parentName ?? '').replace(/^\s*entidad\s+\d+\s*[-–—:]\s*/i, '').trim();
  }

  /** /services + /address → what the card shows. */
  static toDetails(services: unknown, address: unknown): OfficeDetails {
    const list = (Array.isArray(services) ? services : []) as OfficeRecord[];
    const byId = (id: string) => list.find(s => String(s?.serviceExternalId ?? '').toUpperCase() === id);
    const hours = (s: OfficeRecord | undefined) => {
      const text = String(s?.serviceWorkingHours ?? '').trim();
      return text || null;
    };
    const kindService = byId(SERVICE_KIND);
    const special = new Set([SERVICE_KIND, SERVICE_PUBLIC_HOURS, SERVICE_OFFICE_HOURS]);
    const others = list
      .filter(s => !special.has(String(s?.serviceExternalId ?? '').toUpperCase()))
      .map(s => OfficeService.serviceLabel(s?.serviceName))
      .filter(Boolean);
    const first = (Array.isArray(address) ? address : [address])
      .find(a => a && typeof a === 'object' && (a as OfficeRecord).isActive !== false) as OfficeRecord | undefined;
    return {
      kind: kindService ? OfficeService.serviceLabel(kindService.serviceName) || null : null,
      publicHours: hours(byId(SERVICE_PUBLIC_HOURS)),
      officeHours: hours(byId(SERVICE_OFFICE_HOURS)),
      services: others.filter((s, i) => others.indexOf(s) === i),
      address: first ? OfficeService.formatAddress(first) : '',
      reference: first ? OfficeService.titleCase(String(first.addressLine2 ?? '').trim()) : ''
    };
  }

  /** "Sucursal Telegráfica (ST) - 9003 SAN PEDRO EJEMPLO" → "Sucursal Telegráfica (ST)". */
  static serviceLabel(name: unknown): string {
    return String(name ?? '').split(/\s+[-–—]\s+/)[0].trim();
  }

  /**
   * Street, number, neighbourhood, city, state/district and postal code, in title case.
   * addressLine2 (between streets) goes to `reference`; addressLine3 (INEGI key) is internal and skipped.
   */
  static formatAddress(a: OfficeRecord): string {
    const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
    // /{id}/address uses street/city; /nearest and the list use streetAndNumber/municipality/state.
    const street = [text(a.street ?? a.streetAndNumber), text(a.addressLine1)].filter(Boolean).join(' ');
    const parts = [street, text(a.townVillage), text(a.city ?? a.municipality), text(a.countyDistrict), text(a.state)]
      .map(p => OfficeService.titleCase(p))
      .filter(Boolean);
    const unique = parts.filter((p, i) => parts.findIndex(q => q.toLowerCase() === p.toLowerCase()) === i);
    const cp = text(a.postalCode);
    return [...unique, cp ? `C.P. ${cp}` : ''].filter(Boolean).join(', ');
  }

  /** "9030 COL. LINDAVISTA" → { code: "9030", title: "Col. Lindavista" }. */
  static displayName(name: string): { code: string; title: string } {
    const m = /^\s*(\d{3,6})\s+(.+)$/.exec(name || '');
    return m ? { code: m[1], title: OfficeService.titleCase(m[2]) } : { code: '', title: OfficeService.titleCase(name || '') };
  }

  /** Spanish title case for UPPER CASE server text; words with digits and acronyms in parentheses stay as they are. */
  static titleCase(text: string): string {
    if (!text || text !== text.toUpperCase()) {
      return text; // already mixed case: leave it
    }
    return text.toLowerCase().split(/(\s+)/).map((word, i) => {
      if (/^\s+$/.test(word) || /\d/.test(word)) {
        return word.toUpperCase();
      }
      if (i > 0 && SMALL_WORDS.has(word)) {
        return word;
      }
      if (/^\([a-z]{1,4}\)$/.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join('');
  }

  /** Great-circle distance (haversine), in km. */
  static distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = (d: number) => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
}
