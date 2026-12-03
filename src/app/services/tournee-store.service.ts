import { Injectable, computed, inject, signal } from '@angular/core';
import type {
  CsvImportPreview,
  BatimentGeoJson,
  Maison,
  MaisonPassage,
  Passage,
  StatutMaison,
  Tournee,
} from '../models/comite.models';
import { associerBatimentsAuxMaisons, serializeBatimentsGeoJson } from '../utils/batiment-data';
import { estDejaPasse } from '../utils/maison-presentation';
import { CsvService, buildPassageKey } from './csv.service';
import { IndexedDbService } from './indexed-db.service';
import { VillageDataService, type VillageBounds } from './village-data.service';

@Injectable({ providedIn: 'root' })
export class TourneeStoreService {
  private readonly villageData = inject(VillageDataService);
  private readonly indexedDb = inject(IndexedDbService);
  private readonly csvService = inject(CsvService);

  private readonly _chargement = signal(true);
  private readonly _erreur = signal<string | null>(null);
  private readonly _maisons = signal<Maison[]>([]);
  private readonly _batiments = signal<BatimentGeoJson[]>([]);
  private readonly _batimentsGeoJsonSource = signal<unknown>(null);
  private readonly _modificationsBatiments = signal(false);
  private readonly _bounds = signal<VillageBounds | null>(null);
  private readonly _tournees = signal<Tournee[]>([]);
  private readonly _passages = signal<Passage[]>([]);
  private readonly _anneeActive = signal<number>(new Date().getFullYear());

  readonly chargement = this._chargement.asReadonly();
  readonly erreur = this._erreur.asReadonly();
  readonly maisons = this._maisons.asReadonly();
  readonly modificationsBatiments = this._modificationsBatiments.asReadonly();
  readonly bounds = this._bounds.asReadonly();
  readonly tournees = this._tournees.asReadonly();
  readonly anneeActive = this._anneeActive.asReadonly();

  readonly passagesMapActive = computed(() => {
    const annee = this._anneeActive();
    const map = new Map<string, Passage>();
    for (const passage of this._passages()) {
      if (passage.annee === annee) {
        map.set(passage.maisonId, passage);
      }
    }
    return map;
  });

  readonly maisonsPassages = computed<MaisonPassage[]>(() => {
    const annee = this._anneeActive();
    const passagesMap = this.passagesMapActive();

    return this._maisons().map((maison) => {
      const passage = passagesMap.get(maison.id);
      return {
        ...maison,
        annee,
        statut: passage?.statut ?? 'NonVisitee',
        montant: passage?.montant ?? 0,
        dateModification: passage?.dateModification ?? null,
      };
    });
  });

  readonly batimentsAssocies = computed(() => {
    return associerBatimentsAuxMaisons(this._batiments(), this.maisonsPassages());
  });

