import { Injectable } from '@angular/core';
import type { BatimentGeoJson, Maison } from '../models/comite.models';
import { parseBatimentsGeoJson } from '../utils/batiment-data';
import { compareMaisons, normalizeAddressKey } from '../utils/maison-presentation';

const CODE_INSEE_SUSMIOU = '64530';

interface AdresseSource {
  id?: string | null;
  code_insee?: string | null;
  numero?: number | string | null;
  rep?: string | null;
  nom_voie?: string | null;
  lat?: number | null;
  lon?: number | null;
}

export interface VillageBounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export interface VillageDataset {
  maisons: Maison[];
  batiments: BatimentGeoJson[];
  batimentsGeoJsonSource: unknown;
  bounds: VillageBounds;
}

@Injectable({ providedIn: 'root' })
export class VillageDataService {
  private cachePromise: Promise<VillageDataset> | null = null;

  loadDataset(): Promise<VillageDataset> {
    if (!this.cachePromise) {
      this.cachePromise = this.fetchAndBuildDataset().catch((error) => {
        this.cachePromise = null;
        throw error;
      });
    }
    return this.cachePromise;
  }

  private async fetchAndBuildDataset(): Promise<VillageDataset> {
    const [adressesRes, batimentsRes] = await Promise.all([
      fetch('data/adresses-64.json'),
      fetch('data/batiments-64.json'),
    ]);

    if (!adressesRes.ok) {
      throw new Error(`Impossible de charger les adresses (${adressesRes.status}).`);
    }
    if (!batimentsRes.ok) {
      throw new Error(`Impossible de charger les bâtiments (${batimentsRes.status}).`);
    }

    const [rawAdresses, rawBatiments] = (await Promise.all([
      adressesRes.json(),
      batimentsRes.json(),
    ])) as [unknown, unknown];

    if (!Array.isArray(rawAdresses)) {
      throw new Error('Le fichier adresses-64.json doit contenir un tableau.');
    }

    const maisons = this.parseMaisons(rawAdresses as AdresseSource[]);
    const batiments = parseBatimentsGeoJson(
      rawBatiments,
      new Set(maisons.map((maison) => maison.id)),
    );
    const bounds = this.computeBounds(maisons, batiments);

    return { maisons, batiments, batimentsGeoJsonSource: rawBatiments, bounds };
  }

  private parseMaisons(sources: AdresseSource[]): Maison[] {
    const adressesSusmiou = sources.filter((adresse) => adresse.code_insee === CODE_INSEE_SUSMIOU);

    if (adressesSusmiou.length === 0) {
      throw new Error(`Aucune adresse trouvée pour Susmiou (code INSEE ${CODE_INSEE_SUSMIOU}).`);
    }

    const idsVus = new Set<string>();
    const clesVues = new Set<string>();
    const maisons: Maison[] = [];

    for (const adresse of adressesSusmiou) {
      const numeroBrut =
        typeof adresse.numero === 'number'
          ? Number.isFinite(adresse.numero) && adresse.numero > 0
            ? String(adresse.numero)
            : ''
          : typeof adresse.numero === 'string'
            ? adresse.numero.trim()
            : '';

      const rue = typeof adresse.nom_voie === 'string' ? adresse.nom_voie.trim() : '';
      const latitude = adresse.lat;
      const longitude = adresse.lon;

      if (
        !numeroBrut ||
        !rue ||
        typeof latitude !== 'number' ||
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90 ||
        typeof longitude !== 'number' ||
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
      ) {
        throw new Error('Les données adresses-64.json contiennent une adresse invalide pour Susmiou.');
      }

      const rep = typeof adresse.rep === 'string' ? adresse.rep.trim() : '';
      const numero = rep ? `${numeroBrut} ${rep}` : numeroBrut;
      const cleAdresse = normalizeAddressKey(numero, rue);
      if (clesVues.has(cleAdresse)) {
        throw new Error(`Adresse en double détectée dans adresses-64.json : ${numero} ${rue}.`);
      }
      clesVues.add(cleAdresse);

      const idBrut = typeof adresse.id === 'string' ? adresse.id.trim() : '';
      const id = idBrut || `${CODE_INSEE_SUSMIOU}_${numero}_${rue}`.toLowerCase();
      if (idsVus.has(id)) {
        throw new Error(`Identifiant de maison en double détecté : ${id}.`);
      }
      idsVus.add(id);

      maisons.push({
        id,
        numero,
        rue,
        latitude,
        longitude,
      });
    }

    maisons.sort(compareMaisons);
    return maisons;
  }

  private computeBounds(maisons: Maison[], batiments: BatimentGeoJson[]): VillageBounds {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;

    for (const maison of maisons) {
      minLat = Math.min(minLat, maison.latitude);
      maxLat = Math.max(maxLat, maison.latitude);
      minLon = Math.min(minLon, maison.longitude);
      maxLon = Math.max(maxLon, maison.longitude);
    }

    for (const batiment of batiments) {
      for (const ring of batiment.anneaux) {
        for (const [lon, lat] of ring) {
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
          minLon = Math.min(minLon, lon);
          maxLon = Math.max(maxLon, lon);
        }
      }
    }

    return { minLat, maxLat, minLon, maxLon };
  }
}
