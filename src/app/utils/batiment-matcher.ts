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

export function parseBatimentsGeoJson(source: unknown): BatimentGeoJson[] {
  if (!isRecord(source) || source['type'] !== 'FeatureCollection' || !Array.isArray(source['features'])) {
    throw new Error('Le fichier des bâtiments doit être une GeoJSON FeatureCollection.');
  }

  const ids = new Set<string>();

  return source['features'].map((feature, index) => {
    if (
      !isRecord(feature) ||
      !isRecord(feature['geometry']) ||
      feature['geometry']['type'] !== 'Polygon' ||
      !Array.isArray(feature['geometry']['coordinates'])
    ) {
      throw new Error(`Le bâtiment GeoJSON ${index} ne contient pas un polygone valide.`);
    }

    const rawProps = isRecord(feature['properties']) ? feature['properties'] : null;
    const rawId = rawProps ? rawProps['@id'] : null;
    const id = typeof rawId === 'string' ? rawId : `batiment-${index}`;
    if (ids.has(id)) {
      throw new Error(`L'identifiant de bâtiment GeoJSON « ${id} » est dupliqué.`);
    }
    ids.add(id);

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

    return { id, anneaux };
  });
}

function isPointOnSegment(
  longitude: number,
  latitude: number,
  start: PositionGeoJson,
  end: PositionGeoJson,
): boolean {
  const tolerance = 1e-10;
  const crossProduct =
    (longitude - start[0]) * (end[1] - start[1]) -
    (latitude - start[1]) * (end[0] - start[0]);

  return (
    Math.abs(crossProduct) <= tolerance &&
    longitude >= Math.min(start[0], end[0]) - tolerance &&
    longitude <= Math.max(start[0], end[0]) + tolerance &&
    latitude >= Math.min(start[1], end[1]) - tolerance &&
    latitude <= Math.max(start[1], end[1]) + tolerance
  );
}

function getPointRingRelation(
  longitude: number,
  latitude: number,
  ring: PositionGeoJson[],
): 'inside' | 'boundary' | 'outside' {
  let inside = false;

  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
    const start = ring[current];
    const end = ring[previous];

    if (isPointOnSegment(longitude, latitude, start, end)) {
      return 'boundary';
    }

    if ((start[1] > latitude) !== (end[1] > latitude)) {
      const intersectionLongitude =
        ((end[0] - start[0]) * (latitude - start[1])) / (end[1] - start[1]) + start[0];
      if (longitude < intersectionLongitude) {
        inside = !inside;
      }
    }
  }

  return inside ? 'inside' : 'outside';
}

function containsMaisonPoint(batiment: BatimentGeoJson, maison: MaisonPassage): boolean {
  const [contourExterieur, ...trous] = batiment.anneaux;
  return (
    getPointRingRelation(maison.longitude, maison.latitude, contourExterieur) === 'inside' &&
    trous.every((trou) => getPointRingRelation(maison.longitude, maison.latitude, trou) === 'outside')
  );
}

export function associerBatimentsAuxMaisons(
  batimentsSources: readonly BatimentGeoJson[],
  maisons: readonly MaisonPassage[],
): {
  batiments: BatimentAssocie[];
  maisonsAssociees: Set<string>;
} {
  const maisonParBatiment = new Map<string, MaisonPassage>();
  const maisonsAssociees = new Set<string>();

  for (const batiment of batimentsSources) {
    const candidates = maisons.filter((maison) => containsMaisonPoint(batiment, maison));
    if (candidates.length === 1) {
      maisonParBatiment.set(batiment.id, candidates[0]);
      maisonsAssociees.add(candidates[0].id);
    }
  }

  return {
    batiments: batimentsSources.map((batiment) => ({
      batiment,
      maison: maisonParBatiment.get(batiment.id) ?? null,
    })),
    maisonsAssociees,
  };
}
