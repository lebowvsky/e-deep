import { toDayValue } from '@e-deep/client/dive-form';
import { useState } from 'react';

import { LogGate } from '../../components/LogGate';
import { newDiveSubject } from '../formSubject';
import { DiveForm } from './DiveForm';
import { FormSources } from './FormSources';

/** « Nouvelle plongée » (screens 30 to 38). */
export function NewDiveScreen() {
  const [subject] = useState(() => newDiveSubject(toDayValue(new Date())));
  return (
    <LogGate>
      {(session, sync) => (
        <FormSources session={session}>
          {(sources) => <DiveForm subject={subject} session={session} sync={sync} {...sources} />}
        </FormSources>
      )}
    </LogGate>
  );
}
