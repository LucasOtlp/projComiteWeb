export type StatutMaison = 'NonVisitee' | 'Absent' | 'Refus' | 'Don';

export type FiltreMaison = 'Toutes' | 'À visiter' | 'Déjà passées';

export interface Maison {
  id: string;
  numero: string;
  rue: string;
  latitude: number;
  longitude: number;
}

export interface Tournee {
  annee: number;
  dateCreation: string;
}

export interface Passage {
  id: string;
  annee: number;
  maisonId: string;
  statut: StatutMaison;
  montant: number;
  dateModification: string;
}

export interface MaisonPassage extends Maison {
  annee: number;
  statut: StatutMaison;
  montant: number;
  dateModification: string | null;
}

export type PositionGeoJson = readonly [longitude: number, latitude: number];

export interface BatimentGeoJson {
  id: string;
  maisonId: string | null;
  anneaux: PositionGeoJson[][];
}

export interface BatimentAssocie {
  batiment: BatimentGeoJson;
  maison: MaisonPassage | null;
}

export interface AnneeResumeCsv {
  annee: number;
  visites: number;
  dons: number;
  totalMontant: number;
}

export interface CsvImportPreview {
  nomFichier: string;
  annees: number[];
  totalLignes: number;
  passagesRenseignes: number;
  lignesIgnorees: number;
  resumeParAnnee: AnneeResumeCsv[];
  tournees: Tournee[];
  passages: Passage[];
}
