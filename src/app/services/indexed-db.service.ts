import { Injectable } from '@angular/core';
import type { Passage, Tournee } from '../models/comite.models';

const DB_NAME = 'proj-comite-susmiou';
const DB_VERSION = 1;
const STORE_TOURNEES = 'tournees';
const STORE_PASSAGES = 'passages';
const STORE_META = 'meta';
const META_ANNEE_ACTIVE = 'anneeActive';

interface MetaRecord {
  key: string;
  value: unknown;
}

export interface PersistedState {
  tournees: Tournee[];
  passages: Passage[];
  anneeActive: number | null;
}

@Injectable({ providedIn: 'root' })
export class IndexedDbService {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDatabase(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(new Error('IndexedDB n’est pas disponible sur ce navigateur.'));
          return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_TOURNEES)) {
            db.createObjectStore(STORE_TOURNEES, { keyPath: 'annee' });
          }
          if (!db.objectStoreNames.contains(STORE_PASSAGES)) {
            const passagesStore = db.createObjectStore(STORE_PASSAGES, { keyPath: 'id' });
            passagesStore.createIndex('by_annee', 'annee', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META, { keyPath: 'key' });
          }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(request.error ?? new Error('Impossible d’ouvrir la base locale IndexedDB.'));
      });
    }
    return this.dbPromise;
  }

  async getAllState(): Promise<PersistedState> {
    const db = await this.openDatabase();
    return new Promise<PersistedState>((resolve, reject) => {
      const tx = db.transaction([STORE_TOURNEES, STORE_PASSAGES, STORE_META], 'readonly');
      const tourneesReq = tx.objectStore(STORE_TOURNEES).getAll();
      const passagesReq = tx.objectStore(STORE_PASSAGES).getAll();
      const metaReq = tx.objectStore(STORE_META).get(META_ANNEE_ACTIVE);

      tx.oncomplete = () => {
        const tournees = (tourneesReq.result as Tournee[]).sort((a, b) => b.annee - a.annee);
        const passages = passagesReq.result as Passage[];
        const meta = metaReq.result as MetaRecord | undefined;
        const anneeActive = typeof meta?.value === 'number' ? meta.value : null;
        resolve({ tournees, passages, anneeActive });
      };

      tx.onerror = () =>
        reject(tx.error ?? new Error('Erreur lors de la lecture des données locales.'));
    });
  }

  async saveAnneeActive(annee: number): Promise<void> {
    const db = await this.openDatabase();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: META_ANNEE_ACTIVE, value: annee } satisfies MetaRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Impossible d’enregistrer l’année active.'));
    });
  }

  async createTournee(tournee: Tournee, setAsActive = true): Promise<void> {
    const db = await this.openDatabase();
    return new Promise<void>((resolve, reject) => {
      const stores = setAsActive ? [STORE_TOURNEES, STORE_META] : [STORE_TOURNEES];
      const tx = db.transaction(stores, 'readwrite');
      tx.objectStore(STORE_TOURNEES).put(tournee);
      if (setAsActive) {
        tx.objectStore(STORE_META).put({
          key: META_ANNEE_ACTIVE,
          value: tournee.annee,
        } satisfies MetaRecord);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Impossible de créer la nouvelle tournée en local.'));
    });
  }

  async upsertPassage(passage: Passage): Promise<void> {
    const db = await this.openDatabase();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PASSAGES, 'readwrite');
      tx.objectStore(STORE_PASSAGES).put(passage);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Impossible d’enregistrer le passage en local.'));
    });
  }

  async replaceAllData(
    tournees: Tournee[],
    passages: Passage[],
    anneeActive: number,
  ): Promise<void> {
    const db = await this.openDatabase();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_TOURNEES, STORE_PASSAGES, STORE_META], 'readwrite');
      const tourneesStore = tx.objectStore(STORE_TOURNEES);
      const passagesStore = tx.objectStore(STORE_PASSAGES);
      const metaStore = tx.objectStore(STORE_META);

      tourneesStore.clear();
      passagesStore.clear();

      for (const tournee of tournees) {
        tourneesStore.put(tournee);
      }
      for (const passage of passages) {
        passagesStore.put(passage);
      }
      metaStore.put({ key: META_ANNEE_ACTIVE, value: anneeActive } satisfies MetaRecord);

      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Impossible de remplacer les données locales.'));
    });
  }
}
