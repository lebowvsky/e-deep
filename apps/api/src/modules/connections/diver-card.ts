import type { ConnectionState, DiverCard } from '@e-deep/shared';
import { NotFoundException } from '@nestjs/common';
import { normalizeUuid } from '../../common/ids/uuid';
import type { Diver } from '../divers/diver.entity';
import type { DiverConnection } from './diver-connection.entity';

/** What a diver shows of themself to another one: name and avatar, nothing else (D77). */
export function toDiverCard(
  diver: Pick<Diver, 'id' | 'firstName' | 'lastName' | 'avatarUrl'>,
): DiverCard {
  return {
    id: diver.id,
    firstName: diver.firstName,
    lastName: diver.lastName,
    avatarUrl: diver.avatarUrl,
  };
}

/** A connection (or none) seen from `me`. */
export function connectionStateOf(connection: DiverConnection | null, me: string): ConnectionState {
  if (connection === null) {
    return 'none';
  }
  if (connection.status === 'accepted') {
    return 'accepted';
  }
  return normalizeUuid(connection.requestedById) === normalizeUuid(me) ? 'sent' : 'received';
}

/**
 * The one 404 of the connections (D77): an unknown, regenerated or own token, an unknown, own,
 * non-discoverable or blocked diver all answer exactly the same, so that nobody can tell who exists
 * nor who blocked them.
 */
export function diverNotFound(): NotFoundException {
  return new NotFoundException('Not found');
}
