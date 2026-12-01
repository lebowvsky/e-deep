import { normalizeUuid } from '../../common/ids/uuid';

/** A connection's pair as stored: `diverAId < diverBId` (`ck_diver_connections__ordered`, D-47). */
export interface OrderedPair {
  readonly diverAId: string;
  readonly diverBId: string;
}

/**
 * The stored order of two distinct divers, whichever of them acts. The canonical (lowercase) form
 * sorts like PostgreSQL's `uuid` type. Never built from the client's order.
 *
 * @throws {Error} for the same diver twice: a connection links two distinct divers.
 */
export function orderedPair(first: string, second: string): OrderedPair {
  const [left, right] = [normalizeUuid(first), normalizeUuid(second)];
  if (left === right) {
    throw new Error('A connection links two distinct divers');
  }
  return left < right ? { diverAId: left, diverBId: right } : { diverAId: right, diverBId: left };
}

/** The other diver of a pair, seen from `me`. */
export function otherOf(pair: OrderedPair, me: string): string {
  return pair.diverAId === normalizeUuid(me) ? pair.diverBId : pair.diverAId;
}
