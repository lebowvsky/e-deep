import type { DiveFormField, DiveFormValues } from '@e-deep/client/dive-form';
import type { ComponentRef, RefCallback } from 'react';
import type { TextInput, View } from 'react-native';

import type { FieldIssues } from '@/shared/ui/fieldText';
import type { TypedField } from './numberFields';
import type { DiveForm } from './useDiveForm';

/** What the form lends to its sections. */
export interface FormFields {
  values: DiveFormValues;
  change: DiveForm['change'];
  issuesOf: (field: DiveFormField) => FieldIssues;
  /** The text is enlarged: one field per line. */
  isOneColumn: boolean;
  /** The whole field, for the form to scroll to. */
  frameOf: (field: DiveFormField) => RefCallback<ComponentRef<typeof View>>;
  /** The button of a field with a picker, for the screen readers to go back to. */
  buttonOf: (field: DiveFormField) => RefCallback<ComponentRef<typeof View>>;
  focus: (field: DiveFormField) => void;
  /** The same for the screen readers only, when what they were on goes: no keyboard opens. */
  pointAt: (field: DiveFormField) => void;
  /** What makes an input one of the form: its focus, the bar over the keyboard, its check. */
  typedProps: (field: TypedField) => {
    ref: RefCallback<ComponentRef<typeof TextInput>>;
    isActive: boolean;
    onFocus: () => void;
    onBlur: () => void;
  };
  /** The field being filled has grown: it stays in sight. */
  keepInSight: () => void;
  /** Closes the keyboard and the picker: something else opens, or a field goes. */
  settle: () => void;
}
