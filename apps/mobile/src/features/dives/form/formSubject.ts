// What the dive form is opened on: a new dive, or one of the log.
import {
  editDiveValues,
  editTarget,
  newDiveValues,
  type DiveFormFieldErrors,
  type DiveFormTarget,
  type DiveFormValues,
} from '@e-deep/client/dive-form';

import { editDraftKey, NEW_DIVE_DRAFT } from '@/shared/lib/localStore/formDrafts';

import type { LogbookDive } from '../toLoggedDive';

export interface FormSubject {
  title: string;
  saveLabel: string;
  initialValues: DiveFormValues;
  target: DiveFormTarget;
  draftKey: string;
  /** What the server refused of the values the form opens with. */
  refused: DiveFormFieldErrors | null;
}

export const newDiveSubject = (today: string): FormSubject => ({
  title: 'Nouvelle plongée',
  saveLabel: 'Enregistrer la plongée',
  initialValues: newDiveValues({ today }),
  target: { kind: 'create' },
  draftKey: NEW_DIVE_DRAFT,
  refused: null,
});

export function editedDiveSubject(dive: LogbookDive): FormSubject {
  const values = editDiveValues(dive);
  return {
    title: 'Modifier la plongée',
    saveLabel: 'Enregistrer les modifications',
    initialValues: {
      ...values,
      team: [
        // Without their level, which the section shows all the same: sent back, it would undo one
        // changed elsewhere since (D-21).
        ...values.team.map((member) => ({ ...member, level: '' })),
        ...dive.missingBuddyIds.map((id) => ({
          key: id,
          id,
          firstName: '',
          lastName: '',
          level: '',
        })),
      ],
    },
    target: editTarget(dive),
    draftKey: editDraftKey(dive.id),
    refused: dive.toFix,
  };
}
