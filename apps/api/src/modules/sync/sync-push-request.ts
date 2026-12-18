import type { ApiFieldErrors, SyncChange } from '@e-deep/shared';
import { ClientOutdatedError } from '../../common/errors/domain-errors';
import { isSyncInstant, type SyncInstant } from '../../common/sync/sync-instant';
import { UNKNOWN_PROPERTY_FIELD, validationFailed } from '../../common/validation/field-errors';
import { SYNC_PROTOCOL_VERSION } from './sync-pull-query';

/** Most changes in one push (D-39). */
export const MAX_PUSH_CHANGES = 25;

/**
 * Deepest nesting of objects and arrays accepted in the body, the body itself being level 1. The
 * deepest legitimate path has 6 levels (body, `changes`, a change, its `record`, then
 * `site.details` or `buddies` and one of them): the margin leaves room for the protocol to grow.
 * Deeper, the body is refused before anything recurses into it (class-transformer would overflow
 * the stack into a `500` for the whole batch).
 */
export const MAX_PUSH_BODY_DEPTH = 16;

/** A JSON object as parsed: its values are still unchecked. */
export type UncheckedObject = Readonly<Record<string, unknown>>;

/**
 * A change whose shape the envelope has checked (a known kind, its keys), not its content: each
 * record is validated on its own by its DTO (`SyncPushService`), so that an invalid record is an
 * `invalid` result and never refuses the batch.
 */
export type UncheckedChange =
  | { readonly kind: 'site' | 'dive'; readonly record: UncheckedObject }
  | { readonly kind: 'dive-delete'; readonly fields: UncheckedObject };

/** The envelope of `POST /api/sync/push`, checked. */
export interface SyncPushBatch {
  /** `serverTime` of the client's last complete pull, checked against the purge horizon. */
  readonly lastPulledAt: SyncInstant;
  /** 1 to `MAX_PUSH_CHANGES`, in the order to apply them. */
  readonly changes: readonly UncheckedChange[];
}

type ChangeKind = SyncChange['kind'];

const ENVELOPE_KEYS: ReadonlySet<string> = new Set(['protocolVersion', 'lastPulledAt', 'changes']);

/** The keys of a change, by kind. */
const CHANGE_KEYS: Readonly<Record<ChangeKind, ReadonlySet<string>>> = {
  site: new Set(['kind', 'record']),
  dive: new Set(['kind', 'record']),
  'dive-delete': new Set(['kind', 'id', 'baseUpdatedAt']),
};

function isChangeKind(value: unknown): value is ChangeKind {
  return typeof value === 'string' && Object.hasOwn(CHANGE_KEYS, value);
}

function isObject(value: unknown): value is UncheckedObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads the body of `POST /api/sync/push` by hand rather than through a DTO, so that the order of
 * the checks is the protocol's (D-44), as for the pull (`parseSyncPullQuery`): an integer
 * `protocolVersion` other than the supported one answers `409 client-outdated` whatever else is
 * wrong; then every envelope error is one `400 validation-failed` (`protocolVersion` absent or not
 * an integer, `lastPulledAt` not a `SyncInstant`, `changes` not an array of 1 to 25 changes of a
 * known kind with their own keys, an unknown key). A body nested deeper than `MAX_PUSH_BODY_DEPTH`
 * is refused alone (`_body: too-deep`), after the version (a top-level property) and before
 * anything else reads it. The errors never echo a value nor a key sent.
 *
 * @throws {ClientOutdatedError} | {BadRequestException}
 */
