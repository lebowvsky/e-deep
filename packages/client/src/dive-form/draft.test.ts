import { describe, expect, it } from 'vitest';
import { validValues } from '../testing';
import { DRAFT_MAX_AGE_MS, parseDiveDraft, serializeDiveDraft, type DiveDraft } from './draft';

const SAVED_AT = Date.parse('2026-04-09T10:42:00Z');
const draft: DiveDraft = {
  values: validValues({ team: [], species: ['Mérou'] }),
  ids: { eventId: 'e1', newSiteId: 's1' },
  savedAt: SAVED_AT,
};
/** The stored draft with some of its properties replaced. */
const stored = (change: object) =>
  JSON.stringify({ ...JSON.parse(serializeDiveDraft(draft)), ...change });

describe('parseDiveDraft', () => {
  it('gives back what was stored', () => {
    expect(parseDiveDraft(serializeDiveDraft(draft), SAVED_AT)).toEqual(draft);
  });

  it('keeps the version an edit started from', () => {
    const origin = { values: draft.values, baseUpdatedAt: '2026-04-09T10:00:00.000000Z' };
    const edit = { ...draft, origin };
    expect(parseDiveDraft(serializeDiveDraft(edit), SAVED_AT)).toEqual(edit);
    for (const broken of [3, { ...origin, baseUpdatedAt: 3 }, { ...origin, values: {} }]) {
      expect(parseDiveDraft(stored({ origin: broken }), SAVED_AT)).toBeNull();
    }
  });

  it('keeps the details of a site created during the entry', () => {
    const site = {
      id: null,
      name: 'Revel',
      details: {
        locality: 'Calvi',
        region: 'Corse',
        area: null,
        latitude: null,
        longitude: null,
        type: 'tombant' as const,
      },
    };
    const text = serializeDiveDraft({ ...draft, values: { ...draft.values, site } });
    expect(parseDiveDraft(text, SAVED_AT)?.values.site).toEqual(site);
  });

  it('drops a draft past its age', () => {
    const text = serializeDiveDraft(draft);
    expect(parseDiveDraft(text, SAVED_AT + DRAFT_MAX_AGE_MS)).not.toBeNull();
    expect(parseDiveDraft(text, SAVED_AT + DRAFT_MAX_AGE_MS + 1)).toBeNull();
  });

  it.each([
    ['not JSON', '{'],
    ['another version', stored({ version: 2 })],
    ['no date', stored({ savedAt: undefined })],
    ['no ids', stored({ ids: {} })],
    ['a missing field', stored({ values: { ...draft.values, notes: undefined } })],
    ['an unknown gas', stored({ values: { ...draft.values, gas: 'HELIOX' } })],
    [
      'a lone latitude',
      stored({
        values: {
          ...draft.values,
          site: {
            id: null,
            name: 'A',
            details: {
              locality: null,
              region: null,
              area: null,
              latitude: 1,
              longitude: null,
              type: null,
            },
          },
        },
      }),
    ],
  ])('ignores %s', (_case, text) => {
    expect(parseDiveDraft(text, SAVED_AT)).toBeNull();
  });

  it('leaves out the fields that the form no longer has', () => {
    const text = stored({ values: { ...draft.values, surfaceInterval: '1:30' } });
    expect(parseDiveDraft(text, SAVED_AT)?.values).toEqual(draft.values);
  });
});
