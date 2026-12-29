import type { LocalSite } from '../localSites';
import { clusterLevel, markersAt, zoomToSplit, type PlacedSite } from './clusters';

const placed = (id: string, latitude: number, longitude: number): PlacedSite => {
  const site: LocalSite = {
    id,
    name: id,
    locality: null,
    region: null,
    type: null,
    depthMinM: null,
    depthMaxM: null,
    accessNotes: null,
    place: null,
    position: null,
    dives: [],
    diveCount: 0,
  };
  return { ...site, position: { latitude, longitude } };
};
const SOUTH = placed('south', 42.5, 8.7);
const NEAR = placed('near', 42.51, 8.71);
const NORTH = placed('north', 48, -4);

describe('clusters', () => {
  it('groups what is too close, from north to south, each site once', () => {
    const markers = markersAt([SOUTH, NORTH, NEAR], 5);
    expect(markers.map(({ kind }) => kind)).toEqual(['site', 'cluster']);
    const [, bubble] = markers;
    expect(bubble?.kind === 'cluster' && bubble.sites.map(({ id }) => id)).toEqual([
      'near',
      'south',
    ]);
    expect(bubble?.position.latitude).toBeCloseTo(42.505, 3);
    expect(markersAt([SOUTH, NORTH, NEAR], 0)).toHaveLength(1);
  });

  it('says from which zoom a bubble opens', () => {
    const zoom = zoomToSplit([SOUTH, NEAR], 5);
    expect(markersAt([SOUTH, NEAR], zoom - 1)).toHaveLength(1);
    expect(markersAt([SOUTH, NEAR], zoom)).toHaveLength(2);
  });

  it('gives each site its marker once close, even two at the same place', () => {
    const twin = { ...SOUTH, id: 'twin' };
    expect(markersAt([SOUTH, twin], clusterLevel(11.9))).toHaveLength(1);
    expect(zoomToSplit([SOUTH, twin], 5)).toBe(12);
    expect(markersAt([SOUTH, twin], clusterLevel(16))).toHaveLength(2);
  });
});
