import { describe, expect, it } from 'vitest';
import { toDiveDetailView } from '../api/divesApi';
import { toDiveWriteRequest } from '../api/httpDiveRepository';
import { buildDiveDetail } from '../mocks/fakeDiveApi';
import { filledDive, validValues } from '../mocks/diveFormFixture';
import { SELF } from '@e-deep/client/testing';
import { effectiveO2Percent, fromGasMix, startedAtOf, toGasMix, toSaveDiveInput } from './convert';
import type { DiveFormValues } from './model';
import { editDiveValues, editTarget } from './prefill';

const IDS = { eventId: 'new-event', newSiteId: 'new-site' };
/** Every chosen site is in the log on the API. */
const ALL_SITES_SAVED = (): boolean => true;

describe('gas', () => {
  it('maps Air and Nitrox to the mixes of the model (RG-23)', () => {
    expect(toGasMix('AIR', 32)).toEqual({ gasMix: 'AIR', o2Percent: null });
    expect(toGasMix('NITROX', 32)).toEqual({ gasMix: 'NITROX32', o2Percent: null });
    expect(toGasMix('NITROX', 36)).toEqual({ gasMix: 'NITROX36', o2Percent: null });
    expect(toGasMix('NITROX', 28)).toEqual({ gasMix: 'OTHER', o2Percent: 28 });
    expect(toGasMix('NITROX', 32.5)).toEqual({ gasMix: 'OTHER', o2Percent: 32.5 });
  });

  it('maps them back', () => {
    expect(fromGasMix('AIR', null)).toEqual({ gas: 'AIR', o2Percent: '' });
    expect(fromGasMix('NITROX32', null)).toEqual({ gas: 'NITROX', o2Percent: '32' });
    expect(fromGasMix('NITROX36', null)).toEqual({ gas: 'NITROX', o2Percent: '36' });
    expect(fromGasMix('OTHER', 28.5)).toEqual({ gas: 'NITROX', o2Percent: '28,5' });
    expect(fromGasMix('OTHER', null)).toEqual({ gas: 'NITROX', o2Percent: '' });
  });

  it('shows 21 % for Air', () => {
    expect(effectiveO2Percent({ gas: 'AIR', o2Percent: '' })).toBe(21);
    expect(effectiveO2Percent({ gas: 'NITROX', o2Percent: '32' })).toBe(32);
  });
});

describe('toSaveDiveInput', () => {
  it('sends a site that is none of my sites (restored draft) as new, under its own id', () => {
    const input = toSaveDiveInput(
      validValues({ site: { id: 'local-site', name: 'Grotte aux Corbs' } }),
      { kind: 'create' },
      IDS,
      (id) => id !== 'local-site',
    );
    expect(input?.contacts.site).toEqual({
      id: 'local-site',
      name: 'Grotte aux Corbs',
      isNew: true,
    });
    expect(input?.event.siteId).toBe('local-site');
  });

  it('writes every field, null when not entered (D-22), with the ids of the form', () => {
    const input = toSaveDiveInput(
      validValues({
        site: { id: null, name: ' Le Sec ' },
        team: [{ key: 'k', id: null, firstName: 'Lucas', lastName: 'Bernard', level: 'N3' }],
        surfaceTemperatureC: '-1,5',
      }),
      { kind: 'create' },
      IDS,
      ALL_SITES_SAVED,
    );
    expect(input?.kind).toBe('create');
    expect(input?.baseUpdatedAt).toBeNull();
    expect(input?.contacts.site).toEqual({ id: 'new-site', name: 'Le Sec', isNew: true });
    // A buddy created by name keeps the key of their row: the same id at every try.
    expect(input?.contacts.buddies).toEqual([
      { id: 'k', firstName: 'Lucas', lastName: 'Bernard', levelCode: 'N3', isNew: true },
    ]);
    expect(input?.event).toMatchObject({ id: 'new-event', siteId: 'new-site', diveCenter: null });
    expect(input?.event.startedAt.startsWith('2026-04-09T10:05:00')).toBe(true);
    expect(input?.participation).toMatchObject({
      maxDepthM: 18,
      durationMin: 44,
      surfaceWaterTemperatureC: -1.5,
      safetyStopDurationMin: null,
      safetyStopDepthM: null,
      gasMix: 'AIR',
      o2Percent: null,
      notes: null,
    });
  });

  it('writes the safety stop only when the switch is on (RG-25)', () => {
    const stop = { safetyStopDurationMin: '3', safetyStopDepthM: '5' };
    const off = toSaveDiveInput(validValues(stop), { kind: 'create' }, IDS, ALL_SITES_SAVED);
    const on = toSaveDiveInput(
      validValues({ ...stop, safetyStop: true }),
      { kind: 'create' },
      IDS,
      ALL_SITES_SAVED,
    );
    expect(off?.participation.safetyStopDurationMin).toBeNull();
    expect(on?.participation).toMatchObject({ safetyStopDurationMin: 3, safetyStopDepthM: 5 });
  });

  it('sends the decompression and repetitive switches alone (D-16, D-17)', () => {
    const input = toSaveDiveInput(
      validValues({ decompression: true, repetitive: true }),
      { kind: 'create' },
      IDS,
      ALL_SITES_SAVED,
    );
    expect(input?.participation).toMatchObject({ hasDecompression: true, isRepetitive: true });
    expect(input?.participation).not.toHaveProperty('decoStops');
    expect(input?.participation).not.toHaveProperty('surfaceInterval');
  });

  it('sends the same ids on a retry: a save that timed out is not written twice', () => {
    const values = validValues({ site: { id: null, name: 'Le Sec' } });
    expect(toSaveDiveInput(values, { kind: 'create' }, IDS, ALL_SITES_SAVED)).toEqual(
      toSaveDiveInput(values, { kind: 'create' }, IDS, ALL_SITES_SAVED),
    );
  });

  it('keeps « successive » unknown on an edited dive left untouched', () => {
    const dive = { ...filledDive(), isRepetitive: null };
    const unknown = toSaveDiveInput(editDiveValues(dive), editTarget(dive), IDS, ALL_SITES_SAVED);
    expect(unknown?.participation.isRepetitive).toBeNull();
    const turnedOn = toSaveDiveInput(
      { ...editDiveValues(dive), repetitive: true },
      editTarget(dive),
      IDS,
      ALL_SITES_SAVED,
    );
    expect(turnedOn?.participation.isRepetitive).toBe(true);
    expect(
      toSaveDiveInput(validValues(), { kind: 'create' }, IDS, ALL_SITES_SAVED)?.participation
        .isRepetitive,
    ).toBe(false);
  });

  it('sends an edit with the updatedAt it started from, on the site chosen', () => {
    const dive = filledDive();
    const input = toSaveDiveInput(editDiveValues(dive), editTarget(dive), IDS, ALL_SITES_SAVED);
    expect(input?.kind).toBe('update');
    expect(input?.event.id).toBe(dive.id);
    expect(input?.baseUpdatedAt).toBe(dive.updatedAt);
    expect(input?.event.siteId).toBe(input?.contacts.site.id);
    expect(input?.contacts.site).toEqual({ id: dive.site.id, name: dive.site.name, isNew: false });
  });

  it('gives nothing for values that validation would refuse', () => {
    expect(
      toSaveDiveInput(validValues({ maxDepthM: '' }), { kind: 'create' }, IDS, ALL_SITES_SAVED),
    ).toBeNull();
  });
});

