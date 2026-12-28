// Dive form — the values of a dive proposed by a connection (`/dives/new?share=`, D80): the event
// and the dive team of the sender, the diver's own measures left to enter.
import type { BuddyListItem, SharePrefill } from '@e-deep/shared';
import { formatNumberInputValue } from '@e-deep/client/format';
import { toGeoPoint } from '@e-deep/client/model';
import { findMatchingSite, type MatchableSite } from '@e-deep/client/sites';
import {
  type DiveFormValues,
  emptyDiveFormValues,
  type SiteValue,
  type TeamMemberValue,
} from '@e-deep/client/dive-form';

/** A site of the diver, as the matching rule reads it. */
export interface ShareSiteOption extends MatchableSite {
  id: string;
}

export interface ShareDiveValuesOptions {
  /** The diver's sites (`useSites`): the proposal's site is one of them, or a new one. */
  sites: readonly ShareSiteOption[];
  /** The diver's contacts (`GET /api/buddies`): a member linked to one of them is that contact. */
  buddies: readonly BuddyListItem[];
  /** Key (and id, D22) of a contact created for a member. */
  newId: () => string;
}

const MS_PER_MINUTE = 60_000;

/** The wall clock of the dive site (D-10): `{ day: '2026-04-11', clock: '09:40' }`. */
function siteWallClock(startedAt: string, utcOffsetMinutes: number) {
  const iso = new Date(Date.parse(startedAt) + utcOffsetMinutes * MS_PER_MINUTE).toISOString();
  return { day: iso.slice(0, 10), clock: iso.slice(11, 16) };
}

/** One of the diver's sites when it matches (`findMatchingSite`), else a new one with its place. */
function siteValue({ site }: SharePrefill, sites: readonly ShareSiteOption[]): SiteValue {
  const position = toGeoPoint(site.latitude, site.longitude);
  const known = findMatchingSite({ name: site.name, position }, sites);
  if (known) return { id: known.id, name: known.name };
  const { locality, region, area, latitude, longitude, type } = site;
  return {
    id: null,
    name: site.name,
    details: { locality, region, area, latitude, longitude, type },
  };
}

/** A member: the diver's contact linked to them, else a new contact linked to them. */
function teamValues(
  { team }: SharePrefill,
  buddies: readonly BuddyListItem[],
  newId: () => string,
): TeamMemberValue[] {
  return team.map((member) => {
    const contact = buddies.find(({ linkedDiverId }) => linkedDiverId === member.diverId);
    if (contact) {
      return {
        key: contact.id,
        id: contact.id,
        firstName: contact.firstName,
        lastName: contact.lastName,
        level: '',
      };
    }
    return {
      key: newId(),
      id: null,
      firstName: member.firstName,
      // A missing last name stays to enter: the form requires one for a new contact.
      lastName: member.lastName ?? '',
      level: '',
      linkedDiverId: member.diverId,
    };
  });
}

/**
 * The form of a proposed dive: the date and immersion in the dive's own time, the conditions of the
 * event, the site and the dive team. The measures, the times out and the equipment stay empty:
 * they are the diver's own.
 */
export function shareDiveValues(
  prefill: SharePrefill,
  { sites, buddies, newId }: ShareDiveValuesOptions,
): DiveFormValues {
  const { event } = prefill;
  const { day, clock } = siteWallClock(event.startedAt, event.utcOffsetMinutes);
  return {
    ...emptyDiveFormValues(),
    site: siteValue(prefill, sites),
    date: day,
    entryTime: clock,
    team: teamValues(prefill, buddies, newId),
    entryType: event.entryType,
    timeOfDay: event.timeOfDay,
    weather: event.weather,
    airTemperatureC:
      event.airTemperatureC === null ? '' : formatNumberInputValue(event.airTemperatureC),
    seaState: event.seaState,
    currentStrength: event.currentStrength,
    diveCenter: event.diveCenter ?? '',
  };
}
