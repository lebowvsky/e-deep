// The form through the API adapters of the web: what is saved comes back the same in the form. The
// rules themselves are tested in `@e-deep/client/dive-form`.
import { describe, expect, it } from 'vitest';
import {
  editDiveValues,
  editTarget,
  toSaveDiveInput,
  type DiveFormValues,
} from '@e-deep/client/dive-form';
import { SELF } from '@e-deep/client/testing';
import { toDiveDetailView } from '../api/divesApi';
import { toDiveWriteRequest } from '../api/httpDiveRepository';
import { filledDive } from '../mocks/diveFormFixture';
import { buildDiveDetail } from '../mocks/fakeDiveApi';

const IDS = { eventId: 'new-event', newSiteId: 'new-site' };
/** Every chosen site is in the log on the API. */
const ALL_SITES_SAVED = (): boolean => true;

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
