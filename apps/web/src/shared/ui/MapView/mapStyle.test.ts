import { describe, expect, it } from 'vitest';
import { color } from '@e-deep/design-tokens';
import { tintStyle, type MapStyle } from './mapStyle';

const style: MapStyle = {
  version: 8,
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#000' } },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: {} },
    { id: 'landcover', type: 'fill', source: 'openmaptiles', 'source-layer': 'landcover' },
    { id: 'boundary', type: 'line', source: 'openmaptiles', 'source-layer': 'boundary' },
    { id: 'place_city', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place' },
  ],
};

describe('tintStyle', () => {
  it('paints water, land, lines and labels with the tokens', () => {
    const [background, water, land, line, label] = tintStyle(undefined, style).layers;
    expect(background).toMatchObject({ paint: { 'background-color': color.surface1 } });
    expect(water).toMatchObject({ paint: { 'fill-color': color.surface0 } });
    expect(land).toMatchObject({ paint: { 'fill-color': color.surface1 } });
    expect(line).toMatchObject({ paint: { 'line-color': color.coastDim } });
    expect(label).toMatchObject({ paint: { 'text-color': color.textLow } });
  });

  it('knows the water by its data, whatever the layer is called', () => {
    const [river, coast] = tintStyle(undefined, {
      ...style,
      layers: [
        { id: 'blue_line', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway' },
        {
          id: 'seaside_road',
          type: 'line',
          source: 'openmaptiles',
          'source-layer': 'transportation',
        },
      ],
    }).layers;
    expect(river).toMatchObject({ paint: { 'line-color': color.surface0 } });
    expect(coast).toMatchObject({ paint: { 'line-color': color.coastDim } });
  });

  it('draws the coastline and drops the patterns', () => {
    const [wood] = tintStyle(undefined, {
      ...style,
      layers: [
        {
          id: 'wood',
          type: 'fill',
          source: 'openmaptiles',
          'source-layer': 'landcover',
          paint: { 'fill-pattern': 'wood-pattern', 'fill-antialias': false },
        },
      ],
    }).layers;
    expect(wood?.paint).not.toHaveProperty('fill-pattern');
    expect(wood).toMatchObject({ paint: { 'fill-antialias': true } });
  });

  it('names the places in French without an icon, and leaves the road numbers', () => {
    const symbol = { type: 'symbol', source: 'openmaptiles' } as const;
    const [city, road] = tintStyle(undefined, {
      ...style,
      layers: [
        {
          ...symbol,
          id: 'city',
          'source-layer': 'place',
          layout: {
            'text-field': ['get', 'name:latin'],
            'text-size': 14,
            'icon-image': 'circle-11',
          },
        },
        {
          ...symbol,
          id: 'motorway',
          'source-layer': 'transportation_name',
          layout: { 'text-field': ['get', 'ref'] },
        },
      ],
    }).layers;
    expect(city?.layout).toEqual({
      'text-field': ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']],
      'text-size': 14,
    });
    expect(road?.layout).toEqual({ 'text-field': ['get', 'ref'] });
  });
});
