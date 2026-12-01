import type {
  ConnectionsResponse,
  ConnectionView,
  ContactResponse,
  DiverSearchResponse,
  InvitePreview,
} from '@e-deep/shared';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { lockKeyForTransaction } from '../../common/database/advisory-lock';
import { queryRows } from '../../common/database/query-rows';
import {
  DomainValidationError,
  InvalidReferenceError,
  TooManyPendingRequestsError,
} from '../../common/errors/domain-errors';
import { isSameUuid } from '../../common/ids/uuid';
import { Buddy } from '../buddies/buddy.entity';
import { BuddiesService, type LinkedContactNames } from '../buddies/buddies.service';
import { Diver } from '../divers/diver.entity';
import { isBlockedEitherWayIn } from './blocks';
import { connectionStateOf, diverNotFound, toDiverCard } from './diver-card';
import { DiverConnection } from './diver-connection.entity';
import { handleProblem, normalizeHandle } from './handle';
import { InviteCodesService } from './invite-codes.service';
import { orderedPair, type OrderedPair } from './ordered-pair';

/** Most connection requests a diver may have sent and still pending (D77). */
export const MAX_PENDING_SENT_REQUESTS = 20;

/** Outcome of `POST /api/connections/requests`: a new request (`201`) or an existing state (`200`). */
export interface ConnectionRequestOutcome {
  readonly created: boolean;
  readonly connection: ConnectionView;
}

interface ConnectionRow {
  status: DiverConnection['status'];
  requested_by_id: string;
  created_at: Date;
  accepted_at: Date | null;
  diver_id: string;
  first_name: string;
  last_name: string | null;
  avatar_url: string | null;
  linked_buddy_id: string | null;
}

/** Connections of `$1`, with the other diver's profile and my live contact linked to them. */
const CONNECTIONS_SQL = `
  SELECT c.status, c.requested_by_id, c.created_at, c.accepted_at,
         d.id AS diver_id, d.first_name, d.last_name, d.avatar_url,
         b.id AS linked_buddy_id
    FROM diver_connections c
    JOIN divers d ON d.id = CASE WHEN c.diver_a_id = $1 THEN c.diver_b_id ELSE c.diver_a_id END
    LEFT JOIN buddies b
      ON b.owner_id = $1 AND b.linked_diver_id = d.id AND b.deleted_at IS NULL
   WHERE (c.diver_a_id = $1 OR c.diver_b_id = $1)`;

/**
 * Connections between divers (D-47, D77, RG-44 to RG-48): invitation by QR code or link, search by
 * exact pseudo, requests, acceptance, break, and the link of a contact to a connection (RG-45). A
 * connection grants no access to the dives (RG-10). The pair is always ordered by the service
 * (`orderedPair`) and the writes on a pair are serialised (advisory lock). An unknown, own or
 * blocked diver, or an unknown or regenerated token, answer the same 404 (`diverNotFound`).
 * Nothing is logged: neither a token, nor a pseudo, nor an id.
 */
