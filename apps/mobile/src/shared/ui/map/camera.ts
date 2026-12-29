// Where the map looks: plain numbers in Web Mercator, computed without the native map.
import type { GeoPoint } from '@e-deep/client/model';

import { theme } from '@/theme/theme';

export interface MapCamera {
  center: GeoPoint;
  zoom: number;
}

/** The map on the screen; `covered`: its height under a sheet, at the bottom. */
export interface MapArea {
  width: number;
  height: number;
  covered: number;
}

/** The whole world: a diver may have sites on every continent. */
export const MIN_ZOOM = 0;
export const MAX_ZOOM = 17;
/** Framing several sites: beyond, every site has its own marker. */
export const FIT_MAX_ZOOM = 11;
/** On a site alone. */
export const SITE_ZOOM = 12;

/** Width of the world at zoom 0, as MapLibre counts it. */
const WORLD = 512;
/** Between the framed sites and the edges. */
const MARGIN = theme.space[10];

/** From 0 (west, north) to 1 (east, south). */
interface WorldPoint {
  x: number;
  y: number;
}

/** The world in points of the screen. */
export const worldSizeAt = (zoom: number) => WORLD * 2 ** zoom;

export function toWorld({ latitude, longitude }: GeoPoint): WorldPoint {
  return {
    x: (longitude + 180) / 360,
    y: (1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2,
  };
}

export function fromWorld({ x, y }: WorldPoint): GeoPoint {
  return {
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
    longitude: x * 360 - 180,
  };
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export const clampZoom = (zoom: number) => clamp(zoom, MIN_ZOOM, MAX_ZOOM);

/** Looks at `target` from the middle of what the sheet leaves visible. */
function centreOn(target: WorldPoint, zoom: number, { covered }: MapArea): MapCamera {
  return {
    center: fromWorld({ x: target.x, y: target.y + covered / 2 / worldSizeAt(zoom) }),
    zoom,
  };
}

/** The camera that shows every point; `null` without any. */
export function cameraFor(points: readonly GeoPoint[], area: MapArea): MapCamera | null {
  if (points.length === 0) return null;
  const world = points.map(toWorld);
  const xs = world.map(({ x }) => x);
  const ys = world.map(({ y }) => y);
  const [west, east] = [Math.min(...xs), Math.max(...xs)];
  const [north, south] = [Math.min(...ys), Math.max(...ys)];
  const middle = { x: (west + east) / 2, y: (north + south) / 2 };
  if (points.length === 1) return centreOn(middle, SITE_ZOOM, area);
  // Points at the same place divide by zero: the greatest zoom then applies.
  const zoomOf = (room: number, span: number) =>
    Math.log2(Math.max(room - 2 * MARGIN, 1) / (span * WORLD));
  const zoom = Math.min(
    FIT_MAX_ZOOM,
    zoomOf(area.width, east - west),
    zoomOf(area.height - area.covered, south - north),
  );
  return centreOn(middle, clampZoom(zoom), area);
}

/** Where `point` is on the screen, from the top left corner of the map. */
export function toScreen(point: GeoPoint, { center, zoom }: MapCamera, area: MapArea) {
  const size = worldSizeAt(zoom);
  const [target, middle] = [toWorld(point), toWorld(center)];
  return {
    x: area.width / 2 + (target.x - middle.x) * size,
    y: area.height / 2 + (target.y - middle.y) * size,
  };
}

/** In what the sheet leaves visible, whole: a finger wide from the edges. */
export function isInSight(point: GeoPoint, camera: MapCamera, area: MapArea): boolean {
  const { x, y } = toScreen(point, camera, area);
  const edge = theme.hitTarget / 2;
  return x >= edge && x <= area.width - edge && y >= edge && y <= area.height - area.covered - edge;
}

/** The camera that brings `point` into sight at the same zoom; `null` when it already is. */
export const cameraToReveal = (
  point: GeoPoint,
  camera: MapCamera,
  area: MapArea,
): MapCamera | null =>
  isInSight(point, camera, area) ? null : centreOn(toWorld(point), camera.zoom, area);
