import type { BatimentGeoJson, MaisonPassage } from '../models/comite.models';
import { associerBatimentsAuxMaisons } from './batiment-matcher';

describe('associerBatimentsAuxMaisons', () => {
  const batiments: BatimentGeoJson[] = [
    {
      id: 'way/1',
      anneaux: [
        [
          [-0.7752, 43.3148],
          [-0.7748, 43.3148],
          [-0.7748, 43.3152],
          [-0.7752, 43.3152],
          [-0.7752, 43.3148],
        ],
      ],
    },
    {
      id: 'way/2',
      anneaux: [
        [
          [-0.7762, 43.3158],
          [-0.7758, 43.3158],
          [-0.7758, 43.3162],
          [-0.7762, 43.3162],
          [-0.7762, 43.3158],
        ],
      ],
    },
  ];

  it('links a building only when exactly one house falls strictly inside', () => {
    const maisons: MaisonPassage[] = [
      {
        id: 'm1',
        numero: '1',
        rue: 'Rue A',
        latitude: 43.315,
        longitude: -0.775,
        annee: 2026,
        statut: 'Don',
        montant: 15,
        dateModification: null,
      },
      {
        id: 'm2',
        numero: '2',
        rue: 'Rue B',
        latitude: 43.317,
        longitude: -0.777,
        annee: 2026,
        statut: 'NonVisitee',
        montant: 0,
        dateModification: null,
      },
    ];

    const result = associerBatimentsAuxMaisons(batiments, maisons);
    expect(result.maisonsAssociees.has('m1')).toBe(true);
    expect(result.maisonsAssociees.has('m2')).toBe(false);
    expect(result.batiments[0].maison?.id).toBe('m1');
    expect(result.batiments[1].maison).toBeNull();
  });
});
