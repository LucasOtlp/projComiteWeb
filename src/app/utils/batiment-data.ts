import type {
  BatimentAssocie,
  BatimentGeoJson,
  MaisonPassage,
  PositionGeoJson,
} from '../models/comite.models';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPosition(value: unknown): value is PositionGeoJson {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[1])
  );
}

function getBatimentId(properties: Record<string, unknown> | null, index: number): string {
  const rawId = properties?.['@id'];
  return typeof rawId === 'string' ? rawId : `batiment-${index}`;
}

export function parseBatimentsGeoJson(
  source: unknown,
  maisonIds: ReadonlySet<string>,
): BatimentGeoJson[] {
  if (
    !isRecord(source) ||
    source['type'] !== 'FeatureCollection' ||
    !Array.isArray(source['features'])
  ) {
    throw new Error('Le fichier des bâtiments doit être une GeoJSON FeatureCollection.');
  }

  const ids = new Set<string>();
  const maisonIdsLiees = new Set<string>();

  return source['features'].map((feature, index) => {
    if (
      !isRecord(feature) ||
      !isRecord(feature['geometry']) ||
      feature['geometry']['type'] !== 'Polygon' ||
      !Array.isArray(feature['geometry']['coordinates'])
    ) {
      throw new Error(`Le bâtiment GeoJSON ${index} ne contient pas un polygone valide.`);
    }

    const rawProperties = isRecord(feature['properties']) ? feature['properties'] : null;
    const id = getBatimentId(rawProperties, index);
    if (ids.has(id)) {
      throw new Error(`L'identifiant de bâtiment GeoJSON « ${id} » est dupliqué.`);
    }
    ids.add(id);

    const rawMaisonId = rawProperties?.['id'];
    let maisonId: string | null = null;
    if (rawMaisonId !== undefined && rawMaisonId !== null) {
      if (typeof rawMaisonId !== 'string' || rawMaisonId.trim() === '') {
        throw new Error(`L'identifiant d'adresse du bâtiment GeoJSON « ${id} » est invalide.`);
      }
      if (!maisonIds.has(rawMaisonId)) {
        throw new Error(
          `Le bâtiment GeoJSON « ${id} » référence une adresse inconnue (« ${rawMaisonId} »).`,
        );
      }
      if (maisonIdsLiees.has(rawMaisonId)) {
        throw new Error(`L'adresse « ${rawMaisonId} » est reliée à plusieurs bâtiments.`);
      }
      maisonIdsLiees.add(rawMaisonId);
      maisonId = rawMaisonId;
    }

    const anneaux: PositionGeoJson[][] = [];
    for (const rawRing of feature['geometry']['coordinates']) {
      if (!Array.isArray(rawRing) || rawRing.length < 4) {
        throw new Error(`Le contour du bâtiment GeoJSON « ${id} » est invalide.`);
      }

      const anneau: PositionGeoJson[] = [];
      for (const rawPosition of rawRing) {
        if (!isPosition(rawPosition)) {
          throw new Error(`Une coordonnée du bâtiment GeoJSON « ${id} » est invalide.`);
        }
        anneau.push([rawPosition[0], rawPosition[1]]);
      }
      anneaux.push(anneau);
    }

    if (anneaux.length === 0) {
      throw new Error(`Le bâtiment GeoJSON « ${id} » ne contient aucun contour.`);
    }

    return { id, maisonId, anneaux };
  });
}

export function associerBatimentsAuxMaisons(
  batimentsSources: readonly BatimentGeoJson[],
  maisons: readonly MaisonPassage[],
): {
  batiments: BatimentAssocie[];
  maisonsAssociees: Set<string>;
} {
  const maisonParId = new Map(maisons.map((maison) => [maison.id, maison]));
  const maisonsAssociees = new Set<string>();

  const batiments = batimentsSources.map((batiment) => {
    const maison = batiment.maisonId ? maisonParId.get(batiment.maisonId) : undefined;
    if (batiment.maisonId && !maison) {
      throw new Error(
        `Le bâtiment « ${batiment.id} » référence une adresse inconnue (« ${batiment.maisonId} »).`,
      );
    }
    if (maison) {
      if (maisonsAssociees.has(maison.id)) {
        throw new Error(`L'adresse « ${maison.id} » est reliée à plusieurs bâtiments.`);
      }
      maisonsAssociees.add(maison.id);
    }
    return { batiment, maison: maison ?? null };
  });

  return { batiments, maisonsAssociees };
}

export function serializeBatimentsGeoJson(
  source: unknown,
  batiments: readonly BatimentGeoJson[],
): string {
  if (!isRecord(source) || source['type'] !== 'FeatureCollection' || !Array.isArray(source['features'])) {
    throw new Error('Impossible d’exporter le GeoJSON des bâtiments : source invalide.');
  }

  const batimentParId = new Map(batiments.map((batiment) => [batiment.id, batiment]));
  const idsExportes = new Set<string>();
  const features = source['features'].flatMap((feature, index) => {
    if (!isRecord(feature)) {
      throw new Error(`Le bâtiment GeoJSON ${index} ne peut pas être exporté.`);
    }

    const rawProperties = isRecord(feature['properties']) ? feature['properties'] : null;
    const id = getBatimentId(rawProperties, index);
    const batiment = batimentParId.get(id);
    if (!batiment) {
      return [];
    }

    idsExportes.add(id);
    const properties: Record<string, unknown> = { ...(rawProperties ?? {}) };
    if (batiment.maisonId) {
      properties['id'] = batiment.maisonId;
    } else {
      delete properties['id'];
    }

    return [{ ...feature, properties }];
  });

  if (idsExportes.size !== batimentParId.size) {
    throw new Error('Impossible d’exporter : un bâtiment modifié est absent du GeoJSON source.');
  }

  return JSON.stringify({ ...source, features }, null, 2);
}