export function parseSyncPushRequest(body: unknown): SyncPushBatch {
  if (!isObject(body)) {
    throw validationFailed({ _body: ['type'] });
  }
  const version = body.protocolVersion;
  if (typeof version === 'number' && Number.isInteger(version)) {
    if (version !== SYNC_PROTOCOL_VERSION) {
      throw new ClientOutdatedError();
    }
  }
  if (exceedsDepth(body, MAX_PUSH_BODY_DEPTH)) {
    throw validationFailed({ _body: ['too-deep'] });
  }

  const fieldErrors: ApiFieldErrors = {};
  const versionError = integerError(version);
  if (versionError !== null) {
    fieldErrors.protocolVersion = [versionError];
  }

  const { lastPulledAt } = body;
  if (lastPulledAt === undefined || lastPulledAt === null) {
    fieldErrors.lastPulledAt = ['required'];
  } else if (typeof lastPulledAt !== 'string') {
    fieldErrors.lastPulledAt = ['type'];
  } else if (!isSyncInstant(lastPulledAt)) {
    fieldErrors.lastPulledAt = ['sync-instant'];
  }

  const changes = readChanges(body.changes, fieldErrors);

  if (Object.keys(body).some((key) => !ENVELOPE_KEYS.has(key))) {
    fieldErrors[UNKNOWN_PROPERTY_FIELD] = ['unknown'];
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    typeof lastPulledAt !== 'string' ||
    !isSyncInstant(lastPulledAt)
  ) {
    throw validationFailed(fieldErrors);
  }
  return { lastPulledAt, changes };
}

/**
 * Whether `root` nests objects and arrays (both count) deeper than `maxDepth`, `root` being level
 * 1. Iterative, with an explicit stack: a recursion could itself overflow on the body it guards.
 * Stops at the first container too deep; the work is bounded by the size of the body.
 */
export function exceedsDepth(root: unknown, maxDepth: number): boolean {
  if (!isContainer(root)) {
    return false;
  }
  const stack: { readonly value: object; readonly depth: number }[] = [{ value: root, depth: 1 }];
  for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
    const { value, depth } = next;
    if (depth > maxDepth) {
      return true;
    }
    const children: readonly unknown[] = Array.isArray(value) ? value : Object.values(value);
    for (const child of children) {
      if (isContainer(child)) {
        stack.push({ value: child, depth: depth + 1 });
      }
    }
  }
  return false;
}

function isContainer(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

/** `null` for an integer, else the code of why it is none. */
function integerError(value: unknown): string | null {
  if (value === undefined || value === null) {
    return 'required';
  }
  if (typeof value !== 'number') {
    return 'type';
  }
  return Number.isInteger(value) ? null : 'integer';
}

/** The changes, their errors added to `fieldErrors` (none read when the array is out of bounds). */
function readChanges(value: unknown, fieldErrors: ApiFieldErrors): UncheckedChange[] {
  if (value === undefined || value === null) {
    fieldErrors.changes = ['required'];
    return [];
  }
  if (!Array.isArray(value)) {
    fieldErrors.changes = ['type'];
    return [];
  }
  if (value.length === 0) {
    fieldErrors.changes = ['too-few'];
    return [];
  }
  if (value.length > MAX_PUSH_CHANGES) {
    fieldErrors.changes = ['too-many'];
    return [];
  }
  const changes: UncheckedChange[] = [];
  value.forEach((change: unknown, index) => {
    const read = readChange(change, `changes.${String(index)}`, fieldErrors);
    if (read !== null) {
      changes.push(read);
    }
  });
  return changes;
}

function readChange(
  change: unknown,
  path: string,
  fieldErrors: ApiFieldErrors,
): UncheckedChange | null {
  if (!isObject(change)) {
    fieldErrors[path] = ['type'];
    return null;
  }
  const { kind } = change;
  if (kind === undefined || kind === null) {
    fieldErrors[`${path}.kind`] = ['required'];
    return null;
  }
  if (!isChangeKind(kind)) {
    fieldErrors[`${path}.kind`] = ['in'];
    return null;
  }
  if (Object.keys(change).some((key) => !CHANGE_KEYS[kind].has(key))) {
    fieldErrors[UNKNOWN_PROPERTY_FIELD] = ['unknown'];
  }
  if (kind === 'dive-delete') {
    // Its values are checked by `SyncDiveDeleteDto`, without `kind` (not one of its fields).
    return { kind, fields: { id: change.id, baseUpdatedAt: change.baseUpdatedAt } };
  }
  const { record } = change;
  if (record === undefined || record === null) {
    fieldErrors[`${path}.record`] = ['required'];
    return null;
  }
  if (!isObject(record)) {
    fieldErrors[`${path}.record`] = ['type'];
    return null;
  }
  return { kind, record };
}
