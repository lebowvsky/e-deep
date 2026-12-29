import type { SaveDiveInput } from '@e-deep/client/dive-form';
import { saveDiveLocally } from '@e-deep/client/sync';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { newId } from '@/shared/lib/newId';

/**
 * Stands for the diver's level when the device does not know it (profile stored by an older version
 * of the app, not online since): the server sets the level itself, the next pull brings it back.
 */
const UNKNOWN_LEVEL_ID = '';

/**
 * Saves a new or edited dive on the device, with its new site if any, ready to be sent.
 * @throws ConnectionClosingError when the session is ending, or a SQLite error: nothing is saved.
 */
export async function saveDive(
  { me, logbook, localWrites }: Pick<SignedInSession, 'me' | 'logbook' | 'localWrites'>,
  { event, participation, observations, contacts, baseUpdatedAt }: SaveDiveInput,
): Promise<void> {
  const levels = await logbook.readLevels();
  const own = me.diver.level;
  const ownLevel = levels.find(({ agency, code }) => agency === own?.agency && code === own.code);
  await saveDiveLocally(
    localWrites,
    {
      event,
      participation,
      observations,
      site: contacts.site,
      // The sync takes no connection: the server links the contacts it knows.
      buddies: contacts.buddies.map(({ id, firstName, lastName, levelCode, isNew }) => ({
        id,
        firstName,
        lastName,
        levelCode,
        isNew,
      })),
      baseUpdatedAt,
    },
    {
      participationId: newId(),
      diverLevelId: ownLevel?.id ?? UNKNOWN_LEVEL_ID,
      levelIdOf: (code) => levels.find((level) => level.code === code)?.id ?? null,
      levelCodeOf: (id) => levels.find((level) => level.id === id)?.code ?? null,
    },
  );
}
