import { StyleSheet, Text, View } from 'react-native';

import type { SessionMe } from '@/features/auth/api/sessionMe';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { cellStyles } from './SettingsCells';

/** Who is signed in. A profile stored by an older version has no last name nor email until a sync. */
export function AccountCell({ me: { account, diver } }: { me: SessionMe }) {
  const name = [diver.firstName, diver.lastName].filter(Boolean).join(' ');
  const level = diver.level?.code;
  const spoken = [name, account.email, level === undefined ? null : `niveau ${level}`];
  return (
    <View accessible accessibilityLabel={spoken.filter(Boolean).join(', ')} style={cellStyles.cell}>
      <View style={styles.avatar}>
        <Icon name="diver" size={theme.iconSize.xxl} color={theme.color.textHigh} />
      </View>
      <View style={styles.texts}>
        <Text style={styles.name}>{name}</Text>
        {account.email === undefined ? null : <Text style={styles.email}>{account.email}</Text>}
      </View>
      {level === undefined ? null : (
        <View style={styles.badge}>
          <Text style={styles.level}>{level}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: theme.size.iconButton,
    height: theme.size.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface3,
  },
  texts: { flex: 1 },
  name: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  email: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
  badge: {
    minHeight: theme.size.badge,
    justifyContent: 'center',
    paddingVertical: theme.space[1],
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface3,
  },
  level: {
    ...nativeTextVariant('badge'),
    color: theme.color.textMed,
  },
});
