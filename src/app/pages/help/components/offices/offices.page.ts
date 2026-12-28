/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, ElementRef, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';
import L from 'leaflet';
import { Geolocation } from '@capacitor/geolocation';
import { Network } from '@capacitor/network';
import { PluginListenerHandle } from '@capacitor/core';
import { Subscription } from 'rxjs';
import { auditTime, endWith } from 'rxjs/operators';
import { OfficeService } from '@services/office/office.service';
import type { Branch, BranchesProgress, OfficeDetails } from '@services/office/office.service';
import { OpenState, formatMinutes, openState, parseOpeningHours, summarizeWeek } from '@globals/utils/opening-hours';
import { BRAND } from '@core/brand/brand';
import { BottomBarComponent } from '@components/bottom-bar/bottom-bar.component';

export type { Branch } from '@services/office/office.service';

// ---------- Map rail (right edge): zoom pill · locate · floating Transfers button, on ONE vertical axis ----------
// Sizes match offices.page.scss (.controls, .ctl) and bottom-bar.component.scss (.fab: 56px, right 16px).
/** Space between the rail and the panel, and between the rail's items (8pt grid). */
const RAIL_GAP = 16;
const ITEM_GAP = 12;
const FAB_SIZE = 56;
const CONTROL_SIZE = 44;
/** Zoom in + zoom out, joined in one pill. */
const ZOOM_PILL = CONTROL_SIZE * 2;
/** Breathing room kept between the top of the rail and the hero. */
const HERO_CLEARANCE = 12;
/** After the last scroll event of the cards, the bar counts as «still» (the bar adds its own settle time). */
const CARDS_SCROLL_IDLE_MS = 140;
/** Panel collapse / expand transition (offices.page.scss .panel__body). */
const PANEL_TOGGLE_MS = 320;

export interface MapLayout {
  /** px from the bottom of the screen to the panel's top edge (also the CSS var --panel-h). */
  panelHeight: number;
  /** px the bar's floating button is lifted so it rests RAIL_GAP above the panel (0 without the bar). */
  fabLift: number;
  /** px from the bottom of the screen to the bottom of the controls column. */
  controlsBottom: number;
  /** Room for the zoom pill / the locate button between the panel and the hero (pinch-zoom always works). */
  showZoom: boolean;
  showLocate: boolean;
}

/**
 * Places the right-hand map rail above the branch panel: [zoom pill] [locate] [floating Transfers button],
 * all centred on the same vertical axis. Drops the zoom pill, then the locate button, when the visible map is
 * too short for them (large system font, short screens), so nothing ever collides with the hero.
 * Inputs are viewport y coordinates (getBoundingClientRect); `barTop` is null on /help/offices (no bar).
 */
export function mapLayout(panelTop: number, heroBottom: number, viewportHeight: number, barTop: number | null): MapLayout {
  const panelHeight = Math.max(0, Math.round(viewportHeight - panelTop));
  const withBar = barTop !== null;
  // The bar draws its button 16px above itself: lift it until it rests RAIL_GAP above the panel.
  const fabLift = withBar ? Math.max(0, Math.round(barTop - panelTop)) : 0;
  const fabSpace = withBar ? FAB_SIZE + ITEM_GAP : 0;
  const controlsBottom = panelHeight + RAIL_GAP + fabSpace;
  const room = Math.max(0, panelTop - heroBottom) - RAIL_GAP - fabSpace - HERO_CLEARANCE;
  const showLocate = room >= CONTROL_SIZE;
  const showZoom = room >= CONTROL_SIZE + ITEM_GAP + ZOOM_PILL;
  return { panelHeight, fabLift, controlsBottom, showZoom, showLocate };
}

/** Cards shown under the map (all branches still get a marker). */
export const MAX_BRANCH_CARDS = 20;

/** locating: waiting for GPS · loading: GPS ok, first branches not here yet · ready: at least the list is drawn. */
type ViewState = 'locating' | 'loading' | 'no-location' | 'error' | 'ready';

/** Redraw at most this often while branches keep arriving. */
const PROGRESS_REDRAW_MS = 300;

/** Selecting a branch within this distance of the person frames both (you + branch); farther, only the branch. */
export const FRAME_WITH_ME_KM = 5;

/** Closest zoom when framing a single branch (street level, pin clearly placed). */
const BRANCH_ZOOM = 16;

/** Margin kept between the framed pins and the hero / panel / controls (px). */
const FRAME_MARGIN = 28;

/** Half the widest name label above a selected pin (max-width 200px in the SCSS). */
const LABEL_HALF_WIDTH = 100;

