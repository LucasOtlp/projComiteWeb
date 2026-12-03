import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  isDevMode,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import type { BatimentAssocie, MaisonPassage, StatutMaison } from '../../models/comite.models';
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
  templateUrl: './maison-map.component.html',
})
export class MaisonMapComponent implements OnDestroy {
  protected readonly store = inject(TourneeStoreService);
  protected readonly editionLiaisonsDisponible = isDevMode();

  readonly visible = input(true);
  readonly focusMaison = input<MaisonPassage | null>(null);
  readonly selectMaison = output<MaisonPassage>();

  private readonly mapContainer = viewChild.required<ElementRef<HTMLElement>>('mapContainer');

  protected readonly zoomActuel = signal(16);
  protected readonly localisationEnCours = signal(false);
  protected readonly erreurGps = signal<string | null>(null);
  protected readonly modeEditionLiaisons = signal(false);
  protected readonly maisonChoisie = signal<string | null>(null);
  protected readonly batimentChoisi = signal<string | null>(null);
  protected readonly messageEdition = signal('');

  protected readonly nombreAssociees = computed(
    () => this.store.batimentsAssocies().maisonsAssociees.size,
  );
  protected readonly maisonChoisieLabel = computed(() => {
    const id = this.maisonChoisie();
    const maison = this.store.maisonsPassages().find((item) => item.id === id);
    return maison ? `${maison.numero} ${maison.rue}` : null;
  });
  protected readonly batimentChoisiInfo = computed(() => {
    const id = this.batimentChoisi();
    return (
      this.store
        .batimentsAssocies()
        .batiments.find((item) => item.batiment.id === id) ?? null
    );
  });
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
      const editMode = this.modeEditionLiaisons();
      const selectedHouseId = this.maisonChoisie();
      const selectedBuildingId = this.batimentChoisi();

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

