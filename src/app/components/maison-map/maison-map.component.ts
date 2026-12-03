import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import type { MaisonPassage, StatutMaison } from '../../models/comite.models';
import { TourneeStoreService } from '../../services/tournee-store.service';
import { couleurStatut, formatMontant, labelStatut } from '../../utils/maison-presentation';

const ICONES_PAR_STATUT: Record<StatutMaison, string> = {
  NonVisitee: 'icons/map/maison-a-visiter.png',
  Absent: 'icons/map/maison-absent.png',
  Refus: 'icons/map/maison-pas-de-don.png',
  Don: 'icons/map/maison-don-recu.png',
};

const ZOOM_MIN_ICONES = 16;
const NOMBRE_MAISONS_AVANT_ZOOM_REQUIS = 100;
const TRANSPARENT_TILE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

@Component({
  selector: 'app-maison-map',
  imports: [CommonModule],
  template: `
    <div class="relative h-full w-full overflow-hidden">
      <div #mapContainer class="h-full w-full"></div>

      <!-- Pile de contrôles unique en haut à droite (Zoom, GPS, Recentrer) -->
      <div class="pointer-events-none absolute top-3 right-3 z-[500] flex flex-col gap-2">
        <div
          class="pointer-events-auto flex flex-col overflow-hidden rounded-2xl border border-white/75 bg-white/95 shadow-md backdrop-blur"
        >
          <button
            type="button"
            class="flex h-10 w-10 items-center justify-center border-b border-[#E3EAE5] text-lg font-bold text-[#1F3028] transition hover:bg-[#F5F7F4] active:bg-[#E7F0EB]"
            title="Zoomer"
            aria-label="Zoomer sur la carte"
            (click)="zoomIn()"
          >
            +
          </button>
          <button
            type="button"
            class="flex h-10 w-10 items-center justify-center text-lg font-bold text-[#1F3028] transition hover:bg-[#F5F7F4] active:bg-[#E7F0EB]"
            title="Dézoomer"
            aria-label="Dézoomer sur la carte"
            (click)="zoomOut()"
          >
            −
          </button>
        </div>

        <button
          type="button"
          class="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-2xl border border-white/75 bg-white/95 text-[#1F3028] shadow-md backdrop-blur transition hover:bg-white active:scale-95"
          title="Ma position GPS"
          aria-label="Me localiser sur la carte"
          [disabled]="localisationEnCours()"
          (click)="localiserUtilisateur()"
        >
          @if (localisationEnCours()) {
            <span class="h-4 w-4 animate-spin rounded-full border-2 border-[#28704F] border-t-transparent"></span>
          } @else {
            <svg class="h-5 w-5 text-[#28704F]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 3v3m0 12v3m9-9h-3M6 12H3m15.364 0a6.364 6.364 0 1 1-12.728 0 6.364 6.364 0 0 1 12.728 0Z" />
              <circle cx="12" cy="12" r="2" fill="currentColor" />
            </svg>
          }
        </button>

        <button
          type="button"
          class="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-2xl border border-white/75 bg-white/95 text-[#1F3028] shadow-md backdrop-blur transition hover:bg-white active:scale-95"
          title="Recentrer sur Susmiou"
          aria-label="Recentrer sur le village"
          (click)="recentrerVillage()"
        >
          <svg class="h-5 w-5 text-[#1F3028]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" />
          </svg>
        </button>
      </div>

      <!-- Indicateur zoom / légende en bas, au-dessus de l'attribution -->
      <div class="pointer-events-none absolute inset-x-3 bottom-6 z-[500] flex flex-col items-center gap-1.5">
        @if (!maisonsVisibles()) {
          <div class="max-w-full rounded-full bg-[#1F3028]/88 px-3 py-1 text-center text-[11px] font-semibold text-white shadow">
            Zoomez pour afficher toutes les maisons
          </div>
        }

        @if (store.maisonsPassages().length > 0) {
          <div class="max-w-full truncate rounded-full bg-white/92 px-3 py-1 text-center text-[11px] font-semibold text-[#1F3028] shadow backdrop-blur">
            <span class="sm:hidden">{{ nombreAssociees() }}/{{ store.maisonsPassages().length }} maisons reliées</span>
            <span class="hidden sm:inline">
              {{ nombreAssociees() }}/{{ store.maisonsPassages().length }} maisons reliées · zones colorées cliquables
            </span>
          </div>
        }

        @if (erreurGps()) {
          <div class="max-w-full rounded-full bg-[#B54745]/95 px-3 py-1 text-center text-[11px] font-semibold text-white shadow">
            {{ erreurGps() }}
          </div>
        }
      </div>
    </div>
  `,
})
export class MaisonMapComponent implements OnDestroy {
  protected readonly store = inject(TourneeStoreService);

