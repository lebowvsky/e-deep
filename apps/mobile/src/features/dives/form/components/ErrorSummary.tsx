import type { DiveFormField } from '@e-deep/client/dive-form';
import type { ComponentRef, Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { InlineLink } from '@/shared/ui/InlineLink';
import { nativeTextVariant, theme } from '@/theme/theme';

import { FIELD_NAMES, fieldsToFix } from '../formText';

interface ErrorSummaryProps {
  /** Takes the focus of the screen readers when a save is refused. */
  headRef: Ref<ComponentRef<typeof View>>;
  fields: readonly DiveFormField[];
  /** Refused by the server, what was entered being kept, rather than by the form. */
  isFromServer: boolean;
  onOpen: (field: DiveFormField) => void;
}

/** Over the form (screen 36): how many fields block the save, and the way to each. */
export function ErrorSummary({ headRef, fields, isFromServer, onOpen }: ErrorSummaryProps) {
  const count = fieldsToFix(fields.length);
  return (
    <View style={styles.banner}>
      <View
        ref={headRef}
        accessible
        accessibilityLabel={isFromServer ? `${REFUSED}, ${count}, ta saisie est gardée` : count}
        style={styles.head}
      >
        <Icon name="error" size={theme.iconSize.xl} color={theme.color.danger} />
        <View style={styles.texts}>
          <Text style={styles.title}>{isFromServer ? REFUSED : count}</Text>
          {isFromServer ? (
            <Text style={styles.message}>{`${count}. Ta saisie est gardée.`}</Text>
          ) : null}
        </View>
      </View>
      <View style={styles.links}>
        {fields.map((field) => (
          <InlineLink
            key={field}
            label={FIELD_NAMES[field]}
            accessibilityHint="Va au champ"
            onPress={() => onOpen(field)}
          />
        ))}
      </View>
    </View>
  );
}

const REFUSED = 'Le serveur a refusé ces valeurs';

const styles = StyleSheet.create({
  banner: {
    padding: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.dangerSoft,
  },
  head: {
    flexDirection: 'row',
    gap: theme.space[3],
  },
  texts: {
    flex: 1,
    gap: theme.space[1],
  },
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  message: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: theme.space[5],
    // Aligned with the title.
    paddingLeft: theme.iconSize.xl + theme.space[3],
  },
});
