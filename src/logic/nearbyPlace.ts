import { VectorTile, type VectorTileLayer } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';

const map = new PMTiles('https://data.source.coop/protomaps/openstreetmap/v4.pmtiles');
const maxMercatorLatitude = 85.05112878;
const streetZoom = 14;
const areaZoom = 12;
const streetRadius = 150;
const areaRadius = 3_000;
const equatorMeters = 40_075_016.686;
const roadKinds = new Set(['highway', 'major_road', 'minor_road']);
const areaKinds = new Set(['locality', 'macrohood', 'neighbourhood']);
const tiles = new Map<string, Promise<VectorTile | null>>();

type Point = { x: number; y: number };
type NamedMatch = { name: string; distance: number };

function loadTile(zoom: number, x: number, y: number) {
  const key = `${zoom}/${x}/${y}`;
  const cached = tiles.get(key);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7_000);
  const request = map.getZxy(zoom, x, y, controller.signal)
    .then((tile) => tile ? new VectorTile(new PbfReader(tile.data)) : null)
    .catch(() => {
      if (tiles.get(key) === request) tiles.delete(key);
      return null;
    })
    .finally(() => clearTimeout(timeout));
  tiles.set(key, request);
  if (tiles.size > 32) {
    const oldest = tiles.keys().next().value;
    if (oldest !== undefined) tiles.delete(oldest);
  }
  return request;
}

function segmentDistance(point: Point, start: Point, end: Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const squaredLength = dx * dx + dy * dy;
  const fraction = squaredLength === 0 ? 0 : Math.min(1, Math.max(0,
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / squaredLength,
  ));
  return Math.hypot(point.x - start.x - fraction * dx, point.y - start.y - fraction * dy);
}

function nearestName(layer: VectorTileLayer, offsetX: number, offsetY: number, radius: number, roads: boolean) {
  const point = { x: offsetX * layer.extent, y: offsetY * layer.extent };
  const kinds = roads ? roadKinds : areaKinds;
  let nearest: NamedMatch | null = null;
  for (let index = 0; index < layer.length; index += 1) {
    const feature = layer.feature(index);
    const { name, kind } = feature.properties;
    if (typeof name !== 'string' || !name.trim() || typeof kind !== 'string' || !kinds.has(kind)) continue;
    if (feature.type !== (roads ? 2 : 1)) continue;

    for (const part of feature.loadGeometry()) {
      for (let i = roads ? 1 : 0; i < part.length; i += 1) {
        const distance = (roads
          ? segmentDistance(point, part[i - 1], part[i])
          : Math.hypot(point.x - part[i].x, point.y - part[i].y)) / layer.extent;
        if (distance <= radius && (!nearest || distance < nearest.distance)) {
          nearest = { name: name.trim(), distance };
        }
      }
    }
  }
  return nearest;
}

async function findName(latitude: number, longitude: number, roads: boolean): Promise<string | null> {
  const zoom = roads ? streetZoom : areaZoom;
  const count = 2 ** zoom;
  const radians = latitude * Math.PI / 180;
  const x = (longitude + 180) / 360 * count;
  const y = (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * count;
  // Bound the search so a lookup stays small even near the poles.
  const radius = Math.min(0.5, (roads ? streetRadius : areaRadius) * count / (equatorMeters * Math.cos(radians)));
  const requests: Promise<NamedMatch | null>[] = [];
  for (let tx = Math.floor(x - radius); tx <= Math.floor(x + radius); tx += 1) {
    for (let ty = Math.max(0, Math.floor(y - radius)); ty <= Math.min(count - 1, Math.floor(y + radius)); ty += 1) {
      const wrappedX = (tx + count) % count;
      requests.push(loadTile(zoom, wrappedX, ty).then((tile) => {
        const layer = tile?.layers[roads ? 'roads' : 'places'];
        return layer ? nearestName(layer, x - tx, y - ty, radius, roads) : null;
      }));
    }
  }

  let nearest: NamedMatch | null = null;
  for (const match of await Promise.all(requests)) {
    if (match && (!nearest || match.distance < nearest.distance)) nearest = match;
  }
  return nearest?.name ?? null;
}

export async function nearbyPlace(latitude: number, longitude: number): Promise<string | null> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > maxMercatorLatitude || Math.abs(longitude) > 180) return null;
  // The archive receives byte ranges for public map tiles. The lookup runs here.
  const name = await findName(latitude, longitude, true) ?? await findName(latitude, longitude, false);
  return name ? `Near ${name}` : null;
}