@Injectable()
export class ConnectionsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly inviteCodes: InviteCodesService,
    private readonly buddies: BuddiesService,
  ) {}

  /** `GET /api/invites/:token`: who invites me, and where we stand. */
  async preview(me: string, token: string): Promise<InvitePreview> {
    const manager = this.dataSource.manager;
    const inviter = await this.inviterIn(manager, me, token);
    const connection = await findConnectionIn(manager, orderedPair(me, inviter.id));
    return { diver: toDiverCard(inviter), connection: connectionStateOf(connection, me) };
  }

  /**
   * `POST /api/invites/:token/accept` (RG-46): showing one's QR code is consent, so the connection
   * is accepted at once; a pending request, either way, becomes accepted. Idempotent.
   */
  acceptInvite(me: string, token: string): Promise<ConnectionView> {
    return this.dataSource.transaction(async (manager) => {
      const inviter = await this.inviterIn(manager, me, token);
      const pair = await lockPairIn(manager, me, inviter.id);
      const connection = await findConnectionIn(manager, pair);
      if (connection === null) {
        await insertConnectionIn(manager, pair, me, 'accepted');
      } else if (connection.status === 'pending') {
        await acceptIn(manager, pair);
      }
      return this.viewIn(manager, me, inviter.id);
    });
  }

  /**
   * `GET /api/divers/search?handle=`: the discoverable diver with exactly this pseudo (case and
   * surrounding spaces ignored), unless it is me or a block exists either way.
   *
   * @throws {DomainValidationError} for a pseudo that cannot exist (`handle: ['pattern']`).
   */
  async search(me: string, rawHandle: string): Promise<DiverSearchResponse> {
    const handle = normalizeHandle(rawHandle);
    if (handleProblem(handle) === 'pattern') {
      throw new DomainValidationError({ handle: ['pattern'] });
    }
    const manager = this.dataSource.manager;
    const diver = await manager.findOneBy(Diver, { handle, discoverable: true });
    if (
      diver === null ||
      isSameUuid(diver.id, me) ||
      (await isBlockedEitherWayIn(manager, me, diver.id))
    ) {
      return { results: [] };
    }
    const connection = await findConnectionIn(manager, orderedPair(me, diver.id));
    return {
      results: [{ diver: toDiverCard(diver), connection: connectionStateOf(connection, me) }],
    };
  }

  /** `GET /api/connections`: accepted, received and sent, newest first. */
  async list(me: string): Promise<ConnectionsResponse> {
    const rows = await queryRows<ConnectionRow>(
      this.dataSource,
      `${CONNECTIONS_SQL} ORDER BY COALESCE(c.accepted_at, c.created_at) DESC, d.id`,
      [me],
    );
    const views = rows.map((row) => toConnectionView(row, me));
    return {
      accepted: views.filter((view) => view.status === 'accepted'),
      received: views.filter((view) => view.status === 'pending' && !view.requestedByMe),
      sent: views.filter((view) => view.status === 'pending' && view.requestedByMe),
    };
  }

  /**
   * `POST /api/connections/requests`: asks a discoverable diver. A request they already sent me is
   * accepted instead; an existing connection or request of mine is answered as it is.
   *
   * @throws {NotFoundException} (`diverNotFound`) for an unknown, own, non-discoverable or blocked diver.
   * @throws {TooManyPendingRequestsError} past `MAX_PENDING_SENT_REQUESTS` pending requests sent.
   */
  request(me: string, targetId: string): Promise<ConnectionRequestOutcome> {
    return this.dataSource.transaction(async (manager) => {
      const target = await this.visibleDiverIn(manager, me, targetId);
      // Serialises my requests too: the quota is counted and enforced in the same transaction.
      await lockKeyForTransaction(manager, `connection-requests:${me.toLowerCase()}`);
      const pair = await lockPairIn(manager, me, target.id);
      const connection = await findConnectionIn(manager, pair);
      if (connection !== null) {
        if (connectionStateOf(connection, me) === 'received') {
          await acceptIn(manager, pair);
        }
        return { created: false, connection: await this.viewIn(manager, me, target.id) };
      }
      if (!target.discoverable) {
        throw diverNotFound();
      }
      if ((await countPendingSentIn(manager, me)) >= MAX_PENDING_SENT_REQUESTS) {
        throw new TooManyPendingRequestsError();
      }
      await insertConnectionIn(manager, pair, me, 'pending');
      return { created: true, connection: await this.viewIn(manager, me, target.id) };
    });
  }

  /**
   * `POST /api/connections/:diverId/accept`: accepts the request received from this diver.
   * Idempotent on an accepted connection.
   *
   * @throws {NotFoundException} (`diverNotFound`) when no request was received from them.
   */
  accept(me: string, otherId: string): Promise<ConnectionView> {
    return this.dataSource.transaction(async (manager) => {
      if (isSameUuid(me, otherId)) {
        throw diverNotFound();
      }
      const pair = await lockPairIn(manager, me, otherId);
      const state = connectionStateOf(await findConnectionIn(manager, pair), me);
      if (state === 'received') {
        await acceptIn(manager, pair);
      } else if (state !== 'accepted') {
        throw diverNotFound();
      }
      return this.viewIn(manager, me, otherId);
    });
  }

  /** `DELETE /api/connections/:diverId`: refuses, cancels or breaks (RG-47). Idempotent. */
  async remove(me: string, otherId: string): Promise<void> {
    if (isSameUuid(me, otherId)) {
      return;
    }
    await this.dataSource.transaction(async (manager) => {
      await lockPairIn(manager, me, otherId);
      await this.breakIn(manager, me, otherId);
    });
  }

  /**
   * RG-47, inside the caller's transaction (which holds the pair's lock): unlinks the contacts of
   * both divers that point at the other one (their `updated_at` advances, so the sync pulls it),
   * deletes the pending dive proposals either way, then the connection. Accepted and declined
   * proposals, and the dives recorded from them, are kept.
   */
  async breakIn(manager: EntityManager, first: string, second: string): Promise<void> {
    await this.buddies.unlinkBetweenIn(manager, first, second);
    await manager.query(
      `DELETE FROM dive_shares s
         USING dive_events e
        WHERE e.id = s.source_event_id AND s.status = 'pending'
          AND ((e.creator_id = $1 AND s.recipient_id = $2)
            OR (e.creator_id = $2 AND s.recipient_id = $1))`,
      [first, second],
    );
    await manager.delete(DiverConnection, orderedPair(first, second));
  }

  /**
   * `PUT /api/buddies/:id/link`: links my live contact to a diver I have an accepted connection
   * with, or unlinks it (`null`).
   *
   * @throws {NotFoundException} when the contact is not a live one of mine.
   * @throws {InvalidReferenceError} without an accepted connection with `diverId` (RG-45).
   * @throws {BuddyLinkConflictError} when another live contact of mine is linked to `diverId`.
   */
  link(me: string, buddyId: string, diverId: string | null): Promise<ContactResponse> {
    return this.dataSource.transaction(async (manager) => {
      if (!(await manager.existsBy(Buddy, { id: buddyId, ownerId: me, deletedAt: IsNull() }))) {
        throw new NotFoundException('Buddy not found');
      }
      if (diverId !== null && !isSameUuid(me, diverId)) {
        // Serialised with a break of the connection: the link cannot outlive it.
        await lockPairIn(manager, me, diverId);
      }
      // The connection is checked by the one rule of a link (`assertLinkableDiverIn`, RG-45).
      const buddy = await this.buddies.linkIn(manager, me, buddyId, diverId);
      if (buddy === null) {
        throw new NotFoundException('Buddy not found');
      }
      return toContactResponse(buddy);
    });
  }

  /**
   * `POST /api/connections/:diverId/contact`: a new contact linked to a connection, with the names
   * the front pre-filled from the profile (the last name typed when the profile has none), or the
   * live contact already linked to it.
   *
   * @throws {NotFoundException} (`diverNotFound`) without an accepted connection with this diver.
   */
  createContact(
    me: string,
    diverId: string,
    names: LinkedContactNames,
  ): Promise<{ readonly created: boolean; readonly contact: ContactResponse }> {
    return this.dataSource.transaction(async (manager) => {
      if (isSameUuid(me, diverId)) {
        throw diverNotFound();
      }
      await lockPairIn(manager, me, diverId);
      try {
        const { buddy, created } = await this.buddies.createLinkedIn(manager, me, diverId, {
          firstName: names.firstName.trim(),
          lastName: names.lastName.trim(),
        });
        return { created, contact: toContactResponse(buddy) };
      } catch (error) {
        // Not a linkable connection (RG-45): the 404 of the connections, like an unknown diver.
        throw error instanceof InvalidReferenceError ? diverNotFound() : error;
      }
    });
  }

  /** The owner of a token, if I may see them (not me, no block either way); else the 404. */
  private async inviterIn(manager: EntityManager, me: string, token: string): Promise<Diver> {
    const ownerId = await this.inviteCodes.ownerOfIn(manager, token);
    if (ownerId === null) {
      throw diverNotFound();
    }
    return this.visibleDiverIn(manager, me, ownerId);
  }

  /** An existing diver other than me, without a block either way; else the 404. */
  private async visibleDiverIn(
    manager: EntityManager,
    me: string,
    diverId: string,
  ): Promise<Diver> {
    if (isSameUuid(me, diverId)) {
      throw diverNotFound();
    }
    const diver = await manager.findOneBy(Diver, { id: diverId });
    if (diver === null || (await isBlockedEitherWayIn(manager, me, diver.id))) {
      throw diverNotFound();
    }
    return diver;
  }

  private async viewIn(
    manager: EntityManager,
    me: string,
    otherId: string,
  ): Promise<ConnectionView> {
    const [row] = await queryRows<ConnectionRow>(manager, `${CONNECTIONS_SQL} AND d.id = $2`, [
      me,
      otherId,
    ]);
    if (row === undefined) {
      throw diverNotFound();
    }
    return toConnectionView(row, me);
  }
}

