import type { Maison, Passage, Tournee } from '../models/comite.models';
import { CsvService, buildPassageKey } from './csv.service';

describe('CsvService', () => {
  const service = new CsvService();

  const maisons: Maison[] = [
    {
      id: '64530_0150_00001',
      numero: '1',
      rue: 'Chemin des Tuileries',
      latitude: 43.315,
      longitude: -0.775,
    },
    {
      id: '64530_0150_00002',
      numero: '2 bis',
      rue: 'Rue de l’Église',
      latitude: 43.316,
      longitude: -0.774,
    },
  ];

  it('exports all years and all houses without coordinates and re-imports identically', () => {
    const tournees: Tournee[] = [
      { annee: 2025, dateCreation: '2025-11-01T10:00:00.000Z' },
      { annee: 2026, dateCreation: '2026-11-01T10:00:00.000Z' },
    ];
    const passages: Passage[] = [
      {
        id: buildPassageKey(2025, '64530_0150_00001'),
        annee: 2025,
        maisonId: '64530_0150_00001',
        statut: 'Don',
        montant: 20,
        dateModification: '2025-11-10T12:00:00.000Z',
      },
      {
        id: buildPassageKey(2026, '64530_0150_00002'),
        annee: 2026,
        maisonId: '64530_0150_00002',
        statut: 'Absent',
        montant: 0,
        dateModification: '2026-11-12T15:30:00.000Z',
      },
    ];

    const exported = service.buildExportCsv(maisons, tournees, passages);
    expect(exported.content).not.toContain('43.315');
    expect(exported.content).not.toContain('-0.775');

    const preview = service.parseAndValidateCsv(exported.content, exported.filename, maisons);
    expect(preview.annees).toEqual([2026, 2025]);
    expect(preview.totalLignes).toBe(4);
    expect(preview.passagesRenseignes).toBe(2);
    expect(preview.lignesIgnorees).toBe(0);
    expect(preview.resumeParAnnee).toEqual([
      { annee: 2026, visites: 1, dons: 0, totalMontant: 0 },
      { annee: 2025, visites: 1, dons: 1, totalMontant: 20 },
    ]);
  });

  it('rejects invalid CSV status values with line number', () => {
    const csv = [
      'maisonId;numero;rue;annee;statut;montant;dateModification',
      '64530_0150_00001;1;Chemin des Tuileries;2026;Inconnu;10;2026-11-01T00:00:00.000Z',
    ].join('\n');

    expect(() => service.parseAndValidateCsv(csv, 'bad.csv', maisons)).toThrowError(
      /Ligne 2 : statut inconnu/,
    );
  });
});
