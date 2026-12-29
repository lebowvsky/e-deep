import { BOUNDS } from '@e-deep/client/dive-form';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { ChipGroup, RemovableChip } from '@/shared/ui/Chip';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { FormFields } from '../../formFields';
import { FIELD_NAMES } from '../../formText';
import { FieldSlot, LineInput } from '../BoundFields';
import { InputField } from '@/shared/ui/Field';

interface NotesSectionProps {
  form: FormFields;
  /** What is typed in « Ajouter une espèce », not added yet. */
  typedSpecies: string;
  onTypeSpecies: (text: string) => void;
  /** Adds it; also done on leaving the field. */
  onAddSpecies: () => void;
}

/** Section 6: free notes and the species seen. */
export function NotesSection({
  form,
  typedSpecies,
  onTypeSpecies,
  onAddSpecies,
}: NotesSectionProps) {
  const { values, change, issuesOf, typedProps, pointAt } = form;
  const { species } = values;

  return (
    <>
      <LineInput form={form} field="notes" isMultiline maxLength={BOUNDS.notesLength} />
      <View style={styles.species}>
        {species.length === 0 ? null : (
          <View>
            <Text style={styles.label}>{FIELD_NAMES.species}</Text>
            <ChipGroup>
              {species.map((label) => (
                <RemovableChip
                  key={label}
                  label={label}
                  removeLabel={`${label}, retirer`}
                  onRemove={() => {
                    change(
                      'species',
                      species.filter((other) => other !== label),
                    );
                    pointAt('species');
                    AccessibilityInfo.announceForAccessibilityWithOptions(
                      `Espèce retirée : ${label}`,
                      { queue: true },
                    );
                  }}
                />
              ))}
            </ChipGroup>
          </View>
        )}
        <FieldSlot form={form} field="species">
          <InputField
            {...typedProps('species')}
            {...issuesOf('species')}
            label="Ajouter une espèce"
            placeholder="Exemple : murène"
            maxLength={BOUNDS.speciesLength}
            value={typedSpecies}
            onChangeText={onTypeSpecies}
            returnKeyType="done"
            // The keyboard stays: species often come several at a time.
            submitBehavior="submit"
            onSubmitEditing={onAddSpecies}
          />
        </FieldSlot>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  species: {
    gap: theme.space[3],
  },
  label: {
    ...nativeTextVariant('label'),
    color: theme.color.textMed,
  },
});
