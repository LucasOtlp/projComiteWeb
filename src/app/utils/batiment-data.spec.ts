import type { BatimentGeoJson, MaisonPassage } from '../models/comite.models';
import {
  associerBatimentsAuxMaisons,
  parseBatimentsGeoJson,
  serializeBatimentsGeoJson,
} from './batiment-data';

describe('batiment-data', () => {
  const source = {
    type: 'FeatureCollection',
    generator: 'unit-test',
    features: [
      {
        type: 'Feature',
        id: 'way/1',
        properties: { '@id': 'way/1', name: 'Maison A', id: 'm1' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-0.7752, 43.3148],
              [-0.7748, 43.3148],
              [-0.7748, 43.3152],
              [-0.7752, 43.3152],
              [-0.7752, 43.3148],
            ],
          ],
        },
      },
      {
        type: 'Feature',
        id: 'way/2',
        properties: { '@id': 'way/2', name: 'Maison B' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-0.7762, 43.3158],
              [-0.7758, 43.3158],
              [-0.7758, 43.3162],
              [-0.7762, 43.3162],
              [-0.7762, 43.3158],
            ],
          ],
        },
      },
    ],
  };

  const houses: MaisonPassage[] = [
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
      latitude: 43.316,
      longitude: -0.776,
      annee: 2026,
      statut: 'NonVisitee',
      montant: 0,
      dateModification: null,
    },
  ];

  it('reads the address id stored in each building feature', () => {
    const buildings = parseBatimentsGeoJson(source, new Set(['m1', 'm2']));

    expect(buildings.map((building) => building.maisonId)).toEqual(['m1', null]);
  });

  it('associates buildings directly by address id', () => {
    const buildings = parseBatimentsGeoJson(source, new Set(['m1', 'm2']));
    const result = associerBatimentsAuxMaisons(buildings, houses);

    expect(result.batiments[0].maison?.id).toBe('m1');
    expect(result.batiments[1].maison).toBeNull();
    expect(result.maisonsAssociees).toEqual(new Set(['m1']));
  });

  it('rejects invalid and duplicate address links', () => {
    const unknownAddress = structuredClone(source);
    unknownAddress.features[0].properties.id = 'missing';
    expect(() => parseBatimentsGeoJson(unknownAddress, new Set(['m1', 'm2']))).toThrow(
      'référence une adresse inconnue',
    );

    const duplicateAddress = structuredClone(source);
    duplicateAddress.features[1].properties.id = 'm1';
    expect(() => parseBatimentsGeoJson(duplicateAddress, new Set(['m1', 'm2']))).toThrow(
      'reliée à plusieurs bâtiments',
    );
  });

  it('exports changed links and omits deleted buildings while preserving GeoJSON properties', () => {
    const buildings = parseBatimentsGeoJson(source, new Set(['m1', 'm2']));
    const modified: BatimentGeoJson[] = [
      { ...buildings[0], maisonId: 'm2' },
    ];

    const exported = JSON.parse(serializeBatimentsGeoJson(source, modified));

    expect(exported.generator).toBe('unit-test');
    expect(exported.features).toHaveLength(1);
    expect(exported.features[0].properties).toEqual({
      '@id': 'way/1',
      name: 'Maison A',
      id: 'm2',
    });
  });
});
