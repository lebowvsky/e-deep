import { FIELD_LABELS, type DiveFormField } from '@e-deep/client/dive-form';
import type { ComponentRef, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { fieldsToFix } from '../formText';

interface ErrorSummaryProps {
  /** Takes the focus of the screen readers when a save is refused. */
  titleRef: Ref<ComponentRef<typeof Text>>;
  fields: readonly DiveFormField[];
  onOpen: (field: DiveFormField) => void;
}

/** Over the form (screen 36): how many fields block the save, and the way to each. */
export function ErrorSummary({ titleRef, fields, onOpen }: ErrorSummaryProps) {
  return (
    <View style={styles.banner}>
      <View style={styles.head}>
        <Icon name="error" size={theme.iconSize.xl} color={theme.color.danger} />
        <Text ref={titleRef} style={styles.title}>
          {fieldsToFix(fields.length)}
        </Text>
      </View>
      <View style={styles.links}>
        {fields.map((field) => (
          <Pressable
            key={field}
            accessibilityRole="button"
            accessibilityHint="Va au champ"
            style={styles.link}
            onPress={() => onOpen(field)}
          >
            <Text style={styles.linkLabel}>{FIELD_LABELS[field]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    padding: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.dangerSoft,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
  },
  title: {
    ...nativeTextVariant('bodyStrong'),
    flex: 1,
    color: theme.color.textHigh,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: theme.space[5],
    // Aligned with the title.
    paddingLeft: theme.iconSize.xl + theme.space[3],
  },
  link: {
    minWidth: theme.hitTarget,
    minHeight: theme.hitTarget,
    justifyContent: 'center',
  },
  linkLabel: {
    ...nativeTextVariant('label'),
    color: theme.color.textHigh,
    textDecorationLine: 'underline',
  },
});