  readonly visible = input(true);
  readonly focusMaison = input<MaisonPassage | null>(null);
  readonly selectMaison = output<MaisonPassage>();

  private readonly mapContainer = viewChild.required<ElementRef<HTMLElement>>('mapContainer');

  protected readonly zoomActuel = signal(16);
  protected readonly localisationEnCours = signal(false);
  protected readonly erreurGps = signal<string | null>(null);

  protected readonly nombreAssociees = computed(
    () => this.store.batimentsAssocies().maisonsAssociees.size,
  );
  protected readonly maisonsVisibles = computed(
    () =>
      this.store.maisonsPassages().length <= NOMBRE_MAISONS_AVANT_ZOOM_REQUIS ||
      this.zoomActuel() >= ZOOM_MIN_ICONES,
  );

  private map: L.Map | null = null;
  private polygonsLayer: L.LayerGroup | null = null;
  private markersLayer: L.LayerGroup | null = null;
  private userMarker: L.CircleMarker | null = null;
  private userAccuracyCircle: L.Circle | null = null;
  private initialBoundsFitted = false;
  private iconCache = new Map<StatutMaison, L.Icon>();

  constructor() {
    afterNextRender(() => {
      this.initMap();
    });

    effect(() => {
      const { batiments, maisonsAssociees } = this.store.batimentsAssocies();
      const maisons = this.store.maisonsPassages();
      const showMarkers = this.maisonsVisibles();
      const bounds = this.store.bounds();

      if (!this.map) {
        return;
      }

      if (bounds && !this.initialBoundsFitted) {
        const villageBounds = L.latLngBounds(
          [bounds.minLat, bounds.minLon],
          [bounds.maxLat, bounds.maxLon],
        );
        this.map.fitBounds(villageBounds, { padding: [32, 32], maxZoom: 17 });
        this.map.setMaxBounds(villageBounds.pad(0.35));
        this.initialBoundsFitted = true;
      }

      this.renderPolygons(batiments);
      this.renderMarkers(maisons, maisonsAssociees, showMarkers);
    });

    effect(() => {
      const isVisible = this.visible();
      if (isVisible && this.map) {
        setTimeout(() => this.map?.invalidateSize(), 60);
      }
    });

    effect(() => {
      const target = this.focusMaison();
      if (target && this.map) {
        this.map.flyTo([target.latitude, target.longitude], 18, { duration: 0.6 });
      }
    });
  }

  ngOnDestroy(): void {
    this.map?.remove();
    this.map = null;
  }

  private initMap(): void {
    const container = this.mapContainer().nativeElement;

    const map = L.map(container, {
      center: [43.3155, -0.775],
      zoom: 16,
      minZoom: 14,
      maxZoom: 20,
      zoomControl: false,
      attributionControl: false,
    });

    L.control.attribution({ position: 'bottomright', prefix: false }).addTo(map);

    L.tileLayer('tiles/{z}/{x}/{y}.jpg', {
      minZoom: 14,
      maxNativeZoom: 18,
      maxZoom: 20,
      errorTileUrl: TRANSPARENT_TILE,
      attribution: '© IGN BD ORTHO · Susmiou',
    }).addTo(map);

    this.polygonsLayer = L.layerGroup().addTo(map);
    this.markersLayer = L.layerGroup().addTo(map);

    this.zoomActuel.set(map.getZoom());
    map.on('zoomend', () => {
      this.zoomActuel.set(map.getZoom());
    });

    this.map = map;

    const bounds = this.store.bounds();
    if (bounds) {
      const villageBounds = L.latLngBounds(
        [bounds.minLat, bounds.minLon],
        [bounds.maxLat, bounds.maxLon],
      );
      map.fitBounds(villageBounds, { padding: [32, 32], maxZoom: 17 });
      map.setMaxBounds(villageBounds.pad(0.35));
      this.initialBoundsFitted = true;
    }

    const { batiments, maisonsAssociees } = this.store.batimentsAssocies();
    this.renderPolygons(batiments);
    this.renderMarkers(this.store.maisonsPassages(), maisonsAssociees, this.maisonsVisibles());
  }

