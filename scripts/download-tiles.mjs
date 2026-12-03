import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const adressesPath = path.join(rootDir, 'public', 'data', 'adresses-64.json');
const batimentsPath = path.join(rootDir, 'public', 'data', 'batiments-64.json');
const tilesRoot = path.join(rootDir, 'public', 'tiles');

const MIN_ZOOM = 14;
const MAX_ZOOM = 18;
const CONCURRENCY = 8;

function deg2tile(lat, lon, z) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
  );
  return { x, y };
}

function getBounds() {
  const adresses = JSON.parse(readFileSync(adressesPath, 'utf8')).filter(
    (a) => a.code_insee === '64530',
  );
  const batiments = JSON.parse(readFileSync(batimentsPath, 'utf8'));

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const a of adresses) {
    minLat = Math.min(minLat, a.lat);
    maxLat = Math.max(maxLat, a.lat);
    minLon = Math.min(minLon, a.lon);
    maxLon = Math.max(maxLon, a.lon);
  }

  for (const feature of batiments.features) {
    for (const ring of feature.geometry.coordinates) {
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

function buildTileList(bounds) {
  const tiles = [];
  for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
    const nw = deg2tile(bounds.maxLat + 0.002, bounds.minLon - 0.0025, z);
    const se = deg2tile(bounds.minLat - 0.002, bounds.maxLon + 0.0025, z);
    for (let x = nw.x; x <= se.x; x++) {
      for (let y = nw.y; y <= se.y; y++) {
        tiles.push({ z, x, y });
      }
    }
  }
  return tiles;
}

async function downloadTile({ z, x, y }) {
  const destDir = path.join(tilesRoot, String(z), String(x));
  const destFile = path.join(destDir, `${y}.jpg`);
  if (existsSync(destFile)) {
    return { skipped: true, bytes: 0 };
  }

  const url =
    'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
    '&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM' +
    `&FORMAT=image/jpeg&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for tile ${z}/${x}/${y}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  mkdirSync(destDir, { recursive: true });
  writeFileSync(destFile, buffer);
  return { skipped: false, bytes: buffer.byteLength };
}

async function main() {
  const bounds = getBounds();
  const tiles = buildTileList(bounds);
  console.log(`Downloading ${tiles.length} IGN BD ORTHO tiles (z${MIN_ZOOM}-z${MAX_ZOOM})...`);

  let index = 0;
  let downloaded = 0;
  let skipped = 0;
  let totalBytes = 0;

  async function worker() {
    while (index < tiles.length) {
      const tile = tiles[index++];
      const res = await downloadTile(tile);
      if (res.skipped) {
        skipped++;
      } else {
        downloaded++;
        totalBytes += res.bytes;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const mb = (totalBytes / (1024 * 1024)).toFixed(2);
  console.log(`Done. Downloaded: ${downloaded} (${mb} MB), skipped: ${skipped}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