/** «Buscar en esta zona» appears once the person moves the map this far from the last search (km). */
export const AREA_SEARCH_MIN_KM = 3;

/** Open/closed is recomputed this often while the page is visible. */
const CLOCK_TICK_MS = 60 * 1000;

/** Everything a card needs from the details, already computed (no work in the template). */
export interface CardInfo {
  loading: boolean;
  failed: boolean;
  kind: string;
  services: string[];
  address: string;
  reference: string;
  status: OpenState;
  /** "Lun–Vie 08:00–15:00 · Sáb 09:00–12:45" (public hours, else office hours). */
  hoursSummary: string;
  /** The same, one item per day group, so a line never breaks inside a group. */
  hoursGroups: string[];
  /** Which schedule hoursSummary shows: 'Customer service' or 'Office hours'. */
  hoursLabel: string;
  /** Colour of the status chip. */
  tone: 'open' | 'soon' | 'closed' | 'unknown';
  /** "Abierto" / "Cierra pronto" / "Cerrado" / "Horario no disponible". */
  statusLabel: string;
  /** "Cierra a las 15:00" / "Abre mañana a las 08:00" ('' when unknown). */
  statusDetail: string;
}

/** Services shown as chips before "+N". */
export const MAX_SERVICE_CHIPS = 3;

/**
 * Sucursales: full-screen map + nearest branches (cards), with clear states instead of dialogs.
 * Opened from the side menu (/branches, menu button) or from Help (/help/offices, back button).
 * Data: OfficeService (GET /self/offices + /{id}/geolocation + /{id}/address); distance from the device GPS.
 */
