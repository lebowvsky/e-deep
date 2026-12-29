import {
  sectionSummary,
  type DiveFormSection,
  type DiveFormValues,
} from '@e-deep/client/dive-form';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { foldState } from '../../foldState';
import { SECTION_NAMES, sectionNumber, spokenSection, type SectionState } from '../formText';

const STATE_ICONS: Record<SectionState, { name: IconName; color: string }> = {
  complete: { name: 'done', color: theme.color.success },
  partial: { name: 'partial', color: theme.color.textMed },
  empty: { name: 'empty', color: theme.color.textLow },
  'to-fix': { name: 'error', color: theme.color.danger },
};

interface FormSectionProps {
  /** Its header. */
  ref?: Ref<ComponentRef<typeof View>> | undefined;
  section: DiveFormSection;
  state: SectionState;
  values: DiveFormValues;
  isOpen: boolean;
  /** Takes the place of the state once open: « 3 plongeurs ». */
  aside?: string;
  /** The numbers go when the text is enlarged. */
  hasNumber: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** A section that folds: its title and what it holds, then its fields once open. */
export function FormSection({
  ref,
  section,
  state,
  values,
  isOpen,
  aside,
  hasNumber,
  onToggle,
  children,
}: FormSectionProps) {
  const icon = STATE_ICONS[state];
  const shownAside = isOpen && state !== 'to-fix' ? aside : undefined;
  return (
    <View style={sectionStyles.card}>
      <Pressable
        ref={ref}
        accessibilityRole="button"
        accessibilityLabel={[spokenSection(section, state), aside]
          .filter((part) => part !== undefined)
          .join(', ')}
        {...foldState(isOpen, isOpen ? 'développée' : 'réduite')}
        android_ripple={RIPPLE}
        onPress={onToggle}
        style={styles.head}
      >
        {hasNumber ? <SectionNumber section={section} /> : null}
        <View style={styles.texts}>
          <Text style={sectionStyles.title}>{SECTION_NAMES[section]}</Text>
          {isOpen ? null : <Text style={styles.summary}>{sectionSummary(section, values)}</Text>}
        </View>
        {shownAside === undefined ? (
          <Icon name={icon.name} size={theme.iconSize.xxl} color={icon.color} />
        ) : (
          <Text style={styles.summary}>{shownAside}</Text>
        )}
        <Icon name={isOpen ? 'up' : 'down'} size={theme.iconSize.xl} color={theme.color.textLow} />
      </Pressable>
      {isOpen ? <View style={sectionStyles.body}>{children}</View> : null}
    </View>
  );
}

export function SectionNumber({ section }: { section: DiveFormSection }) {
  return (
    <View style={styles.number}>
      <Text style={styles.numberText}>{sectionNumber(section)}</Text>
    </View>
  );
}

const RIPPLE = { color: theme.ripple };

/** Shared with the first section, which does not fold. */
export const sectionStyles = StyleSheet.create({
  card: {
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    backgroundColor: theme.color.surface1,
  },
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  body: {
    gap: theme.space[5],
    paddingBottom: theme.space[4],
    paddingHorizontal: theme.space[4],
  },
});

const styles = StyleSheet.create({
  head: {
    minHeight: theme.size.sectionCollapsed,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[4],
  },
  texts: {
    flex: 1,
  },
  summary: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
  number: {
    minWidth: theme.size.sectionNumber,
    minHeight: theme.size.sectionNumber,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface0,
  },
  numberText: {
    ...nativeTextVariant('badge'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
});
