import { Injectable } from '@angular/core';
import type {
  AnneeResumeCsv,
  CsvImportPreview,
  Maison,
  Passage,
  StatutMaison,
  Tournee,
} from '../models/comite.models';
import { compareMaisons, estDejaPasse, normalizeAddressKey } from '../utils/maison-presentation';

const CSV_HEADERS = [
  'maisonId',
  'numero',
  'rue',
  'annee',
  'statut',
  'montant',
  'dateModification',
] as const;

const STATUT_ALIASES: Record<string, StatutMaison> = {
  nonvisitee: 'NonVisitee',
  'non visitee': 'NonVisitee',
  'a visiter': 'NonVisitee',
  'à visiter': 'NonVisitee',
  absent: 'Absent',
  refus: 'Refus',
  'pas de don': 'Refus',
  don: 'Don',
  'don recu': 'Don',
  'don reçu': 'Don',
};

function escapeCsvCell(value: string, delimiter: string): string {
  if (
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r')
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function detectDelimiter(headerLine: string): ';' | ',' {
  const semicolons = (headerLine.match(/;/g) ?? []).length;
  const commas = (headerLine.match(/,/g) ?? []).length;
  return semicolons >= commas ? ';' : ',';
}

function parseCsvRows(text: string, delimiter: ';' | ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i++;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (inQuotes) {
    throw new Error('Guillemet non fermé dans le fichier CSV.');
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((value) => value.trim() !== ''));
}

function parseStatut(raw: string): StatutMaison | null {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return STATUT_ALIASES[normalized] ?? null;
}

function parseMontant(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/\u00A0/g, '')
    .replace(/\s+/g, '')
    .replace(/€/g, '')
    .replace(',', '.');

  if (cleaned === '') {
    return 0;
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Montant invalide « ${raw} ».`);
  }
  return Math.round(parsed * 100) / 100;
}

export function buildPassageKey(annee: number, maisonId: string): string {
  return `${annee}::${maisonId}`;
}

@Injectable({ providedIn: 'root' })
export class CsvService {
  buildExportCsv(
    maisons: readonly Maison[],
    tournees: readonly Tournee[],
    passages: readonly Passage[],
  ): { filename: string; content: string; blob: Blob } {
    const delimiter = ';';
    const passageMap = new Map<string, Passage>();
    for (const passage of passages) {
      passageMap.set(buildPassageKey(passage.annee, passage.maisonId), passage);
    }

    const sortedTournees = [...tournees].sort((a, b) => a.annee - b.annee);
    const sortedMaisons = [...maisons].sort(compareMaisons);

    const lines: string[] = [CSV_HEADERS.join(delimiter)];

    for (const tournee of sortedTournees) {
      for (const maison of sortedMaisons) {
        const passage = passageMap.get(buildPassageKey(tournee.annee, maison.id));
        const row = [
          maison.id,
          maison.numero,
          maison.rue,
          String(tournee.annee),
          passage?.statut ?? 'NonVisitee',
          String(passage?.montant ?? 0),
          passage?.dateModification ?? '',
        ];
        lines.push(row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter));
      }
    }

    const content = '\uFEFF' + lines.join('\r\n') + '\r\n';
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const today = new Date().toISOString().slice(0, 10);
    const filename = `tournee-susmiou-${today}.csv`;

    return { filename, content, blob };
  }

  parseAndValidateCsv(
    rawText: string,
    nomFichier: string,
    maisons: readonly Maison[],
  ): CsvImportPreview {
    const textWithoutBom = rawText.replace(/^\uFEFF/, '');
    const firstNewline = textWithoutBom.search(/\r?\n/);
    const headerLine = firstNewline === -1 ? textWithoutBom : textWithoutBom.slice(0, firstNewline);
    const delimiter = detectDelimiter(headerLine);
    const rows = parseCsvRows(textWithoutBom, delimiter);

    if (rows.length < 2) {
      throw new Error('Le fichier CSV ne contient aucune donnée à importer.');
    }

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const idxMaisonId = headers.indexOf('maisonid');
    const idxNumero = headers.indexOf('numero');
    const idxRue = headers.indexOf('rue');
    const idxAnnee = headers.indexOf('annee');
    const idxStatut = headers.indexOf('statut');
    const idxMontant = headers.indexOf('montant');
    const idxDate = headers.indexOf('datemodification');

    if (idxAnnee === -1 || idxStatut === -1 || idxMontant === -1) {
      throw new Error(
        'Colonnes obligatoires manquantes dans le CSV (annee, statut, montant).',
      );
    }
    if (idxMaisonId === -1 && (idxNumero === -1 || idxRue === -1)) {
      throw new Error(
        'Le CSV doit contenir la colonne « maisonId » ou les colonnes « numero » et « rue ».',
      );
    }

    const maisonById = new Map<string, Maison>();
    const maisonByAddress = new Map<string, Maison>();
    for (const maison of maisons) {
      maisonById.set(maison.id, maison);
      maisonByAddress.set(normalizeAddressKey(maison.numero, maison.rue), maison);
    }

    const anneesSet = new Set<number>();
    const passagesByKey = new Map<string, Passage>();
    let lignesIgnorees = 0;

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const ligneNum = i + 1;

      const rawAnnee = (row[idxAnnee] ?? '').trim();
      const annee = Number.parseInt(rawAnnee, 10);
      if (!Number.isInteger(annee) || annee < 1900 || annee > 9999 || String(annee) !== rawAnnee) {
        throw new Error(`Ligne ${ligneNum} : année invalide « ${rawAnnee} ».`);
      }

      const rawStatut = row[idxStatut] ?? '';
      const statut = parseStatut(rawStatut);
      if (!statut) {
        throw new Error(`Ligne ${ligneNum} : statut inconnu « ${rawStatut} ».`);
      }

      let montant: number;
      try {
        montant = parseMontant(row[idxMontant] ?? '');
      } catch (error) {
        throw new Error(
          `Ligne ${ligneNum} : ${error instanceof Error ? error.message : 'montant invalide.'}`,
        );
      }

      const rawId = idxMaisonId !== -1 ? (row[idxMaisonId] ?? '').trim() : '';
      const rawNumero = idxNumero !== -1 ? (row[idxNumero] ?? '').trim() : '';
      const rawRue = idxRue !== -1 ? (row[idxRue] ?? '').trim() : '';

      const maison =
        (rawId ? maisonById.get(rawId) : undefined) ??
        (rawNumero && rawRue ? maisonByAddress.get(normalizeAddressKey(rawNumero, rawRue)) : undefined);

      anneesSet.add(annee);

      if (!maison) {
        lignesIgnorees++;
        continue;
      }

      const rawDate = idxDate !== -1 ? (row[idxDate] ?? '').trim() : '';
      const parsedDate = rawDate && !Number.isNaN(Date.parse(rawDate))
        ? new Date(rawDate).toISOString()
        : new Date().toISOString();

      const key = buildPassageKey(annee, maison.id);
      const existing = passagesByKey.get(key);
      if (existing && existing.dateModification > parsedDate) {
        continue;
      }

      // On ne stocke les passages non visités que s'ils ont un montant ou on peut ne stocker que les passages modifiés / non-vides.
      // Ici on garde tous les passages renseignés (ou avec montant > 0), les autres restant à NonVisitee par défaut.
      if (estDejaPasse(statut) || montant > 0) {
        passagesByKey.set(key, {
          id: key,
          annee,
          maisonId: maison.id,
          statut,
          montant,
          dateModification: parsedDate,
        });
      } else {
        passagesByKey.delete(key);
      }
    }

    if (anneesSet.size === 0) {
      throw new Error('Aucune année valide trouvée dans le fichier CSV.');
    }

    const annees = [...anneesSet].sort((a, b) => b - a);
    const nowIso = new Date().toISOString();
    const tournees: Tournee[] = annees.map((annee) => ({
      annee,
      dateCreation: nowIso,
    }));

    const passages = [...passagesByKey.values()];

    const resumeParAnnee: AnneeResumeCsv[] = annees.map((annee) => {
      const forYear = passages.filter((p) => p.annee === annee);
      return {
        annee,
        visites: forYear.filter((p) => estDejaPasse(p.statut)).length,
        dons: forYear.filter((p) => p.statut === 'Don').length,
        totalMontant: forYear.reduce((sum, p) => sum + p.montant, 0),
      };
    });

    return {
      nomFichier,
      annees,
      totalLignes: rows.length - 1,
      passagesRenseignes: passages.length,
      lignesIgnorees,
      resumeParAnnee,
      tournees,
      passages,
    };
  }
}
