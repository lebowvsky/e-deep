// The OpenFreeMap basemap (D96) in the colours of the tokens, by the same rules as on the web
// (apps/web, MapView/mapStyle.ts): water `surface0`, land `surface1`, lines `coast`, names `textLow`.
import { isRecord } from '@e-deep/client/guards';
import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import { theme } from '@/theme/theme';

type MapLayer = StyleSpecification['layers'][number];

/** The only host the map talks to. */
const BASEMAP_HOST = 'https://tiles.openfreemap.org/';
export const BASEMAP_STYLE_URL = `${BASEMAP_HOST}styles/dark`;

/** By the data they draw (OpenMapTiles schema), not by their name in the style. */
const WATER_SOURCES = new Set(['water', 'waterway']);
const isWater = (layer: MapLayer) =>
  'source-layer' in layer && WATER_SOURCES.has(layer['source-layer'] ?? '');

/** Not the number of a road, the only other text. */
const isPlaceName = ({ layout }: Extract<MapLayer, { type: 'symbol' }>) =>
  JSON.stringify(layout?.['text-field'] ?? '').includes('name:latin');

function tintLayer(layer: MapLayer): MapLayer {
  const { color } = theme;
  switch (layer.type) {
    case 'background':
      return { ...layer, paint: { ...layer.paint, 'background-color': color.surface1 } };
    case 'fill': {
      // A pattern (woods) would hide the colour.
      const { 'fill-pattern': _pattern, ...paint } = layer.paint ?? {};
      return {
        ...layer,
        paint: {
          ...paint,
          // Without it, no outline: no coastline.
          'fill-antialias': true,
          'fill-color': isWater(layer) ? color.surface0 : color.surface1,
          'fill-outline-color': isWater(layer) ? color.coast : color.surface1,
        },
      };
    }
    case 'line':
      return {
        ...layer,
        paint: { ...layer.paint, 'line-color': isWater(layer) ? color.surface0 : color.coastDim },
      };
    case 'symbol': {
      // Names only: no icon to draw, nor to look for.
      const { 'icon-image': _icon, ...layout } = layer.layout ?? {};
      return {
        ...layer,
        layout: {
          ...layout,
          // In French, else in Latin letters: the style writes both alphabets.
          ...(isPlaceName(layer) && {
            'text-field': ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']],
          }),
        },
        paint: {
          ...layer.paint,
          'text-color': color.textLow,
          'text-halo-color': color.surface1,
        },
      };
    }
    default:
      return layer;
  }
}

const isOnHost = (url: unknown) => typeof url === 'string' && url.startsWith(BASEMAP_HOST);

const isBasemapSource = (source: unknown) =>
  isRecord(source) &&
  (isOnHost(source.url) || (Array.isArray(source.tiles) && source.tiles.every(isOnHost)));

/** What the native map needs not to fail, and no address on another host (the web has its CSP). */
function isBasemapStyle(value: unknown): value is StyleSpecification {
  return (
    isRecord(value) &&
    value.version === 8 &&
    isOnHost(value.glyphs) &&
    isRecord(value.sources) &&
    Object.values(value.sources).every(isBasemapSource) &&
    Array.isArray(value.layers) &&
    value.layers.every(
      (layer) => isRecord(layer) && typeof layer.id === 'string' && typeof layer.type === 'string',
    )
  );
}

/**
 * The style served by OpenFreeMap, ready to draw.
 * @throws when it is not a style of theirs.
 */
export function toBasemapStyle(served: unknown): StyleSpecification {
  if (!isBasemapStyle(served)) throw new Error('Unexpected basemap style');
  const { version, sources, glyphs, layers } = served;
  // Only what is drawn: the icons (`sprite`) are not.
  return { version, sources, ...(glyphs && { glyphs }), layers: layers.map(tintLayer) };
}