      this.renderPolygons(batiments, editMode, selectedBuildingId);
      this.renderMarkers(maisons, maisonsAssociees, showMarkers, editMode, selectedHouseId);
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
    this.renderPolygons(batiments, this.modeEditionLiaisons(), this.batimentChoisi());
    this.renderMarkers(
      this.store.maisonsPassages(),
      maisonsAssociees,
      this.maisonsVisibles(),
      this.modeEditionLiaisons(),
      this.maisonChoisie(),
    );
  }

  private renderPolygons(
    batiments: BatimentAssocie[],
    editMode: boolean,
    selectedBuildingId: string | null,
  ): void {
    if (!this.polygonsLayer) {
      return;
    }
    this.polygonsLayer.clearLayers();

    for (const { batiment, maison } of batiments) {
      const latLngRings = batiment.anneaux.map((ring) =>
        ring.map(([lon, lat]) => [lat, lon] as L.LatLngTuple),
      );
      const selected = batiment.id === selectedBuildingId;
      const couleur = selected ? '#2563EB' : maison ? couleurStatut(maison.statut) : null;

      const polygon = L.polygon(latLngRings, {
        color: couleur ?? 'rgba(255, 255, 255, 0.72)',
        weight: selected ? 4 : couleur ? 2.2 : 1,
        opacity: couleur ? 0.95 : 0.7,
        fillColor: couleur ?? '#FFFFFF',
        fillOpacity: selected ? 0.5 : couleur ? 0.36 : 0.08,
        interactive: maison !== null || editMode,
      });

      if (maison) {
        polygon.bindTooltip(
          `<strong>${maison.numero} ${maison.rue}</strong><br>${labelStatut(maison.statut)} · ${formatMontant(maison.montant)}`,
          { direction: 'top', sticky: true },
        );
      } else if (editMode) {
        polygon.bindTooltip('Bâtiment sans adresse reliée', { direction: 'top', sticky: true });
      }

      polygon.on('click', () => this.onPolygonClick(batiment.id, maison));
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
    editMode: boolean,
    selectedHouseId: string | null,
  ): void {
    if (!this.markersLayer) {
      return;
    }
    this.markersLayer.clearLayers();

    if (!showMarkers && !editMode) {
      return;
    }

    for (const maison of maisons) {
      if (maisonsAssociees.has(maison.id) && !editMode) {
        continue;
      }

      const marker = L.marker([maison.latitude, maison.longitude], {
        icon: this.getMarkerIcon(maison.statut),
        zIndexOffset: maison.id === selectedHouseId ? 1000 : 0,
        title: `${maison.numero} ${maison.rue}`,
        alt: `${maison.numero} ${maison.rue}, ${labelStatut(maison.statut)}`,
      });

      marker.bindTooltip(
        `<strong>${maison.numero} ${maison.rue}</strong><br>${labelStatut(maison.statut)} · ${formatMontant(maison.montant)}`,
        { direction: 'top' },
      );

      marker.on('click', () => this.onMarkerClick(maison));

      marker.addTo(this.markersLayer);
    }
  }

  protected demarrerEditionLiaisons(): void {
    if (!this.editionLiaisonsDisponible) {
      return;
    }

    this.modeEditionLiaisons.set(true);
    this.maisonChoisie.set(null);
    this.batimentChoisi.set(null);
    this.messageEdition.set('');
  }

  protected terminerEditionLiaisons(): void {
    this.modeEditionLiaisons.set(false);
    this.maisonChoisie.set(null);
    this.batimentChoisi.set(null);
    this.messageEdition.set('');
  }

  protected annulerSelectionEdition(): void {
    this.maisonChoisie.set(null);
    this.batimentChoisi.set(null);
    this.messageEdition.set('Sélection annulée. Choisissez une maison et un polygone.');
  }

  protected delierBatimentChoisi(): void {
    const batimentId = this.batimentChoisi();
    if (!batimentId) {
      return;
    }

    this.store.delierBatiment(batimentId);
    this.batimentChoisi.set(null);
    this.messageEdition.set('Maison déliée du polygone.');
  }

  protected supprimerBatimentChoisi(): void {
    const batimentId = this.batimentChoisi();
    if (
      !batimentId ||
      !window.confirm('Supprimer ce polygone du GeoJSON exporté ? Cette action ne peut pas être annulée ici.')
    ) {
      return;
    }

    this.store.supprimerBatiment(batimentId);
    this.batimentChoisi.set(null);
    this.messageEdition.set('Polygone supprimé. Pensez à télécharger le GeoJSON pour conserver le changement.');
  }

  protected telechargerGeoJson(): void {
    try {
      const json = this.store.genererGeoJsonBatiments();
      const blob = new Blob([json], { type: 'application/geo+json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'batiments-64.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.store.marquerGeoJsonBatimentsTelecharge();
      this.messageEdition.set(
        'GeoJSON téléchargé. Remplacez public/data/batiments-64.json par ce fichier.',
      );
    } catch (error) {
      this.messageEdition.set(
        error instanceof Error ? error.message : 'Impossible de générer le GeoJSON.',
      );
    }
  }

  private onMarkerClick(maison: MaisonPassage): void {
    if (!this.modeEditionLiaisons()) {
      this.selectMaison.emit(maison);
      return;
    }

    const batimentId = this.batimentChoisi();
    if (batimentId) {
      this.lierSelection(maison.id, batimentId);
      return;
    }

    this.maisonChoisie.set(maison.id);
    this.messageEdition.set(`${maison.numero} ${maison.rue} sélectionnée. Cliquez sur son polygone.`);
  }

  private onPolygonClick(batimentId: string, maison: MaisonPassage | null): void {
    if (!this.modeEditionLiaisons()) {
      if (maison) {
        this.selectMaison.emit(maison);
      }
      return;
    }

    const maisonId = this.maisonChoisie();
    if (maisonId) {
      this.lierSelection(maisonId, batimentId);
      return;
    }

    this.batimentChoisi.set(batimentId);
    this.messageEdition.set(
      maison
        ? `Polygone de ${maison.numero} ${maison.rue} sélectionné. Choisissez une maison pour le relier.`
        : 'Polygone sélectionné. Choisissez une maison pour le relier.',
    );
  }

  private lierSelection(maisonId: string, batimentId: string): void {
    try {
      this.store.lierMaisonBatiment(maisonId, batimentId);
      const maison = this.store.maisonsPassages().find((item) => item.id === maisonId);
      this.messageEdition.set(
        maison ? `${maison.numero} ${maison.rue} reliée au polygone.` : 'Liaison enregistrée.',
      );
      this.maisonChoisie.set(null);
      this.batimentChoisi.set(null);
    } catch (error) {
      this.messageEdition.set(
        error instanceof Error ? error.message : 'Impossible d’enregistrer cette liaison.',
      );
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
