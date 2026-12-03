import { describe, expect, it } from 'vitest';
import { MOCK_KNOWN_SITES, MOCK_SHARES } from '../mocks/shares';
import { ignoreDescription, toShareCardView } from './shareCard';

const [revellata, congloue] = MOCK_SHARES;
if (!revellata || !congloue) throw new Error('Missing mocked proposals');

describe('toShareCardView', () => {
  const now = new Date(Date.parse(revellata.createdAt) + 5 * 60_000);

  it('reads the date and time of the dive in its own time, the conditions and the team', () => {
    const view = toShareCardView(revellata, MOCK_KNOWN_SITES, now);
    expect(view.senderName).toBe('Lucas Bernard');
    expect(view.when).toBe('sam. 11 avr. 2026 · 09:40');
    expect(view.place).toBe('Calvi · Corse');
    expect(view.conditions).toBe('Bateau · Mer calme · Calvi Plongée');
    expect(view.teamText).toBe('Lucas Bernard, Thao Nguyen et toi');
    expect(view.receivedAgo).toBe('il y a 5 min');
    expect(view.isNewSite).toBe(false);
  });

  it('tags a site none of mine matches, never while my sites are unknown', () => {
    expect(toShareCardView(congloue, MOCK_KNOWN_SITES, now).isNewSite).toBe(true);
    expect(toShareCardView(congloue, null, now).isNewSite).toBe(false);
  });

  it('leaves out the conditions not entered', () => {
    const view = toShareCardView(
      { ...congloue, entryType: null, seaState: null, diveCenter: null },
      null,
      now,
    );
    expect(view.conditions).toBeNull();
    expect(view.teamText).toBe('Élise Marchand et toi');
  });
});

describe('ignoreDescription', () => {
  it('names the day and the site, neutral in gender', () => {
    expect(ignoreDescription(revellata)).toBe(
      'La plongée du 11 avril à Pointe de la Revellata disparaîtra de tes notifications. Cette personne n’en est pas informée.',
    );
  });
});
