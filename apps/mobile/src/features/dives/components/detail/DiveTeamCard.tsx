import { sharedDivesLabel } from '@e-deep/client/dives';
import { formatFullName } from '@e-deep/client/format';
import { selfFirst } from '@e-deep/client/model';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar, SelfAvatar } from '@/shared/ui/AvatarGroup';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { LogbookDive } from '../../toLoggedDive';
import { DetailCard, detailStyles } from './DetailCard';

interface DiveTeamCardProps {
  team: LogbookDive['team'];
  /** Dives of the log with each buddy, by id. */
  sharedDives: ReadonlyMap<string, number>;
}

/** « Palanquée »: the diver first, with their level at the time of the dive (D-09). */
export function DiveTeamCard({ team, sharedDives }: DiveTeamCardProps) {
  return (
    <DetailCard title="Palanquée">
      <View>
        {selfFirst(team).map((member, index) => {
          const name = formatFullName(member.firstName, member.lastName);
          const shown = member.isSelf ? `${name} · toi` : name;
          const shared = member.isSelf ? undefined : sharedDives.get(member.id);
          const details = [
            member.level?.code,
            shared === undefined ? undefined : sharedDivesLabel(shared),
          ].filter((detail) => detail !== undefined);
          return (
            <View
              key={member.id}
              style={[styles.member, index > 0 && detailStyles.separated]}
              accessible
              accessibilityLabel={[shown.replace(' · ', ', '), ...details].join(', ')}
            >
              {member.isSelf ? <SelfAvatar /> : <Avatar member={member} isLarge />}
              <View style={styles.identity}>
                <Text style={styles.name}>{shown}</Text>
                {details.length > 0 ? (
                  <Text style={styles.details}>{details.join(' · ')}</Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </DetailCard>
  );
}

const styles = StyleSheet.create({
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: theme.size.rowCompact,
    paddingVertical: theme.space[2],
  },
  identity: {
    flex: 1,
  },
  name: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
  },
  details: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
});
