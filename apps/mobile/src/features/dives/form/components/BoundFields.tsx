import type { DiveFormField } from '@e-deep/client/dive-form';
import { capitalize, normalizeNumberInput } from '@e-deep/client/format';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { IconName } from '@/shared/ui/Icon';
import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { theme } from '@/theme/theme';

import type { FormFields } from '../formFields';
import { FIELD_NAMES } from '../formText';
import { NUMBER_FIELDS, type NumberField, type TextField } from '../numberFields';
import { FieldFrame, InputField } from '@/shared/ui/Field';
import { spokenIssue } from '@/shared/ui/fieldText';

/** Two fields side by side, or one under the other when the text is enlarged. */
export function Pair({ form, children }: { form: FormFields; children: ReactNode }) {
  return <View style={form.isOneColumn ? styles.stacked : styles.pair}>{children}</View>;
}

interface SlotProps {
  form: FormFields;
  field: DiveFormField;
  /** One of a `Pair`. */
  isHalf?: boolean | undefined;
  children: ReactNode;
}

/** The place of a field: what the form scrolls to. */
export function FieldSlot({ form, field, isHalf = false, children }: SlotProps) {
  const { frameOf, isOneColumn } = form;
  return (
    <View ref={frameOf(field)} collapsable={false} style={isHalf && !isOneColumn && styles.half}>
      {children}
    </View>
  );
}

interface NumberInputProps {
  form: FormFields;
  field: NumberField;
  isHalf?: boolean;
  label?: string;
  spokenLabel?: string;
  required?: boolean;
  hint?: string | undefined;
  spokenHint?: string | undefined;
  leading?: IconName;
}

export function NumberInput({ form, field, isHalf, label, ...texts }: NumberInputProps) {
  const { typedProps, issuesOf, values, change } = form;
  const spec = NUMBER_FIELDS[field];
  return (
    <FieldSlot form={form} field={field} isHalf={isHalf}>
      <InputField
        {...typedProps(field)}
        {...issuesOf(field)}
        {...texts}
        label={label ?? FIELD_NAMES[field]}
        unit={spec.unit}
        keyboardType={spec.decimal ? 'decimal-pad' : 'number-pad'}
        value={values[field]}
        onChangeText={(text) => change(field, normalizeNumberInput(text, spec))}
      />
    </FieldSlot>
  );
}

interface LineInputProps {
  form: FormFields;
  field: Exclude<TextField, 'species'>;
  hint?: string;
  maxLength: number;
  /** Grows with its text. */
  isMultiline?: boolean;
}

export function LineInput({ form, field, isMultiline = false, ...input }: LineInputProps) {
  const { typedProps, issuesOf, values, change, keepInSight } = form;
  return (
    <FieldSlot form={form} field={field}>
      <InputField
        {...typedProps(field)}
        {...issuesOf(field)}
        {...input}
        label={FIELD_NAMES[field]}
        multiline={isMultiline}
        scrollEnabled={!isMultiline}
        onContentSizeChange={isMultiline ? keepInSight : undefined}
        value={values[field]}
        onChangeText={(text) => change(field, text)}
      />
    </FieldSlot>
  );
}

/** The fields with a choice that may be left out. */
type ChoiceFieldName =
  'tankMaterial' | 'suitType' | 'entryType' | 'timeOfDay' | 'seaState' | 'currentStrength';

interface ChoiceFieldProps<Value extends string> {
  form: FormFields;
  field: ChoiceFieldName;
  options: readonly { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value | null) => void;
}

/** A choice, taken back by a second press. */
export function ChoiceField<Value extends string>({
  form,
  field,
  options,
  value,
  onChange,
}: ChoiceFieldProps<Value>) {
  const { issuesOf, isOneColumn } = form;
  const issues = issuesOf(field);
  const issue = spokenIssue(issues);
  const label = FIELD_NAMES[field];
  return (
    <FieldSlot form={form} field={field}>
      <FieldFrame label={label} {...issues}>
        <SegmentedControl
          label={issue === null ? label : `${label}, ${issue}`}
          options={options}
          value={value}
          selectedHint="Toucher à nouveau pour retirer ce choix"
          isStacked={isOneColumn}
          onChange={(chosen) => onChange(chosen === value ? null : chosen)}
        />
      </FieldFrame>
    </FieldSlot>
  );
}

/** (`['STEEL']`, « acier ») → « Acier » */
export const choicesOf = <Value extends string>(
  values: readonly Value[],
  labels: Record<Value, string>,
) => values.map((value) => ({ value, label: capitalize(labels[value]) }));

const styles = StyleSheet.create({
  pair: {
    flexDirection: 'row',
    gap: theme.space[3],
  },
  stacked: {
    gap: theme.space[5],
  },
  half: {
    flex: 1,
  },
});
