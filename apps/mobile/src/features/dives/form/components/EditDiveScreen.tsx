import type { DiveFormSection } from '@e-deep/client/dive-form';
import { useState } from 'react';

import { DiveNotFound } from '../../components/DiveNotFound';
import { LogGate } from '../../components/LogGate';
import { editedDiveSubject } from '../formSubject';
import { DiveForm, type DiveFormProps } from './DiveForm';
import { FormSources } from './FormSources';

interface EditDiveScreenProps {
  id: string;
  /** The section to complete. */
  section?: DiveFormSection | undefined;
}

/** « Modifier la plongée » (screens 36 and 38). */
export function EditDiveScreen({ id, section }: EditDiveScreenProps) {
  return (
    <LogGate>
      {(session, sync) => (
        <FormSources session={session}>
          {(sources) => (
            <EditedDive id={id} section={section} session={session} sync={sync} {...sources} />
          )}
        </FormSources>
      )}
    </LogGate>
  );
}

function EditedDive({ id, ...props }: { id: string } & Omit<DiveFormProps, 'subject'>) {
  // Read once: a sync that changes the dive meanwhile, or deletes it, must neither replace what is
  // being typed nor the version it started from.
  const [subject] = useState(() => {
    const dive = props.log.find((entry) => entry.id === id);
    return dive === undefined ? null : editedDiveSubject(dive);
  });
  return subject === null ? <DiveNotFound /> : <DiveForm subject={subject} {...props} />;
}
