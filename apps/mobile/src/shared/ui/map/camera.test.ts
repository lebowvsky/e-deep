import { cameraFor, cameraToReveal, fromWorld, toWorld, type MapArea } from './camera';

const CALVI = { latitude: 42.585, longitude: 8.723 };
const GLENAN = { latitude: 47.72, longitude: -4 };
const AREA: MapArea = { width: 393, height: 650, covered: 0 };

describe('camera', () => {
  it('goes to the plane and back', () => {
    const { latitude, longitude } = fromWorld(toWorld(CALVI));
    expect(latitude).toBeCloseTo(CALVI.latitude, 9);
    expect(longitude).toBeCloseTo(CALVI.longitude, 9);
    expect(toWorld({ latitude: 0, longitude: 0 })).toEqual({ x: 0.5, y: 0.5 });
  });

  it('shows every site, the view of several never closer than the bubbles', () => {
    expect(cameraFor([], AREA)).toBeNull();
    expect(cameraFor([CALVI], AREA)?.zoom).toBe(12);
    expect(cameraFor([CALVI, CALVI], AREA)?.zoom).toBe(11);
    const both = cameraFor([CALVI, GLENAN], AREA);
    expect(both?.zoom).toBeGreaterThan(3);
    expect(both?.zoom).toBeLessThan(5);
    for (const site of [CALVI, GLENAN]) {
      expect(both && cameraToReveal(site, both, AREA)).toBeNull();
    }
  });

  it('keeps the sites above the sheet', () => {
    const area = { ...AREA, covered: 400 };
    const both = cameraFor([CALVI, GLENAN], area);
    expect(both).not.toBeNull();
    for (const site of [CALVI, GLENAN]) {
      expect(both && cameraToReveal(site, both, area)).toBeNull();
    }
  });

  it('shows sites on both sides of the world', () => {
    const far = [
      { latitude: 20.5, longitude: -87 },
      { latitude: 8, longitude: 98 },
    ];
    const world = cameraFor(far, AREA);
    expect(world).not.toBeNull();
    for (const site of far) expect(world && cameraToReveal(site, world, AREA)).toBeNull();
  });

  it('moves only when the site is out of sight, at the same zoom', () => {
    const above = { center: CALVI, zoom: 9 };
    expect(cameraToReveal(CALVI, above, AREA)).toBeNull();
    const moved = cameraToReveal(CALVI, above, { ...AREA, covered: 400 });
    expect(moved?.zoom).toBe(9);
    expect(moved?.center.latitude).toBeLessThan(CALVI.latitude);
    expect(moved?.center.longitude).toBeCloseTo(CALVI.longitude, 9);
  });
});