  readonly stats = computed(() => {
    const liste = this.maisonsPassages();
    let totalRecolte = 0;
    let maisonsVisitees = 0;
    let nombreDons = 0;
    let nombreAbsents = 0;
    let nombreRefus = 0;

    for (const maison of liste) {
      totalRecolte += maison.montant;
      if (estDejaPasse(maison.statut)) {
        maisonsVisitees++;
      }
      if (maison.statut === 'Don') {
        nombreDons++;
      } else if (maison.statut === 'Absent') {
        nombreAbsents++;
      } else if (maison.statut === 'Refus') {
        nombreRefus++;
      }
    }

    return {
      totalRecolte,
      maisonsVisitees,
      nombreMaisons: liste.length,
      nombreDons,
      nombreAbsents,
      nombreRefus,
      nombreNonVisitees: liste.length - maisonsVisitees,
    };
  });

  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    await this.charger();
    this.initialized = true;
  }

  async charger(): Promise<void> {
    this._chargement.set(true);
    this._erreur.set(null);

    try {
      const [dataset, persisted] = await Promise.all([
        this.villageData.loadDataset(),
        this.indexedDb.getAllState(),
      ]);

      this._maisons.set(dataset.maisons);
      this._batiments.set(dataset.batiments);
      this._batimentsGeoJsonSource.set(dataset.batimentsGeoJsonSource);
      this._bounds.set(dataset.bounds);

      let tournees = persisted.tournees;
      let anneeActive = persisted.anneeActive;

      if (tournees.length === 0) {
        const anneeCourante = new Date().getFullYear();
        const tourneeInitiale: Tournee = {
          annee: anneeCourante,
          dateCreation: new Date().toISOString(),
        };
        await this.indexedDb.createTournee(tourneeInitiale, true);
        tournees = [tourneeInitiale];
        anneeActive = anneeCourante;
      } else if (
        anneeActive === null ||
        !tournees.some((tournee) => tournee.annee === anneeActive)
      ) {
        anneeActive = tournees[0].annee;
        await this.indexedDb.saveAnneeActive(anneeActive);
      }

      this._tournees.set(tournees);
      this._passages.set(persisted.passages);
      this._anneeActive.set(anneeActive);
    } catch (error) {
      this._erreur.set(
        error instanceof Error ? error.message : 'Impossible de charger les données locales.',
      );
    } finally {
      this._chargement.set(false);
    }
  }

  async changerAnnee(annee: number): Promise<void> {
    if (!this._tournees().some((tournee) => tournee.annee === annee)) {
      return;
    }
    this._anneeActive.set(annee);
    await this.indexedDb.saveAnneeActive(annee);
  }

  async creerTournee(annee: number): Promise<void> {
    if (!Number.isInteger(annee) || annee < 1900 || annee > 9999) {
      throw new Error('Saisissez une année valide (ex. 2027).');
    }
    if (this._tournees().some((tournee) => tournee.annee === annee)) {
      throw new Error(`La tournée ${annee} existe déjà.`);
    }

    const nouvelleTournee: Tournee = {
      annee,
      dateCreation: new Date().toISOString(),
    };
    await this.indexedDb.createTournee(nouvelleTournee, true);

    this._tournees.update((liste) =>
      [...liste, nouvelleTournee].sort((a, b) => b.annee - a.annee),
    );
    this._anneeActive.set(annee);
  }

  async enregistrerPassage(
    maisonId: string,
    statut: StatutMaison,
    montant: number,
  ): Promise<void> {
    const annee = this._anneeActive();
    const id = buildPassageKey(annee, maisonId);
    const passage: Passage = {
      id,
      annee,
      maisonId,
      statut,
      montant: Math.round(montant * 100) / 100,
      dateModification: new Date().toISOString(),
    };

    await this.indexedDb.upsertPassage(passage);

    this._passages.update((liste) => {
      const index = liste.findIndex((item) => item.id === id);
      if (index === -1) {
        return [...liste, passage];
      }

      const next = [...liste];
      next[index] = passage;
      return next;
    });
  }

  lierMaisonBatiment(maisonId: string, batimentId: string): void {
    if (!this._maisons().some((maison) => maison.id === maisonId)) {
      throw new Error(`Adresse inconnue : ${maisonId}.`);
    }
    const batimentCible = this._batiments().find((batiment) => batiment.id === batimentId);
    if (!batimentCible) {
      throw new Error(`Bâtiment inconnu : ${batimentId}.`);
    }
    if (
      batimentCible.maisonId === maisonId &&
      !this._batiments().some((batiment) => batiment.id !== batimentId && batiment.maisonId === maisonId)
    ) {
      return;
    }

    this._batiments.update((batiments) =>
      batiments.map((batiment) => ({
        ...batiment,
        maisonId:
          batiment.id === batimentId
            ? maisonId
            : batiment.maisonId === maisonId
              ? null
              : batiment.maisonId,
      })),
    );
    this._modificationsBatiments.set(true);
  }

  delierBatiment(batimentId: string): void {
    const batiment = this._batiments().find((item) => item.id === batimentId);
    if (!batiment) {
      throw new Error(`Bâtiment inconnu : ${batimentId}.`);
    }
    if (!batiment.maisonId) {
      return;
    }

    this._batiments.update((batiments) =>
      batiments.map((item) => (item.id === batimentId ? { ...item, maisonId: null } : item)),
    );
    this._modificationsBatiments.set(true);
  }

  supprimerBatiment(batimentId: string): void {
    if (!this._batiments().some((batiment) => batiment.id === batimentId)) {
      throw new Error(`Bâtiment inconnu : ${batimentId}.`);
    }
    this._batiments.update((batiments) =>
      batiments.filter((batiment) => batiment.id !== batimentId),
    );
    this._modificationsBatiments.set(true);
  }

  genererGeoJsonBatiments(): string {
    return serializeBatimentsGeoJson(this._batimentsGeoJsonSource(), this._batiments());
  }

  marquerGeoJsonBatimentsTelecharge(): void {
    this._modificationsBatiments.set(false);
  }

  genererExportCsv(): { filename: string; content: string; blob: Blob } {
    return this.csvService.buildExportCsv(this._maisons(), this._tournees(), this._passages());
  }

  telechargerCsv(): string {
    const { filename, blob } = this.genererExportCsv();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
  }

  canShareFile(): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') {
      return false;
    }
    try {
      const sample = new File([''], 'test.csv', { type: 'text/csv' });
      return navigator.canShare({ files: [sample] });
    } catch {
      return false;
    }
  }

  async partagerCsv(): Promise<'shared' | 'downloaded'> {
    const { filename, blob } = this.genererExportCsv();
    const file = new File([blob], filename, { type: 'text/csv;charset=utf-8' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: 'Tournée du Comité · Susmiou',
        text: `Sauvegarde CSV des tournées (${this._tournees()
          .map((t) => t.annee)
          .join(', ')})`,
        files: [file],
      });
      return 'shared';
    }

    this.telechargerCsv();
    return 'downloaded';
  }

  async preparerImportCsv(file: File): Promise<CsvImportPreview> {
    const text = await file.text();
    return this.csvService.parseAndValidateCsv(text, file.name, this._maisons());
  }

  async confirmerImportCsv(preview: CsvImportPreview): Promise<void> {
    const anneeActive = preview.annees.includes(this._anneeActive())
      ? this._anneeActive()
      : preview.annees[0];

    await this.indexedDb.replaceAllData(preview.tournees, preview.passages, anneeActive);

    this._tournees.set(preview.tournees);
    this._passages.set(preview.passages);
    this._anneeActive.set(anneeActive);
  }
}