@Component({
    selector: 'app-offices',
    templateUrl: './offices.page.html',
    styleUrls: ['./offices.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class OfficesPage implements OnDestroy {
  /** Active institution: names and logos (brands/<id>/brand.ts). */
  public readonly brand = BRAND;

  @ViewChild('cards') cardsRef: ElementRef<HTMLElement>;

  @ViewChild('panel') panelRef: ElementRef<HTMLElement>;

  @ViewChild('hero') heroRef: ElementRef<HTMLElement>;

  /** The bottom bar's host element (only on /branches). */
  @ViewChild(BottomBarComponent, { read: ElementRef }) barRef: ElementRef<HTMLElement>;

  /** The map is moving or the cards are scrolling: the bottom bar turns translucent (frosted glass). */
  public barScrolling = false;

  /** Measured layout of the map rail and the panel (see mapLayout); null until the first measure. */
  public layout: MapLayout | null = null;

  /** The branch panel is collapsed to one summary row, so the map gets almost the whole screen. */
  public panelCollapsed = false;

  /** Y where a swipe on the panel's grip started. */
  private gripStartY: number | null = null;

  private panelObserver: ResizeObserver | null = null;

  private cardsScrollTimer: ReturnType<typeof setTimeout> | null = null;

  public state: ViewState = 'locating';
  public branches: Branch[] = [];
  public selectedId: string | null = null;
  public offline = false;

  /** True when location was denied/unavailable and the person chose to see every branch. */
  public withoutLocation = false;

  /** Opened from the side menu: show the menu button instead of a back button with no history. */
  public readonly fromMenu = inject(Router).url.startsWith('/branches');

  public readonly maxCards = MAX_BRANCH_CARDS;

  public readonly maxServiceChips = MAX_SERVICE_CHIPS;

  public readonly codeLabelKey = 'Branch {{code}}';

  /** Offices checked so far / in total; `complete` once every office has answered. */
  public progress: { done: number; total: number; complete: boolean } = { done: 0, total: 0, complete: true };

  /** The person picked a branch: later results must not move the selection or the map. */
  private userPicked = false;

  private loadSub: Subscription | null = null;

  /** Results come from «Buscar en esta zona» (around the map centre), not from the person's position. */
  public areaMode = false;

  /** Show «Buscar en esta zona»: the person moved the map away from the last search. */
  public showAreaSearch = false;

  public areaSearching = false;

  /** Where the current results were searched around. */
  private searchCenter: { lat: number; lng: number } | null = null;

  /** The person (not code) dragged or zoomed the map since the last search. */
  private userMovedMap = false;

  /** Card data per branch id; filled lazily for the cards in view. */
  public info: Record<string, CardInfo> = {};

  private details: Record<string, OfficeDetails> = {};

  private clock: ReturnType<typeof setInterval> | null = null;

  private readonly translate = inject(TranslateService);

  private map: L.Map | null = null;
  private myPosition: { lat: number, lng: number } | null = null;
  private markers = new Map<string, L.Marker>();
  private networkListener: PluginListenerHandle | null = null;

  private readonly office = inject(OfficeService);

  private readonly cdr = inject(ChangeDetectorRef);

  get visibleBranches(): Branch[] {
    return this.branches.slice(0, MAX_BRANCH_CARDS);
  }

  async ionViewDidEnter() {
    this.watchBarLayout();
    try {
      this.offline = !(await Network.getStatus()).connected;
      this.networkListener = await Network.addListener('networkStatusChange', s => {
        this.offline = !s.connected;
        this.cdr.markForCheck();
      });
    } catch (e) {
      this.offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    }
    if (!this.map) {
      this.startInit();
    } else {
      // Ionic keeps the page alive: Leaflet must re-measure its container.
      setTimeout(() => this.map?.invalidateSize(), 0);
    }
  }

  ionViewWillLeave() {
    this.stopBarLayout();
    this.networkListener?.remove();
    this.networkListener = null;
    if (this.clock) {
      clearInterval(this.clock);
      this.clock = null;
    }
  }

  ionViewWillEnter() {
    // Open/closed changes with the time of day: recompute while the page is visible.
    this.clock ??= setInterval(() => this.refreshStatuses(), CLOCK_TICK_MS);
    this.refreshStatuses();
  }

  get progressPercent(): number {
    return this.progress.total ? Math.round(100 * this.progress.done / this.progress.total) : 0;
  }

  ngOnDestroy() {
    this.stopBarLayout();
    if (this.clock) {
      clearInterval(this.clock);
    }
    this.loadSub?.unsubscribe();
    this.networkListener?.remove();
    this.map?.remove();
    this.map = null;
  }

  /** Step 1: location (no dialogs, no redirect: the panel explains and offers "Reintentar"). */
  public async startInit() {
    this.withoutLocation = false;
    this.setState('locating');
    try {
      const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
      if (!position?.coords) {
        throw new Error('NO_COORDS');
      }
      this.myPosition = { lat: position.coords.latitude, lng: position.coords.longitude };
      this.initMap(this.myPosition);
      this.loadBranches();
    } catch (e) {
      this.setState('no-location');
    }
  }

  /** No GPS: still useful — every branch on the map, without distances. */
  public showAllBranches() {
    this.withoutLocation = true;
    this.myPosition = null;
    this.loadBranches();
  }

  /**
   * Step 2: branches from the API, closest first, drawn AS THEY ARRIVE.
   * The first answers (device cache or the first geolocation calls) show up in about a second;
   * the list keeps re-sorting until every office has answered.
   */
  public loadBranches(retry = false): void {
    if (!this.myPosition && !this.withoutLocation) {
      this.startInit();
      return;
    }
    if (retry) {
      this.office.clearCache();
    }
    this.loadSub?.unsubscribe();
    this.userPicked = false;
    this.areaMode = false;
    this.showAreaSearch = false;
    this.searchCenter = this.myPosition ? { ...this.myPosition } : null;
    this.branches = [];
    this.progress = { done: 0, total: 0, complete: false };
    this.setState('loading');

    const me = this.myPosition;
    let last: BranchesProgress | null = null;
    this.loadSub = this.office.nearbyBranches(me?.lat ?? NaN, me?.lng ?? NaN).pipe(
      auditTime(PROGRESS_REDRAW_MS),
      endWith(null) // always apply the very last emission, even inside the audit window
    ).subscribe({
      next: p => {
        if (p) {
          last = p;
          this.applyProgress(p);
        } else if (last) {
          this.applyProgress(last);
        }
      },
      error: () => {
        // Keep what is already on screen; only an empty screen becomes the error state.
        this.progress = { ...this.progress, complete: true };
        this.setState(this.branches.length ? 'ready' : 'error');
      },
      complete: () => {
        if (!last) {
          this.progress = { done: 0, total: 0, complete: true };
          this.setState('ready');
        }
      }
    });
  }

  private applyProgress(p: BranchesProgress) {
    const firstDraw = !this.branches.length && p.branches.length > 0;
    // Closest first (to the person, or to the map centre in area mode); alphabetical without a position.
    this.branches = this.myPosition || this.areaMode
      ? p.branches
      : [...p.branches].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    this.progress = { done: p.done, total: p.total, complete: p.complete };
    this.refreshInlineInfo();

    if (!this.map && this.branches.length) {
      this.initMap({ lat: this.branches[0].lat, lng: this.branches[0].lng });
    }
    this.drawMarkers();

    if (this.branches.length || p.complete) {
      this.state = 'ready';
    }
    // Follow the nearest one until the person picks a branch: select it, show its card first
    // (the list re-sorts while results arrive) and frame "me + nearest" on the first draw and at the end.
    if (this.branches.length && !this.userPicked) {
      const nearestChanged = this.selectedId !== this.branches[0].id;
      if (firstDraw || nearestChanged) {
        this.select(this.branches[0], false); // select() centers its card
      }
      if (firstDraw || p.complete) {
        this.fitToBranches();
      }
    }
    this.cdr.markForCheck();
  }

  /** Cards whose details came inline (/nearest, or a cached copy replaced by fresh data) are rebuilt. */
  private refreshInlineInfo() {
    for (const b of this.branches) {
      if (b.details) {
        this.details[b.id] = b.details;
        this.info[b.id] = this.toInfo(b, b.details, false, false);
      }
    }
  }

  private updateAreaSearch() {
    if (!this.map || !this.userMovedMap || this.state !== 'ready' || this.offline) {
      return;
    }
    const c = this.map.getCenter();
    const from = this.searchCenter;
    const far = !from || OfficeService.distanceKm(from.lat, from.lng, c.lat, c.lng) >= AREA_SEARCH_MIN_KM;
    if (far !== this.showAreaSearch) {
      this.showAreaSearch = far;
      this.cdr.markForCheck();
    }
  }

  /**
   * «Buscar en esta zona»: the nearest branches around the map centre (one /nearest request).
   * Distances shown stay "from you" when the person's position is known.
   */
  public searchThisArea() {
    if (!this.map || this.areaSearching) {
      return;
    }
    const c = this.map.getCenter();
    this.areaSearching = true;
    this.cdr.markForCheck();
    this.loadSub?.unsubscribe();
    this.loadSub = this.office.branchesAround(c.lat, c.lng).subscribe({
      next: found => {
        const me = this.myPosition;
        const branches = found.map(b => ({
          ...b,
          distanceKm: me ? OfficeService.distanceKm(me.lat, me.lng, b.lat, b.lng) : null
        }));
        this.areaMode = true;
        this.searchCenter = { lat: c.lat, lng: c.lng };
        this.userMovedMap = false;
        this.showAreaSearch = false;
        this.userPicked = false;
        if (this.selectedId) {
          this.markers.get(this.selectedId)?.setIcon(this.branchIcon(false));
          this.markers.get(this.selectedId)?.setZIndexOffset(0);
        }
        this.selectedId = null;
        this.applyProgress({ branches, done: 1, total: 1, complete: true });
      },
      error: () => {
        this.areaSearching = false;
        this.cdr.markForCheck();
      },
      complete: () => {
        this.areaSearching = false;
        this.cdr.markForCheck();
      }
    });
  }

  public formatDistance(km: number): string {
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`;
  }

  private initMap(center: { lat: number, lng: number }) {
    if (this.map) {
      return;
    }
    this.map = L.map('branches-map', {
      center: [center.lat, center.lng],
      zoom: 14,
      zoomControl: false,
      attributionControl: true
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19
    }).addTo(this.map);
    // «Buscar en esta zona»: only moves made by the person count (code uses fitBounds/flyTo, not drag).
    this.map.on('dragstart', () => (this.userMovedMap = true));
    this.map.on('moveend', () => this.updateAreaSearch());
    // Bottom bar (on /branches): frosted glass while the map pans or zooms.
    this.map.on('movestart', () => this.setBarScrolling(true));
    this.map.on('moveend', () => this.setBarScrolling(false));
    if (!this.myPosition) {
      setTimeout(() => this.map?.invalidateSize(), 0);
      return;
    }
    // "You are here": pulsing dot.
    L.marker([this.myPosition.lat, this.myPosition.lng], {
      icon: L.divIcon({ className: 'me-marker', html: '<span class="me-marker__pulse"></span><span class="me-marker__dot"></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
      interactive: false,
      keyboard: false
    }).addTo(this.map);
    setTimeout(() => this.map?.invalidateSize(), 0);
  }

  /**
   * Branch pin. Selected: bigger, gold, drops in with a bounce, pulsing rings at the tip and a name label;
   * the rest stay green and step back (see `.has-selection` in the SCSS). Re-creating the icon replays the drop.
   */
  private branchIcon(selected: boolean, branch?: Branch): L.DivIcon {
    const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M6 10v7M10 10v7M14 10v7M18 10v7M3 20h18M12 4l9 4H3z"/></svg>';
    if (!selected) {
      return L.divIcon({
        className: 'branch-marker',
        html: `<span class="branch-marker__body"><span class="branch-marker__pin">${icon}</span></span>`,
        iconSize: [34, 42],
        iconAnchor: [17, 42] // the pin's tip points exactly at the branch
      });
    }
    const label = branch ? OfficesPage.escapeHtml(this.cardTitle(branch)) : '';
    return L.divIcon({
      className: 'branch-marker is-selected',
      html: '<span class="branch-marker__halo"></span><span class="branch-marker__halo branch-marker__halo--late"></span>'
        + '<span class="branch-marker__shadow"></span>'
        + `<span class="branch-marker__body"><span class="branch-marker__pin">${icon}</span></span>`
        + (label ? `<span class="branch-marker__label">${label}</span>` : ''),
      iconSize: [52, 64],
      iconAnchor: [26, 64]
    });
  }

  /** Branch names go into marker HTML: never trust them as markup. */
  static escapeHtml(text: string): string {
    return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
  }

  /**
   * The part of the map the person can actually see: between the hero and the card panel, left of the controls.
   * Returned as Leaflet paddings (px), measured on screen so it follows the real layout.
   */
  private visiblePadding(): { topLeft: L.PointTuple; bottomRight: L.PointTuple } {
    const mapEl = this.map?.getContainer();
    const box = mapEl?.getBoundingClientRect();
    if (!box || !box.height) {
      return { topLeft: [40, 100], bottomRight: [40, 410] };
    }
    const rect = (selector: string) => (document.querySelector(selector) as HTMLElement | null)?.getBoundingClientRect();
    const hero = rect('.hero');
    const panel = rect('.panel');
    const controls = rect('.controls');
    const top = Math.max(0, (hero?.bottom ?? box.top) - box.top) + FRAME_MARGIN;
    const bottom = Math.max(0, box.bottom - (panel?.top ?? box.bottom)) + FRAME_MARGIN;
    const right = Math.max(0, box.right - (controls?.left ?? box.right)) + FRAME_MARGIN;
    // A selected pin is 64px tall above its point plus the name label (~36px) → extra room at the top;
    // the label is centred on the pin and up to 200px wide → at least half of that on each side.
    const side = Math.max(FRAME_MARGIN, LABEL_HALF_WIDTH);
    // On short visible areas (large font, panel open) the label allowance shrinks, so the pin still lands
    // inside what the person sees instead of Leaflet giving up on an impossible padding.
    const labelRoom = Math.max(0, Math.min(100, box.height - top - bottom - 72));
    return { topLeft: [side, top + labelRoom], bottomRight: [Math.max(right, side), bottom] };
  }

  /** Flies so the branch (and the person, when close) sits inside the visible map area; then replays the pin drop. */
  private focusBranch(branch: Branch) {
    if (!this.map) {
      return;
    }
    const me = this.myPosition;
    const near = me && OfficeService.distanceKm(me.lat, me.lng, branch.lat, branch.lng) <= FRAME_WITH_ME_KM;
    const points: L.LatLngTuple[] = near ? [[branch.lat, branch.lng], [me.lat, me.lng]] : [[branch.lat, branch.lng]];
    const { topLeft, bottomRight } = this.visiblePadding();
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const options: L.FitBoundsOptions & L.ZoomPanOptions = {
      paddingTopLeft: topLeft, paddingBottomRight: bottomRight, maxZoom: BRANCH_ZOOM, animate: !reduce, duration: 0.9
    };
    const bounds = L.latLngBounds(points);
    // Drop the pin again once it is on screen, so the eye lands on it.
    this.map.once('moveend', () => {
      if (this.selectedId === branch.id) {
        this.markers.get(branch.id)?.setIcon(this.branchIcon(true, branch));
      }
    });
    if (reduce) {
      this.map.fitBounds(bounds, options);
    } else {
      this.map.flyToBounds(bounds, options);
    }
  }

  /** Adds only the new branches' markers (results arrive in batches); removes the ones no longer listed. */
  private drawMarkers() {
    if (!this.map) {
      return;
    }
    const ids = new Set(this.branches.map(b => b.id));
    this.markers.forEach((marker, id) => {
      if (!ids.has(id)) {
        marker.remove();
        this.markers.delete(id);
      }
    });
    this.branches.forEach(b => {
      if (this.markers.has(b.id)) {
        return;
      }
      const marker = L.marker([b.lat, b.lng], { icon: this.branchIcon(b.id === this.selectedId, b), title: b.name, alt: b.name, riseOnHover: true })
        .addTo(this.map)
        .on('click', () => this.select(b, false, true));
      this.markers.set(b.id, marker);
    });
  }

  private fitToBranches() {
    if (!this.map || !this.branches.length) {
      return;
    }
    // Area search: its 4 closest results. With location: me + the 3 nearest. Without: every branch.
    const points = (this.areaMode
      ? this.branches.slice(0, 4).map(b => [b.lat, b.lng])
      : this.myPosition
      ? [[this.myPosition.lat, this.myPosition.lng], ...this.branches.slice(0, 3).map(b => [b.lat, b.lng])]
      : this.branches.map(b => [b.lat, b.lng])) as L.LatLngTuple[];
    const { topLeft, bottomRight } = this.visiblePadding();
    this.map.fitBounds(L.latLngBounds(points), { paddingTopLeft: topLeft, paddingBottomRight: bottomRight, maxZoom: BRANCH_ZOOM });
  }

  /** Card tap → fly to the branch. Marker tap → highlight and scroll its card into view. */
  public select(branch: Branch, fly: boolean, fromMarker = false) {
    if (fly || fromMarker) {
      this.userPicked = true;
    }
    const previous = this.selectedId && this.selectedId !== branch.id ? this.markers.get(this.selectedId) : null;
    previous?.setIcon(this.branchIcon(false));
    previous?.setZIndexOffset(0);
    this.selectedId = branch.id;
    const marker = this.markers.get(branch.id);
    marker?.setIcon(this.branchIcon(true, branch));
    marker?.setZIndexOffset(1000);
    // Other pins step back while one is selected (CSS: .has-selection).
    this.map?.getContainer().classList.add('has-selection');
    if (fly) {
      this.userMovedMap = false; // flying to a card is not the person browsing the map
      this.focusBranch(branch); // zoom in/out and place it inside the visible map area
    } else if (fromMarker && this.map) {
      // The person is looking at the pin: only nudge the map if it sits under the hero or the panel.
      const { topLeft, bottomRight } = this.visiblePadding();
      this.map.panInside([branch.lat, branch.lng], { paddingTopLeft: topLeft, paddingBottomRight: bottomRight });
    }
    // The selected card is always brought fully into view, centered (card tap, marker tap or auto-select).
    setTimeout(() => this.revealCard(branch.id), 0);
    this.ensureDetails(branch);
    this.cdr.markForCheck();
  }

  /**
   * Scrolls only the carousel (never the page) so the card is centered.
   * Cards snap to their center (offices.page.scss), so this is also a resting snap point.
   */
  private revealCard(id: string) {
    const track = this.cardsRef?.nativeElement;
    const card = track?.querySelector<HTMLElement>(`#branch-${CSS.escape(id)}`);
    if (!track || !card) {
      return;
    }
    const target = card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2;
    const left = Math.max(0, Math.min(target, track.scrollWidth - track.clientWidth));
    if (Math.abs(track.scrollLeft - left) < 2) {
      return;
    }
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' });
  }

  public zoom(delta: number) {
    if (this.map) {
      delta > 0 ? this.map.zoomIn() : this.map.zoomOut();
    }
  }

  /** «Mi ubicación»: centers the person inside the visible map area (not behind the panel). */
  public recenter() {
    if (this.map && this.myPosition) {
      const { topLeft, bottomRight } = this.visiblePadding();
      this.map.flyToBounds(L.latLngBounds([[this.myPosition.lat, this.myPosition.lng]]), {
        paddingTopLeft: topLeft, paddingBottomRight: bottomRight, maxZoom: 15, duration: 0.6
      });
    }
  }

  /** Opens the phone's maps app with directions (Google Maps link works on Android and the web). */
  /**
   * «Cómo llegar» in the Maps app installed on the phone:
   * Android → geo: link (Google Maps, Waze… whatever the person uses; Android shows a chooser if several),
   * iOS → Apple Maps with directions, web → Google Maps in a new tab.
   */
  public directions(branch: Branch) {
    const { lat, lng } = branch;
    const label = encodeURIComponent(this.cardTitle(branch));
    const platform = Capacitor.getPlatform();
    if (platform === 'android') {
      window.location.href = `geo:${lat},${lng}?q=${lat},${lng}(${label})`;
    } else if (platform === 'ios') {
      window.location.href = `maps://?daddr=${lat},${lng}&q=${label}`;
    } else {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank', 'noopener');
    }
  }

  /** "Col. Lindavista" from "9030 COL. LINDAVISTA". */
  public cardTitle(branch: Branch): string {
    return OfficeService.displayName(branch.name).title || branch.name;
  }

  /** "9030" from "9030 COL. LINDAVISTA" ('' when the name has no number). */
  public cardCode(branch: Branch): string {
    return OfficeService.displayName(branch.name).code;
  }

  /** Cards scrolled by hand: load details for the one now in view and the next. */
  public onCardsScroll() {
    this.pulseBarScrolling();
    const el = this.cardsRef?.nativeElement;
    const first = el?.querySelector('.card') as HTMLElement | null;
    if (!el || !first) {
      return;
    }
    const step = first.offsetWidth + 12; // card width + gap
    const index = Math.round(el.scrollLeft / Math.max(step, 1));
    this.visibleBranches.slice(index, index + 2).forEach(b => this.ensureDetails(b, false));
  }

  /** Keeps the map rail (and the bar's floating button) above the panel, whose height changes by state. */
  private watchBarLayout() {
    if (this.panelObserver || typeof ResizeObserver === 'undefined') {
      this.measureBarLayout();
      return;
    }
    this.panelObserver = new ResizeObserver(() => this.measureBarLayout());
    const panel = this.panelRef?.nativeElement;
    if (panel) {
      this.panelObserver.observe(panel);
    }
    this.measureBarLayout();
  }

  /** The summary row (collapsed) uses the selected branch, or the nearest one. */
  get peekBranch(): Branch | null {
    return this.visibleBranches.find(b => b.id === this.selectedId) ?? this.visibleBranches[0] ?? null;
  }

  /** The panel can only collapse when it shows branches (states keep their message on screen). */
  get canCollapse(): boolean {
    return this.state === 'ready' && this.branches.length > 0;
  }

  public togglePanel(collapse = !this.panelCollapsed) {
    if (!this.canCollapse || collapse === this.panelCollapsed) {
      return;
    }
    this.panelCollapsed = collapse;
    this.cdr.markForCheck();
    // Expanding covers part of the map again: keep the selected pin in sight once the panel has grown.
    setTimeout(() => {
      this.map?.invalidateSize();
      const branch = this.peekBranch;
      if (!collapse && branch && this.map) {
        const { topLeft, bottomRight } = this.visiblePadding();
        this.map.panInside([branch.lat, branch.lng], { paddingTopLeft: topLeft, paddingBottomRight: bottomRight });
      }
    }, PANEL_TOGGLE_MS + 20);
  }

  public onGripStart(event: TouchEvent) {
    this.gripStartY = event.touches?.[0]?.clientY ?? null;
  }

  /** Swipe down on the grip collapses, swipe up expands; a tap is handled by (click). */
  public onGripEnd(event: TouchEvent) {
    const start = this.gripStartY;
    this.gripStartY = null;
    const end = event.changedTouches?.[0]?.clientY;
    if (start === null || end === undefined || Math.abs(end - start) < 24) {
      return;
    }
    event.preventDefault(); // the swipe already decided: no extra click toggling it back
    this.togglePanel(end > start);
  }

  private stopBarLayout() {
    this.panelObserver?.disconnect();
    this.panelObserver = null;
    if (this.cardsScrollTimer) {
      clearTimeout(this.cardsScrollTimer);
      this.cardsScrollTimer = null;
    }
  }

  private measureBarLayout() {
    const panel = this.panelRef?.nativeElement;
    const hero = this.heroRef?.nativeElement;
    const bar = this.barRef?.nativeElement?.querySelector('.bar') as HTMLElement | null;
    if (!panel || (this.fromMenu && !bar)) {
      return;
    }
    const next = mapLayout(panel.getBoundingClientRect().top, hero?.getBoundingClientRect().bottom ?? 0,
      window.innerHeight, bar ? bar.getBoundingClientRect().top : null);
    const prev = this.layout;
    if (!prev || Object.keys(next).some(k => next[k as keyof MapLayout] !== prev[k as keyof MapLayout])) {
      this.layout = next;
      // Zoneless app: ResizeObserver callbacks run outside template events.
      this.cdr.markForCheck();
    }
  }

  private setBarScrolling(moving: boolean) {
    if (!this.fromMenu || this.barScrolling === moving) {
      return;
    }
    this.barScrolling = moving;
    // Leaflet events run outside Angular's template events (zoneless).
    this.cdr.markForCheck();
  }

  /** The cards have no «scroll end» event: treat a short pause as the end. */
  private pulseBarScrolling() {
    if (!this.fromMenu) {
      return;
    }
    this.setBarScrolling(true);
    if (this.cardsScrollTimer) {
      clearTimeout(this.cardsScrollTimer);
    }
    this.cardsScrollTimer = setTimeout(() => {
      this.cardsScrollTimer = null;
      this.setBarScrolling(false);
    }, CARDS_SCROLL_IDLE_MS);
  }

  /** Loads /services and /address once per branch (the service caches them); the card shows a skeleton meanwhile. */
  private ensureDetails(branch: Branch, prefetchNext = true) {
    const id = branch.id;
    if (branch.details) {
      // /nearest already sent services, schedule and address: nothing to request.
      this.details[id] = branch.details;
      this.info[id] = this.toInfo(branch, branch.details, false, false);
      return;
    }
    if (this.info[id] && !this.info[id].failed) {
      return;
    }
    this.info[id] = this.toInfo(branch, null, true, false);
    this.office.getDetails(branch.officeId, branch.address)
      .then(details => {
        this.details[id] = details;
        this.info[id] = this.toInfo(branch, details, false, false);
      })
      .catch(() => {
        this.info[id] = this.toInfo(branch, null, false, true);
      })
      .finally(() => this.cdr.markForCheck());
    // Prefetch only the next card (one step, no cascade) so a swipe shows it ready.
    const next = prefetchNext ? this.visibleBranches[this.visibleBranches.findIndex(b => b.id === id) + 1] : null;
    if (next && !this.info[next.id]) {
      this.ensureDetails(next, false);
    }
  }

  private toInfo(branch: Branch, d: OfficeDetails | null, loading: boolean, failed: boolean): CardInfo {
    // Customer-service hours first (what a visitor needs), then the structured weekly schedule from
    // /nearest, then office hours. Open/closed is computed from the SAME schedule that is shown.
    const publicWeek = parseOpeningHours(d?.publicHours ?? null);
    const week = publicWeek ?? d?.schedule ?? parseOpeningHours(d?.officeHours ?? null);
    const hoursLabel = !week ? '' : publicWeek ? 'Customer service' : d?.schedule ? 'Opening hours' : 'Office hours';
    const status = openState(week, new Date());
    const summary = summarizeWeek(week, day => this.shortDay(day));
    return {
      loading,
      failed,
      ...this.statusTexts(status),
      kind: d?.kind ?? '',
      services: d?.services ?? [],
      address: d?.address || branch.address || '',
      reference: d?.reference ?? '',
      status,
      hoursSummary: summary,
      hoursGroups: summary ? summary.split(' · ') : [],
      hoursLabel
    };
  }

  private statusTexts(status: OpenState): Pick<CardInfo, 'tone' | 'statusLabel' | 'statusDetail'> {
    const t = (key: string, params?: Record<string, string>) => this.translate.instant(key, params) as string;
    if (status.kind === 'open') {
      return {
        tone: status.closingSoon ? 'soon' : 'open',
        statusLabel: t(status.closingSoon ? 'Closing soon' : 'Open now'),
        statusDetail: t('Closes at {{time}}', { time: formatMinutes(status.closesAt) })
      };
    }
    if (status.kind === 'closed') {
      const time = formatMinutes(status.opensAt);
      const detail = status.inDays === 0 ? t('Opens today at {{time}}', { time })
        : status.inDays === 1 ? t('Opens tomorrow at {{time}}', { time })
          : t('Opens {{day}} at {{time}}', { day: this.longDay(status.day), time });
      return { tone: 'closed', statusLabel: t('Closed'), statusDetail: detail };
    }
    return { tone: 'unknown', statusLabel: t('Hours not available'), statusDetail: '' };
  }

  private refreshStatuses() {
    const branches = new Map(this.branches.map(b => [b.id, b]));
    Object.keys(this.info).forEach(id => {
      const b = branches.get(id);
      if (b && !this.info[id].loading) {
        this.info[id] = this.toInfo(b, this.details[id] ?? null, false, this.info[id].failed);
      }
    });
    this.cdr.markForCheck();
  }

  /** "Lun", "Sáb" in the app language (a Sunday-based reference week). */
  private shortDay(day: number): string {
    const lang = this.translate.currentLang || this.translate.defaultLang || 'es';
    const name = new Date(Date.UTC(2026, 0, 4 + day, 12)).toLocaleDateString(lang === 'en' ? 'en-US' : 'es-MX', { weekday: 'short', timeZone: 'UTC' });
    const clean = name.replace('.', '');
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  /** "lunes" / "Monday" for «Abre el lunes a las 08:00». */
  public longDay(day: number): string {
    const lang = this.translate.currentLang || this.translate.defaultLang || 'es';
    return new Date(Date.UTC(2026, 0, 4 + day, 12)).toLocaleDateString(lang === 'en' ? 'en-US' : 'es-MX', { weekday: 'long', timeZone: 'UTC' });
  }

  public time(minutes: number): string {
    return formatMinutes(minutes);
  }

  public trackById(_: number, b: Branch) {
    return b.id;
  }

  private setState(state: ViewState) {
    this.state = state;
    this.cdr.markForCheck();
  }
}
