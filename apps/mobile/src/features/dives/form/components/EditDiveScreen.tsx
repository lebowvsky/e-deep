import type { DiveFormSection } from '@e-deep/client/dive-form';
import { useState } from 'react';

import { DiveNotFound } from '../../components/DiveNotFound';
import { LogGate } from '../../components/LogGate';
import type { LogTab } from '../../logRoutes';
import { editedDiveSubject } from '../formSubject';
import { DiveForm, type DiveFormProps } from './DiveForm';
import { FormSources } from './FormSources';

interface EditDiveScreenProps {
  id: string;
  /** The section to complete. */
  section?: DiveFormSection | undefined;
  /** Where the dive was opened from, and is shown again once saved. */
  tab: LogTab;
}

/** « Modifier la plongée » (screens 36 and 38). */
export function EditDiveScreen({ id, section, tab }: EditDiveScreenProps) {
  return (
    <LogGate>
      {(session, sync) => (
        <FormSources session={session}>
          {(sources) => (
            <EditedDive
              id={id}
              section={section}
              tab={tab}
              session={session}
              sync={sync}
              {...sources}
            />
          )}
        </FormSources>
      )}
    </LogGate>
  );
}

type EditedDiveProps = { id: string; tab: LogTab } & Omit<DiveFormProps, 'subject' | 'tab'>;

function EditedDive({ id, ...props }: EditedDiveProps) {
  // Read once: a sync that changes the dive meanwhile, or deletes it, must neither replace what is
  // being typed nor the version it started from.
  const [subject] = useState(() => {
    const dive = props.log.find((entry) => entry.id === id);
    return dive === undefined ? null : editedDiveSubject(dive);
  });
  return subject === null ? (
    <DiveNotFound tab={props.tab} />
  ) : (
    <DiveForm subject={subject} {...props} />
  );
}