/** Orders the pair and serialises the transactions that write it. */
async function lockPairIn(
  manager: EntityManager,
  first: string,
  second: string,
): Promise<OrderedPair> {
  const pair = orderedPair(first, second);
  await lockKeyForTransaction(manager, `connection:${pair.diverAId}:${pair.diverBId}`);
  return pair;
}

function findConnectionIn(
  manager: EntityManager,
  pair: OrderedPair,
): Promise<DiverConnection | null> {
  return manager.findOneBy(DiverConnection, { diverAId: pair.diverAId, diverBId: pair.diverBId });
}

async function insertConnectionIn(
  manager: EntityManager,
  pair: OrderedPair,
  requestedById: string,
  status: DiverConnection['status'],
): Promise<void> {
  await manager.insert(DiverConnection, {
    ...pair,
    status,
    requestedById: requestedById.toLowerCase(),
    acceptedAt: status === 'accepted' ? new Date() : null,
  });
}

async function acceptIn(manager: EntityManager, pair: OrderedPair): Promise<void> {
  await manager.update(DiverConnection, pair, { status: 'accepted', acceptedAt: new Date() });
}

function countPendingSentIn(manager: EntityManager, me: string): Promise<number> {
  return manager.countBy(DiverConnection, { requestedById: me.toLowerCase(), status: 'pending' });
}

function toConnectionView(row: ConnectionRow, me: string): ConnectionView {
  return {
    diver: toDiverCard({
      id: row.diver_id,
      firstName: row.first_name,
      lastName: row.last_name,
      avatarUrl: row.avatar_url,
    }),
    status: row.status,
    requestedByMe: isSameUuid(row.requested_by_id, me),
    createdAt: row.created_at.toISOString(),
    acceptedAt: row.accepted_at?.toISOString() ?? null,
    linkedBuddyId: row.linked_buddy_id,
  };
}

function toContactResponse(buddy: Buddy): ContactResponse {
  return {
    id: buddy.id,
    firstName: buddy.firstName,
    lastName: buddy.lastName,
    linkedDiverId: buddy.linkedDiverId,
  };
}
