import { useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { textVariant, theme } from '@/theme/theme';

import { evaluateCase, INTL_CASES, type IntlResult, type IntlStatus } from '../intlCases';

const STATUS_TEXT: Record<IntlStatus, string> = {
  match: '✓ Identique au web',
  mismatch: '✗ Différent du web',
  info: 'ℹ Propre à l’appareil',
};

const keyOf = (result: IntlResult) => result.id;

/** Development-only: one row per case, the value of this engine next to the web's. */
export function DevIntlScreen() {
  // Runs every case once per visit: the engine does not change while the screen is open.
  const results = useMemo(() => INTL_CASES.map(evaluateCase), []);
  const mismatches = results.filter((result) => result.status === 'mismatch').length;
  const checked = results.filter((result) => result.status !== 'info').length;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <FlatList
        data={results}
        keyExtractor={keyOf}
        renderItem={({ item }) => <IntlRow result={item} />}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Text style={styles.summary} accessibilityRole="header">
            {mismatches === 0
              ? `${checked} cas sur ${checked} identiques au web`
              : `${mismatches} cas sur ${checked} différents du web`}
          </Text>
        }
      />
    </SafeAreaView>
  );
}

function IntlRow({ result }: { result: IntlResult }) {
  const { label, actual, expected, status } = result;
  const expectedText = expected ?? 'dépend de l’appareil';
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${label}. Obtenu : ${actual}. Attendu : ${expectedText}. ${STATUS_TEXT[status]}.`}
    >
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>Obtenu : {actual}</Text>
      <Text style={styles.value}>Attendu : {expectedText}</Text>
      <Text style={[styles.status, statusStyles[status]]}>{STATUS_TEXT[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  list: {
    padding: theme.space[4],
    gap: theme.space[3],
  },
  summary: {
    ...textVariant('h3'),
    color: theme.color.textHigh,
    marginBottom: theme.space[2],
  },
  row: {
    gap: theme.space[1],
    padding: theme.space[3],
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface1,
  },
  label: {
    ...textVariant('caption'),
    color: theme.color.textLow,
  },
  value: {
    ...textVariant('body'),
    color: theme.color.textMed,
  },
  status: {
    ...textVariant('bodyMed'),
  },
});

const statusStyles = StyleSheet.create({
  match: { color: theme.color.success },
  mismatch: { color: theme.color.danger },
  info: { color: theme.color.textLow },
});
