import type { FiltreMaison, Maison, StatutMaison } from '../models/comite.models';

export const COLORS = {
  background: '#F5F7F4',
  surface: '#FFFFFF',
  primary: '#28704F',
  text: '#1F3028',
  textSecondary: '#6E7D73',
} as const;

export const FILTRES_MAISONS: readonly FiltreMaison[] = [
  'Toutes',
  'À visiter',
  'Déjà passées',
];

export const STATUTS_MAISONS: readonly {
  value: StatutMaison;
  label: string;
  shortLabel: string;
  color: string;
}[] = [
  { value: 'NonVisitee', label: 'À visiter', shortLabel: 'À visiter', color: '#A65B15' },
  { value: 'Absent', label: 'Absent', shortLabel: 'Absent', color: '#536579' },
  { value: 'Refus', label: 'Pas de don', shortLabel: 'Pas de don', color: '#B54745' },
  { value: 'Don', label: 'Don reçu', shortLabel: 'Don', color: '#237653' },
];

const COLLATOR_FR = new Intl.Collator('fr-FR', { numeric: true, sensitivity: 'base' });
const CURRENCY_FORMATTER = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
});

export function formatMontant(montant: number): string {
  return CURRENCY_FORMATTER.format(montant);
}

export function estDejaPasse(statut: StatutMaison): boolean {
  return statut !== 'NonVisitee';
}

export function labelStatut(statut: StatutMaison): string {
  return STATUTS_MAISONS.find((option) => option.value === statut)?.label ?? statut;
}

export function couleurStatut(statut: StatutMaison): string {
  return (
    STATUTS_MAISONS.find((option) => option.value === statut)?.color ?? COLORS.textSecondary
  );
}

export function normalizeAddressKey(numero: string, rue: string): string {
  return `${numero.trim().toLowerCase()}\u001F${rue.trim().toLowerCase()}`;
}

export function compareMaisons(a: Pick<Maison, 'rue' | 'numero'>, b: Pick<Maison, 'rue' | 'numero'>): number {
  const byStreet = COLLATOR_FR.compare(a.rue, b.rue);
  if (byStreet !== 0) {
    return byStreet;
  }
  return COLLATOR_FR.compare(a.numero, b.numero);
}