describe('startedAtOf', () => {
  it('reads the start in the offset of the edited dive, else of the device', () => {
    const entry = { date: '2026-04-09', entryTime: '10:05' };
    expect(startedAtOf(entry, editTarget({ ...filledDive(), utcOffsetMinutes: -180 }))).toEqual({
      startedAt: '2026-04-09T10:05:00-03:00',
      utcOffsetMinutes: -180,
    });
    expect(
      startedAtOf(entry, { kind: 'create' })?.startedAt.startsWith('2026-04-09T10:05:00'),
    ).toBe(true);
    expect(startedAtOf({ ...entry, entryTime: '' }, { kind: 'create' })).toBeNull();
  });
});

describe('round trip form → DiveDetail → form', () => {
  /** Saves `values` as the edit of `dive`, then reopens the result in the form. */
  function roundTrip(values: DiveFormValues): DiveFormValues {
    const dive = filledDive();
    const input = toSaveDiveInput(values, editTarget(dive), IDS, ALL_SITES_SAVED);
    if (input === null) throw new Error('Invalid values');
    const detail = buildDiveDetail(toDiveWriteRequest(input), {
      site: {
        id: dive.site.id,
        name: dive.site.name,
        locality: null,
        region: dive.site.regionName,
        latitude: dive.site.position?.latitude ?? null,
        longitude: dive.site.position?.longitude ?? null,
        area: dive.site.area,
      },
      diverLevel: { agency: 'FFESSM', code: 'N2', label: 'Niveau 2' },
      createdAt: dive.createdAt,
      updatedAt: dive.updatedAt,
    });
    return editDiveValues(toDiveDetailView({ ...detail, number: dive.number }, SELF));
  }

  it('gives back the values of the edited dive', () => {
    const values = editDiveValues(filledDive());
    expect(roundTrip(values)).toEqual(values);
  });

  it('gives back every gas', () => {
    for (const o2Percent of ['32', '36', '28,5']) {
      const values = { ...editDiveValues(filledDive()), gas: 'NITROX' as const, o2Percent };
      expect(roundTrip(values)).toMatchObject({ gas: 'NITROX', o2Percent });
    }
  });

  it('keeps the count of a species still listed', () => {
    const dive = filledDive();
    const input = toSaveDiveInput(editDiveValues(dive), editTarget(dive), IDS, ALL_SITES_SAVED);
    expect(input?.observations[0]).toEqual({ label: 'Mérou brun', count: 2 });
  });
});