  private renderPolygons(
    batiments: ReturnType<TourneeStoreService['batimentsAssocies']>['batiments'],
  ): void {
    if (!this.polygonsLayer) {
      return;
    }
    this.polygonsLayer.clearLayers();

    for (const { batiment, maison } of batiments) {
      const latLngRings = batiment.anneaux.map((ring) =>
        ring.map(([lon, lat]) => [lat, lon] as L.LatLngTuple),
      );
      const couleur = maison ? couleurStatut(maison.statut) : null;

      const polygon = L.polygon(latLngRings, {
        color: couleur ?? 'rgba(255, 255, 255, 0.72)',
        weight: couleur ? 2.2 : 1,
        opacity: couleur ? 0.95 : 0.7,
        fillColor: couleur ?? '#FFFFFF',
        fillOpacity: couleur ? 0.36 : 0.08,
        interactive: maison !== null,
      });

      if (maison) {
        polygon.bindTooltip(
          `<strong>${maison.numero} ${maison.rue}</strong><br>${labelStatut(maison.statut)} · ${formatMontant(maison.montant)}`,
          { direction: 'top', sticky: true },
        );
        polygon.on('click', () => {
          this.selectMaison.emit(maison);
        });
      }

      polygon.addTo(this.polygonsLayer);
    }
  }

  private getMarkerIcon(statut: StatutMaison): L.Icon {
    let icon = this.iconCache.get(statut);
    if (!icon) {
      icon = L.icon({
        iconUrl: ICONES_PAR_STATUT[statut],
        iconSize: [30, 36],
        iconAnchor: [15, 36],
        tooltipAnchor: [0, -32],
      });
      this.iconCache.set(statut, icon);
    }
    return icon;
  }

  private renderMarkers(
    maisons: readonly MaisonPassage[],
    maisonsAssociees: Set<string>,
    showMarkers: boolean,
  ): void {
    if (!this.markersLayer) {
      return;
    }
    this.markersLayer.clearLayers();

    if (!showMarkers) {
      return;
    }

    for (const maison of maisons) {
      if (maisonsAssociees.has(maison.id)) {
        continue;
      }

      const marker = L.marker([maison.latitude, maison.longitude], {
        icon: this.getMarkerIcon(maison.statut),
        title: `${maison.numero} ${maison.rue}`,
        alt: `${maison.numero} ${maison.rue}, ${labelStatut(maison.statut)}`,
      });

      marker.bindTooltip(
        `<strong>${maison.numero} ${maison.rue}</strong><br>${labelStatut(maison.statut)} · ${formatMontant(maison.montant)}`,
        { direction: 'top' },
      );

      marker.on('click', () => {
        this.selectMaison.emit(maison);
      });

      marker.addTo(this.markersLayer);
    }
  }

  protected zoomIn(): void {
    this.map?.zoomIn();
  }

  protected zoomOut(): void {
    this.map?.zoomOut();
  }

  protected recentrerVillage(): void {
    const bounds = this.store.bounds();
    if (!this.map || !bounds) {
      return;
    }
    const villageBounds = L.latLngBounds(
      [bounds.minLat, bounds.minLon],
      [bounds.maxLat, bounds.maxLon],
    );
    this.map.fitBounds(villageBounds, { padding: [32, 32], maxZoom: 17 });
  }

  protected localiserUtilisateur(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.erreurGps.set('Géolocalisation non disponible sur cet appareil.');
      return;
    }

    this.localisationEnCours.set(true);
    this.erreurGps.set(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.localisationEnCours.set(false);
        if (!this.map) {
          return;
        }
        const latLng: L.LatLngTuple = [position.coords.latitude, position.coords.longitude];

        this.userMarker?.remove();
        this.userAccuracyCircle?.remove();

        this.userAccuracyCircle = L.circle(latLng, {
          radius: Math.min(position.coords.accuracy, 80),
          color: '#2563EB',
          weight: 1,
          fillColor: '#3B82F6',
          fillOpacity: 0.16,
          interactive: false,
        }).addTo(this.map);

        this.userMarker = L.circleMarker(latLng, {
          radius: 7,
          color: '#FFFFFF',
          weight: 2.5,
          fillColor: '#2563EB',
          fillOpacity: 1,
          interactive: false,
        }).addTo(this.map);

        this.map.flyTo(latLng, 18, { duration: 0.6 });
      },
      () => {
        this.localisationEnCours.set(false);
        this.erreurGps.set('Position GPS indisponible ou refusée.');
        setTimeout(() => this.erreurGps.set(null), 4000);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
    );
  }
}
