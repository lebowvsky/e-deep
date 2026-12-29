import { hashOf } from '@e-deep/client/format';
import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon } from './Icon';

/** Above it, the last avatar gives the number of the others: « +3 ». */
const MAX_AVATARS = 4;

// One style per colour of the palette; the colour of a member comes from their id, as on the web.
const palette = theme.avatarPalette.map(
  (backgroundColor) => StyleSheet.create({ avatar: { backgroundColor } }).avatar,
);
const avatarColorOf = (id: string) => palette[hashOf(id) % palette.length];

export interface AvatarMember {
  id: string;
  initials: string;
}

/**
 * The avatars of a team, overlapping, on a `surface1` card. Decorative: the card names the members.
 * They keep their size when the text is enlarged (design, critique § 3).
 */
export function AvatarGroup({ members }: { members: readonly AvatarMember[] }) {
  const shown = members.length > MAX_AVATARS ? members.slice(0, MAX_AVATARS - 1) : members;
  const others = members.length - shown.length;
  return (
    <View
      style={styles.group}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {shown.map((member, index) => (
        <View
          key={member.id}
          style={[styles.avatar, index > 0 && styles.overlapping, avatarColorOf(member.id)]}
        >
          <Text style={styles.initials} allowFontScaling={false}>
            {member.initials}
          </Text>
        </View>
      ))}
      {others > 0 ? (
        <View style={[styles.avatar, styles.overlapping, styles.others]}>
          <Text style={styles.initials} allowFontScaling={false}>{`+${others}`}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** One avatar, without the ring that separates those of a group. Decorative too. */
export function Avatar({ member, isLarge = false }: { member: AvatarMember; isLarge?: boolean }) {
  return (
    <View
      style={[styles.avatar, isLarge ? styles.large : styles.single, avatarColorOf(member.id)]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={isLarge ? styles.largeInitials : styles.initials} allowFontScaling={false}>
        {member.initials}
      </Text>
    </View>
  );
}

/** The diver in their own team: a neutral icon rather than initials (design, S1). */
export function SelfAvatar() {
  return (
    <View style={[styles.avatar, styles.large, styles.self]}>
      <Icon name="diver" size={theme.iconSize.xl} color={theme.color.textHigh} />
    </View>
  );
}

/** A member who no longer exists. */
export function MissingAvatar() {
  return (
    <View style={[styles.avatar, styles.large, styles.missing]}>
      <Icon name="missingDiver" size={theme.iconSize.xl} color={theme.color.danger} />
    </View>
  );
}

const DIAMETER = theme.size.avatarSm + 2 * theme.size.avatarRing;

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
  },
  avatar: {
    width: DIAMETER,
    height: DIAMETER,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    borderWidth: theme.size.avatarRing,
    borderColor: theme.color.surface1,
  },
  single: {
    width: theme.size.avatarSm,
    height: theme.size.avatarSm,
    borderWidth: 0,
  },
  large: {
    width: theme.size.avatarLg,
    height: theme.size.avatarLg,
    borderWidth: 0,
  },
  self: {
    backgroundColor: theme.color.surface3,
  },
  missing: {
    backgroundColor: theme.color.dangerSoft,
  },
  overlapping: {
    marginLeft: -theme.size.avatarOverlap,
  },
  others: {
    backgroundColor: theme.color.surface3,
  },
  largeInitials: {
    ...nativeTextVariant('initialsLg'),
    color: theme.color.textHigh,
  },
  initials: {
    ...nativeTextVariant('initialsSm'),
    color: theme.color.textHigh,
  },
});
