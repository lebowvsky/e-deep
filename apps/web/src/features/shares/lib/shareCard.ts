// What a proposal card shows (connections.jsx · ShareCard), from the summary of the inbox.
import type { ShareSummary } from '@e-deep/shared';
import { avatarColorOf } from '@/shared/lib/avatarColor';
import {
  formatDiveDayLongMonth,
  formatDiveLongDate,
  formatFullName,
  formatImmersionTime,
  formatInitials,
  formatTeamWithYou,
  formatTimeAgo,
  placeLabel,
} from '@/shared/lib/format';
import { ENTRY_TYPE_LABELS, seaStateLabel } from '@/shared/model/conditions';
import { toGeoPoint } from '@/shared/model/geo';
import { findMatchingSite, type MatchableSite } from '@/shared/sites/lib/findMatchingSite';

export interface ShareCardMember {
  key: string;
  initials: string;
  color: string;
}

export interface ShareCardView {
  senderName: string;
  senderInitials: string;
  /** The sender's colour, from their id (the first member of the team); none without team. */
  senderColor: string | undefined;
  avatarUrl: string | null;
  /** « il y a 2 h », « hier ». */
  receivedAgo: string;
  siteName: string;
  /** « Calvi · Corse », `null` when neither is known. */
  place: string | null;
  /** None of the diver's sites is this one (`findMatchingSite`); `false` while they are unknown. */
  isNewSite: boolean;
  /** « sam. 11 avr. 2026 · 09:40 », in the dive's own time. */
  when: string;
  /** « Bateau · Mer calme · Calvi Plongée », `null` when nothing was entered. */
  conditions: string | null;
  /** The sender and the members connected to the diver (the diver comes after them). */
  team: ShareCardMember[];
  /** « Lucas Bernard, Thao Nguyen et toi ». */
  teamText: string;
}

/** The card of `share`. `sites`: the diver's sites, `null` while unknown. */
export function toShareCardView(
  share: ShareSummary,
  sites: readonly MatchableSite[] | null,
  now: Date = new Date(),
): ShareCardView {
  const { sender, site } = share;
  const target = { name: site.name, position: toGeoPoint(site.latitude, site.longitude) };
  const [first] = share.team;
  return {
    senderName: formatFullName(sender.firstName, sender.lastName),
    senderInitials: formatInitials(sender.firstName, sender.lastName),
    senderColor: first ? avatarColorOf(first.diverId) : undefined,
    avatarUrl: sender.avatarUrl,
    receivedAgo: formatTimeAgo(share.createdAt, now),
    siteName: site.name,
    place: placeLabel(site.locality, site.region),
    isNewSite: sites !== null && findMatchingSite(target, sites) === null,
    when: `${formatDiveLongDate(share.startedAt, share.utcOffsetMinutes)} · ${formatImmersionTime(
      share.startedAt,
      share.utcOffsetMinutes,
    )}`,
    conditions: placeLabel(
      share.entryType === null ? null : ENTRY_TYPE_LABELS[share.entryType],
      share.seaState === null ? null : seaStateLabel(share.seaState),
      share.diveCenter,
    ),
    team: share.team.map((member) => ({
      key: member.diverId,
      initials: formatInitials(member.firstName, member.lastName),
      color: avatarColorOf(member.diverId),
    })),
    teamText: formatTeamWithYou(
      share.team.map((member) => formatFullName(member.firstName, member.lastName)),
    ),
  };
}

/** « La plongée du 11 avril à Pointe de la Revellata disparaîtra de tes notifications. … » */
export function ignoreDescription(share: ShareSummary): string {
  const day = formatDiveDayLongMonth(share.startedAt, share.utcOffsetMinutes);
  return `La plongée du ${day} à ${share.site.name} disparaîtra de tes notifications. Cette personne n’en est pas informée.`;
}
