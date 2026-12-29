import { theme } from '@/theme/theme';

import { toBasemapStyle } from './mapStyle';

const HOST = 'https://tiles.openfreemap.org';
const data = { source: 'openmaptiles' };
const style = {
  version: 8,
  glyphs: `${HOST}/fonts/{fontstack}/{range}.pbf`,
  sprite: `${HOST}/sprites/ofm`,
  sources: {
    openmaptiles: { type: 'vector', url: `${HOST}/planet` },
    relief: { type: 'raster', tiles: [`${HOST}/relief/{z}/{x}/{y}.png`] },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': 'black' } },
    { ...data, id: 'sea', type: 'fill', 'source-layer': 'water' },
    {
      ...data,
      id: 'wood',
      type: 'fill',
      'source-layer': 'landcover',
      paint: { 'fill-pattern': 'wood' },
    },
    { ...data, id: 'river', type: 'line', 'source-layer': 'waterway' },
    { ...data, id: 'road', type: 'line', 'source-layer': 'transportation' },
    {
      ...data,
      id: 'city',
      type: 'symbol',
      'source-layer': 'place',
      layout: { 'text-field': ['get', 'name:latin'], 'icon-image': 'circle' },
    },
    { ...data, id: 'number', type: 'symbol', layout: { 'text-field': ['get', 'ref'] } },
  ],
};

describe('toBasemapStyle', () => {
  it('paints the map with the tokens, and names the places in French', () => {
    const { color } = theme;
    const { layers, ...rest } = toBasemapStyle(style);
    expect(rest).not.toHaveProperty('sprite');
    const [background, sea, wood, river, road, city, number] = layers;
    expect(background).toMatchObject({ paint: { 'background-color': color.surface1 } });
    expect(sea).toMatchObject({
      paint: { 'fill-color': color.surface0, 'fill-outline-color': color.coast },
    });
    expect(wood?.paint).not.toHaveProperty('fill-pattern');
    expect(wood).toMatchObject({ paint: { 'fill-color': color.surface1 } });
    expect(river).toMatchObject({ paint: { 'line-color': color.surface0 } });
    expect(road).toMatchObject({ paint: { 'line-color': color.coastDim } });
    expect(city?.layout).toEqual({
      'text-field': ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']],
    });
    expect(number).toMatchObject({ layout: { 'text-field': ['get', 'ref'] } });
  });

  it.each([
    ['not an object', 'maintenance'],
    ['another version', { ...style, version: 9 }],
    ['a layer without a type', { ...style, layers: [{ id: 'x' }] }],
    ['letters from another host', { ...style, glyphs: 'https://elsewhere.test/{range}.pbf' }],
    [
      'tiles from another host',
      { ...style, sources: { x: { tiles: ['https://elsewhere.test/'] } } },
    ],
    [
      'a host that only starts alike',
      { ...style, sources: { x: { url: 'https://tiles.openfreemap.org.elsewhere.test/' } } },
    ],
  ])('refuses %s', (_case, served) => {
    expect(() => toBasemapStyle(served)).toThrow('Unexpected basemap style');
  });
});
