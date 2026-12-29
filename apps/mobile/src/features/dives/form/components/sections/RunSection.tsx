import {
  surfaceIntervalProposalText,
  type SurfaceIntervalProposal,
} from '@e-deep/client/dive-form';
import { StyleSheet, Text, View } from 'react-native';

import { SwitchRow } from '@/shared/ui/SwitchRow';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { FormFields } from '../../formFields';
import { FIELD_NAMES, spokenProposal } from '../../formText';
import { FieldSlot, NumberInput, Pair } from '../BoundFields';

const HINTS = {
  safetyStop: 'Fait pendant la remontée',
  decompression: 'Imposés par ton ordinateur ou tes tables',
  stopsOk: 'Faits comme prévu, sans écart',
  repetitive: 'Moins de 12 h après la précédente',
} as const;

interface RunSectionProps {
  form: FormFields;
  /** Since the previous dive: shown, never stored (D-17). */
  proposal: SurfaceIntervalProposal | null;
}

/** Section 2: the stops and the repetitive dive, switches only (D-16, D-17). */
export function RunSection({ form, proposal }: RunSectionProps) {
  const { values, change, settle } = form;
  const shownProposal = values.repetitive ? proposal : null;

  const switchField = (field: keyof typeof HINTS, spokenMore?: string) => (
    <FieldSlot form={form} field={field}>
      <SwitchRow
        label={FIELD_NAMES[field]}
        hint={HINTS[field]}
        spokenMore={spokenMore}
        value={values[field]}
        onChange={(value) => {
          settle();
          change(field, value);
        }}
      />
    </FieldSlot>
  );

  return (
    <View>
      <View style={styles.first}>
        {switchField('safetyStop')}
        {values.safetyStop ? (
          <Pair form={form}>
            <NumberInput
              form={form}
              field="safetyStopDurationMin"
              isHalf
              label="Durée"
              spokenLabel={FIELD_NAMES.safetyStopDurationMin}
            />
            <NumberInput
              form={form}
              field="safetyStopDepthM"
              isHalf
              label="Profondeur"
              spokenLabel={FIELD_NAMES.safetyStopDepthM}
            />
          </Pair>
        ) : null}
      </View>
      <View style={styles.row}>{switchField('decompression')}</View>
      <View style={styles.row}>{switchField('stopsOk')}</View>
      <View style={styles.row}>
        {switchField(
          'repetitive',
          shownProposal === null ? undefined : spokenProposal(shownProposal),
        )}
        {shownProposal === null ? null : (
          <Text
            style={styles.proposal}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {surfaceIntervalProposalText(shownProposal)}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  first: {
    gap: theme.space[3],
    paddingBottom: theme.space[3],
  },
  row: {
    gap: theme.space[2],
    paddingVertical: theme.space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
  proposal: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
});
