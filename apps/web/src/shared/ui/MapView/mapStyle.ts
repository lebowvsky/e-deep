// The OpenFreeMap basemap (D96), recoloured with the tokens when it loads: water `surface0`, land
// `surface1`, lines `coast`, labels `textLow`. Types only from maplibre: this module stays light.
import type { ExpressionSpecification, TransformStyleFunction } from 'maplibre-gl';
import { color } from '@e-deep/design-tokens';

export type MapStyle = Parameters<TransformStyleFunction>[1];
type MapLayer = MapStyle['layers'][number];

/** `labels`: towns and places named (default) · `plain`: the coastline alone. */
export type MapBasemap = 'labels' | 'plain';

/** Vector style, no API key. Its attribution (OpenFreeMap, OpenMapTiles, OpenStreetMap) comes with it. */
export const BASEMAP_STYLE = 'https://tiles.openfreemap.org/styles/dark';

/** By the data they draw (OpenMapTiles schema), not by their name in the style. */
const WATER_SOURCES = new Set(['water', 'waterway']);
const isWater = (layer: MapLayer) =>
  'source-layer' in layer && WATER_SOURCES.has(layer['source-layer'] ?? '');

/**
 * In French, else in Latin letters: the style writes both alphabets, and MapLibre does not shape
 * Arabic without a plugin.
 */
const FRENCH_NAME: ExpressionSpecification = [
  'coalesce',
  ['get', 'name:fr'],
  ['get', 'name:latin'],
  ['get', 'name'],
];

/** Not the number of a road, the only other text. */
const isPlaceName = ({ layout }: Extract<MapLayer, { type: 'symbol' }>) =>
  JSON.stringify(layout?.['text-field'] ?? '').includes('name:latin');

function tintLayer(layer: MapLayer): MapLayer {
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
        paint: {
          ...layer.paint,
          'line-color': isWater(layer) ? color.surface0 : color.coastDim,
        },
      };
    case 'symbol': {
      // Names only: no icon to draw, nor to look for.
      const { 'icon-image': _icon, ...layout } = layer.layout ?? {};
      return {
        ...layer,
        layout: { ...layout, ...(isPlaceName(layer) && { 'text-field': FRENCH_NAME }) },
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

/** Every layer of the basemap in the colours of the design system. */
export const tintStyle: TransformStyleFunction = (_previous, next) => ({
  ...next,
  layers: next.layers.map(tintLayer),
});
