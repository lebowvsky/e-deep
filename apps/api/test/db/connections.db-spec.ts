import { randomBytes } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import {
  BuddyLinkConflictError,
  DomainValidationError,
  HandleTakenError,
  InvalidReferenceError,
  TooManyPendingRequestsError,
} from '../../src/common/errors/domain-errors';
import { Buddy } from '../../src/modules/buddies/buddy.entity';
import { BuddiesService } from '../../src/modules/buddies/buddies.service';
import { BlocksService } from '../../src/modules/connections/blocks.service';
import {
  ConnectionsService,
  MAX_PENDING_SENT_REQUESTS,
} from '../../src/modules/connections/connections.service';
import { DiverBlock } from '../../src/modules/connections/diver-block.entity';
import { DiverConnection } from '../../src/modules/connections/diver-connection.entity';
import { DiverInviteCode } from '../../src/modules/connections/diver-invite-code.entity';
import { HandlesService } from '../../src/modules/connections/handles.service';
import { InviteCodesService } from '../../src/modules/connections/invite-codes.service';
import { orderedPair } from '../../src/modules/connections/ordered-pair';
import { Diver } from '../../src/modules/divers/diver.entity';
import { Fixtures, SYNC_SETTINGS_90_DAYS } from './support/fixtures';
import { selectRows, updatedAtOf, violating } from './support/sql';
import { createTestDataSource, resetDatabase } from './support/test-database';

// Connections between divers (D-47 to D-53, D77, D78, docs/plans/buddy-connections.md lot 1):
// schema constraints, then the services on the `_test` database.

const WEB_PUBLIC_URL = 'https://edeep.example.test';
const INVITE_LINK = new RegExp(`^${WEB_PUBLIC_URL}/invite/([A-Za-z0-9_-]{43})$`);
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('connections between divers (db)', () => {
  let dataSource: DataSource;
  let fixtures: Fixtures;
  let inviteCodes: InviteCodesService;
  let connections: ConnectionsService;
  let blocks: BlocksService;
  let handles: HandlesService;

  beforeAll(async () => {
    dataSource = await createTestDataSource().initialize();
    fixtures = new Fixtures(dataSource);
    inviteCodes = new InviteCodesService(dataSource, {
      tokenKey: randomBytes(32),
      webPublicUrl: WEB_PUBLIC_URL,
    });
    connections = new ConnectionsService(
      dataSource,
      inviteCodes,
      new BuddiesService(dataSource, SYNC_SETTINGS_90_DAYS),
    );
    blocks = new BlocksService(dataSource, connections);
    handles = new HandlesService(dataSource);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  async function fourDivers() {
    return [
      await fixtures.diver(),
      await fixtures.diver(),
      await fixtures.diver(),
      await fixtures.diver(),
    ] as const;
  }

  /** The token of a diver's current QR code. */
  async function tokenOf(diverId: string): Promise<string> {
    return tokenIn((await inviteCodes.linkOf(diverId)).url);
  }

  function tokenIn(url: string): string {
    const token = INVITE_LINK.exec(url)?.[1];
    if (token === undefined) {
      throw new Error('Not an invitation link');
    }
    return token;
  }

  async function connectionOf(first: string, second: string): Promise<DiverConnection | null> {
    return dataSource.manager.findOneBy(DiverConnection, orderedPair(first, second));
  }

  async function discoverable(handle: string) {
    const diver = await fixtures.diver();
    await handles.update(diver.id, { handle, discoverable: true });
    return diver;
  }

  /** The same 404 for every refused lookup, whatever the reason. */
  const notFound = expect.objectContaining({
    constructor: NotFoundException,
    message: 'Not found',
  }) as unknown;

  describe('schema constraints', () => {
    it('stores a pair in order only, once, with its acceptance date when accepted', async () => {
      const [first, second] = [await fixtures.diver(), await fixtures.diver()];
      const { diverAId, diverBId } = orderedPair(first.id, second.id);
      const insert = (values: Partial<DiverConnection>) =>
        dataSource.manager.insert(DiverConnection, {
          diverAId,
          diverBId,
          status: 'pending',
          requestedById: diverAId,
          acceptedAt: null,
          ...values,
        });

      await expect(insert({ diverAId: diverBId, diverBId: diverAId })).rejects.toEqual(
        violating('ck_diver_connections__ordered'),
      );
      await expect(insert({ diverBId: diverAId })).rejects.toEqual(
        violating('ck_diver_connections__ordered'),
      );
      await expect(insert({ status: 'declined' as DiverConnection['status'] })).rejects.toEqual(
        violating('ck_diver_connections__status'),
      );
      await expect(insert({ requestedById: (await fixtures.diver()).id })).rejects.toEqual(
        violating('ck_diver_connections__requested_by'),
      );
      await expect(insert({ status: 'accepted' })).rejects.toEqual(
        violating('ck_diver_connections__accepted_at'),
      );
      await expect(insert({ acceptedAt: new Date() })).rejects.toEqual(
        violating('ck_diver_connections__accepted_at'),
      );
      await insert({});
      await expect(insert({})).rejects.toEqual(violating('pk_diver_connections'));
    });

    it('refuses blocking oneself, or twice', async () => {
      const [blocker, blocked] = [await fixtures.diver(), await fixtures.diver()];

      await expect(fixtures.block(blocker.id, blocker.id)).rejects.toEqual(
        violating('ck_diver_blocks__not_self'),
      );
      await fixtures.block(blocker.id, blocked.id);
      await expect(fixtures.block(blocker.id, blocked.id)).rejects.toEqual(
        violating('pk_diver_blocks'),
      );
    });

    it('checks the invitation codes: one per diver, a positive version, a unique 32-byte hash', async () => {
      const [first, second] = [await fixtures.diver(), await fixtures.diver()];
      const insert = (diverId: string, values: Partial<DiverInviteCode> = {}) =>
        dataSource.manager.insert(DiverInviteCode, {
          diverId,
          version: 1,
          tokenHash: Buffer.alloc(32, 1),
          ...values,
        });

      await expect(insert(first.id, { version: 0 })).rejects.toEqual(
        violating('ck_diver_invite_codes__version'),
      );
      await expect(insert(first.id, { tokenHash: Buffer.alloc(31, 1) })).rejects.toEqual(
        violating('ck_diver_invite_codes__token_hash'),
      );
      await insert(first.id);
      await expect(insert(first.id, { tokenHash: Buffer.alloc(32, 2) })).rejects.toEqual(
        violating('pk_diver_invite_codes'),
      );
      await expect(insert(second.id)).rejects.toEqual(
        violating('uq_diver_invite_codes__token_hash'),
      );
    });

    it.each(['Marine', 'ma', 'marine-r', 'marine r', 'a'.repeat(31)])(
      'refuses the stored pseudo %p',
      async (handle) => {
        const diver = await fixtures.diver();

        await expect(
          dataSource.manager.update(Diver, { id: diver.id }, { handle }),
        ).rejects.toEqual(violating('ck_divers__handle'));
      },
    );

    it('keeps a pseudo unique, and visibility requires a pseudo', async () => {
      const [first, second] = [await fixtures.diver(), await fixtures.diver()];
      await dataSource.manager.update(Diver, { id: first.id }, { handle: 'marine_r' });

      await expect(
        dataSource.manager.update(Diver, { id: second.id }, { handle: 'marine_r' }),
      ).rejects.toEqual(violating('uq_divers__handle'));
      await expect(
        dataSource.manager.update(Diver, { id: second.id }, { discoverable: true }),
      ).rejects.toEqual(violating('ck_divers__discoverable_needs_handle'));
    });

    it('defaults a diver to no pseudo and not discoverable', async () => {
      const diver = await fixtures.diver();

      expect(await dataSource.manager.findOneByOrFail(Diver, { id: diver.id })).toMatchObject({
        handle: null,
        discoverable: false,
      });
    });

    it('erases the connections, blocks and invitation code of a deleted account (cascade)', async () => {
      const [leaving, other] = [await fixtures.diver(), await fixtures.diver()];
      await fixtures.connection(leaving.id, other.id);
      await fixtures.block(other.id, leaving.id);
      await inviteCodes.linkOf(leaving.id);
      const contact = await fixtures.buddy(other.id, { linkedDiverId: leaving.id });

      await dataSource.manager.delete(Diver, { id: leaving.id });

      expect(await dataSource.manager.count(DiverConnection)).toBe(0);
      expect(await dataSource.manager.count(DiverBlock)).toBe(0);
      expect(await dataSource.manager.count(DiverInviteCode)).toBe(0);
      expect(await dataSource.manager.findOneByOrFail(Buddy, { id: contact.id })).toMatchObject({
        linkedDiverId: null,
      });
    });
  });

  describe('pseudo (PUT /api/me/handle)', () => {
    it('stores the pseudo trimmed and lowercased', async () => {
      const diver = await fixtures.diver();

      await expect(
        handles.update(diver.id, { handle: '  Marine_R ', discoverable: true }),
      ).resolves.toEqual({ handle: 'marine_r', discoverable: true });
      expect(await dataSource.manager.findOneByOrFail(Diver, { id: diver.id })).toMatchObject({
        handle: 'marine_r',
        discoverable: true,
      });
    });

    it.each([
      ['ma', { handle: ['pattern'] }],
      ['marine-r', { handle: ['pattern'] }],
      ['Admin', { handle: ['reserved'] }],
      ['support', { handle: ['reserved'] }],
    ])('refuses %p', async (handle, fieldErrors) => {
      const diver = await fixtures.diver();

      await expect(handles.update(diver.id, { handle, discoverable: false })).rejects.toEqual(
        new DomainValidationError(fieldErrors),
      );
    });

    it('refuses being discoverable without a pseudo', async () => {
      const diver = await fixtures.diver();

      await expect(handles.update(diver.id, { handle: null, discoverable: true })).rejects.toEqual(
        new DomainValidationError({ discoverable: ['requires-handle'] }),
      );
    });

    it('refuses a pseudo already used, whatever its case', async () => {
      await discoverable('marine_r');
      const second = await fixtures.diver();

      await expect(
        handles.update(second.id, { handle: 'MARINE_R', discoverable: false }),
      ).rejects.toThrow(HandleTakenError);
    });

    it('removes the pseudo', async () => {
      const diver = await discoverable('marine_r');

      await expect(
        handles.update(diver.id, { handle: null, discoverable: false }),
      ).resolves.toEqual({ handle: null, discoverable: false });
    });
  });

  describe('invitation code (GET /api/me/invite-code, rotate)', () => {
    it('creates the code on first use, then shows the same link; only the hash is stored', async () => {
      const diver = await fixtures.diver();

      const first = await inviteCodes.linkOf(diver.id);
      const second = await inviteCodes.linkOf(diver.id);

      expect(first.url).toMatch(INVITE_LINK);
      expect(second).toEqual(first);
      const [row] = await selectRows<{ version: number; token_hash: Buffer }>(
        dataSource,
        'SELECT version, token_hash FROM diver_invite_codes WHERE diver_id = $1',
        [diver.id],
      );
      expect(row?.version).toBe(1);
      expect(row?.token_hash.toString('utf8')).not.toContain(tokenIn(first.url));
    });

    it('rotates: a new link, and the previous QR code stops working', async () => {
      const [owner, scanner] = [await fixtures.diver(), await fixtures.diver()];
      const before = await tokenOf(owner.id);

      const after = tokenIn((await inviteCodes.rotate(owner.id)).url);

      expect(after).not.toBe(before);
      await expect(connections.preview(scanner.id, before)).rejects.toEqual(notFound);
      await expect(connections.preview(scanner.id, after)).resolves.toMatchObject({
        diver: { id: owner.id },
      });
    });

    it('rotates a code never shown', async () => {
      const diver = await fixtures.diver();

      await expect(inviteCodes.rotate(diver.id)).resolves.toMatchObject({
        url: expect.stringMatching(INVITE_LINK) as unknown,
      });
    });
  });

  describe('QR code (GET /api/invites/:token, POST …/accept)', () => {
    it('previews the inviter: name and avatar only, and where we stand', async () => {
      const [owner, scanner] = [await fixtures.diver(), await fixtures.diver()];

      await expect(connections.preview(scanner.id, await tokenOf(owner.id))).resolves.toEqual({
        diver: { id: owner.id, firstName: 'Alex', lastName: 'Martin', avatarUrl: null },
        connection: 'none',
      });
    });

    it('connects at once (RG-46), idempotently', async () => {
      const [owner, scanner] = [await fixtures.diver(), await fixtures.diver()];
      const token = await tokenOf(owner.id);

      const view = await connections.acceptInvite(scanner.id, token);
      await connections.acceptInvite(scanner.id, token);

      expect(view).toMatchObject({
        diver: { id: owner.id },
        status: 'accepted',
        requestedByMe: true,
      });
      expect(await connectionOf(owner.id, scanner.id)).toMatchObject({ status: 'accepted' });
      await expect(connections.preview(owner.id, await tokenOf(scanner.id))).resolves.toMatchObject(
        { connection: 'accepted' },
      );
    });

    it.each([
      ['sent by the scanner', 'scanner'],
      ['received by the scanner', 'owner'],
    ] as const)('accepts a pending request %s', async (_case, requester) => {
      const [owner, scanner] = [await fixtures.diver(), await fixtures.diver()];
      const ids = { owner: owner.id, scanner: scanner.id };
      await fixtures.connection(
        ids[requester],
        requester === 'owner' ? scanner.id : owner.id,
        'pending',
      );

      await connections.acceptInvite(scanner.id, await tokenOf(owner.id));

      expect(await connectionOf(owner.id, scanner.id)).toMatchObject({
        status: 'accepted',
        requestedById: ids[requester],
      });
    });

    it('answers the same 404 for my own, an unknown or a malformed token, and when either blocked the other', async () => {
      const [owner, scanner, blocker, blocked] = await fourDivers();
      await fixtures.block(blocker.id, scanner.id);
      await fixtures.block(scanner.id, blocked.id);
      const refused = [
        await tokenOf(scanner.id),
        'A'.repeat(43),
        'not-a-token',
        await tokenOf(blocker.id),
        await tokenOf(blocked.id),
      ];

      for (const token of refused) {
        await expect(connections.preview(scanner.id, token)).rejects.toEqual(notFound);
        await expect(connections.acceptInvite(scanner.id, token)).rejects.toEqual(notFound);
      }
      expect(await dataSource.manager.count(DiverConnection)).toBe(0);
      await expect(connections.preview(scanner.id, await tokenOf(owner.id))).resolves.toBeDefined();
    });
  });

  describe('search by pseudo (GET /api/divers/search)', () => {
    it('finds a discoverable diver by exact pseudo, case and spaces ignored', async () => {
      const [target, me] = [await discoverable('marine_r'), await fixtures.diver()];

      await expect(connections.search(me.id, '  MARINE_R ')).resolves.toEqual({
        results: [
          {
            diver: { id: target.id, firstName: 'Alex', lastName: 'Martin', avatarUrl: null },
            connection: 'none',
          },
        ],
      });
      await expect(connections.search(me.id, 'marine')).resolves.toEqual({ results: [] });
    });

    it('finds nobody who is not discoverable, myself, or blocked either way', async () => {
      const me = await discoverable('me_myself');
      const hidden = await fixtures.diver();
      await handles.update(hidden.id, { handle: 'hidden_one', discoverable: false });
      const blocker = await discoverable('blocker');
      const blocked = await discoverable('blocked_one');
      await fixtures.block(blocker.id, me.id);
      await fixtures.block(me.id, blocked.id);

      for (const handle of ['hidden_one', 'me_myself', 'blocker', 'blocked_one']) {
        await expect(connections.search(me.id, handle)).resolves.toEqual({ results: [] });
      }
    });

    it('refuses a pseudo that cannot exist', async () => {
      const me = await fixtures.diver();

      await expect(connections.search(me.id, 'a-b')).rejects.toEqual(
        new DomainValidationError({ handle: ['pattern'] }),
      );
    });

    it('tells a request sent from a request received', async () => {
      const [me, target, asker] = [
        await fixtures.diver(),
        await discoverable('target'),
        await discoverable('asker'),
      ];
      await fixtures.connection(me.id, target.id, 'pending');
      await fixtures.connection(asker.id, me.id, 'pending');

      await expect(connections.search(me.id, 'target')).resolves.toMatchObject({
        results: [{ connection: 'sent' }],
      });
      await expect(connections.search(me.id, 'asker')).resolves.toMatchObject({
        results: [{ connection: 'received' }],
      });
    });
  });

  describe('requests (POST /api/connections/requests, accept)', () => {
    it('sends a pending request to a discoverable diver, once', async () => {
      const [me, target] = [await fixtures.diver(), await discoverable('target')];

      const first = await connections.request(me.id, target.id);
      const again = await connections.request(me.id, target.id);

      expect(first).toMatchObject({
        created: true,
        connection: { status: 'pending', requestedByMe: true },
      });
      expect(again).toMatchObject({ created: false, connection: { status: 'pending' } });
    });

    it('accepts instead when the target already asked me', async () => {
      const [me, target] = [await fixtures.diver(), await fixtures.diver()];
      await fixtures.connection(target.id, me.id, 'pending');

      await expect(connections.request(me.id, target.id)).resolves.toMatchObject({
        created: false,
        connection: { status: 'accepted', requestedByMe: false },
      });
    });

    it('answers the same 404 for a diver unknown, myself, not discoverable or blocked', async () => {
      const me = await fixtures.diver();
      const hidden = await fixtures.diver();
      const blocker = await discoverable('blocker');
      await fixtures.block(blocker.id, me.id);

      for (const id of [hidden.id, me.id, blocker.id, '01900000-0000-7000-8000-0000000000aa']) {
        await expect(connections.request(me.id, id)).rejects.toEqual(notFound);
      }
    });

    it(`refuses more than ${MAX_PENDING_SENT_REQUESTS} pending requests sent`, async () => {
      const me = await fixtures.diver();
      for (let index = 0; index < MAX_PENDING_SENT_REQUESTS; index += 1) {
        await fixtures.connection(me.id, (await fixtures.diver()).id, 'pending');
      }
      const target = await discoverable('one_more');

      await expect(connections.request(me.id, target.id)).rejects.toThrow(
        TooManyPendingRequestsError,
      );
    });

    it('accepts a request received; not one I sent, nor none', async () => {
      const [me, asker, asked, stranger] = await fourDivers();
      await fixtures.connection(asker.id, me.id, 'pending');
      await fixtures.connection(me.id, asked.id, 'pending');

      await expect(connections.accept(me.id, asker.id)).resolves.toMatchObject({
        status: 'accepted',
      });
      await expect(connections.accept(me.id, asker.id)).resolves.toMatchObject({
        status: 'accepted',
      });
      await expect(connections.accept(me.id, asked.id)).rejects.toEqual(notFound);
      await expect(connections.accept(me.id, stranger.id)).rejects.toEqual(notFound);
    });

    it('lists accepted, received and sent, with my contact linked to each', async () => {
      const [me, friend, asker, asked] = await fourDivers();
      await fixtures.connection(friend.id, me.id);
      await fixtures.connection(asker.id, me.id, 'pending');
      await fixtures.connection(me.id, asked.id, 'pending');
      const contact = await fixtures.buddy(me.id, { linkedDiverId: friend.id });

      const list = await connections.list(me.id);

      expect(list.accepted).toEqual([
        expect.objectContaining({
          diver: expect.objectContaining({ id: friend.id }) as unknown,
          linkedBuddyId: contact.id,
        }),
      ]);
      expect(list.received.map((view) => view.diver.id)).toEqual([asker.id]);
      expect(list.sent.map((view) => view.diver.id)).toEqual([asked.id]);
    });
  });

  describe('break and block (RG-47, RG-48)', () => {
    /** Two connected divers, each with a contact linked to the other (one of them tombstoned). */
    async function linkedPair() {
      const [first, second] = [await fixtures.diver(), await fixtures.diver()];
      await fixtures.connection(first.id, second.id);
      const contacts = [
        await fixtures.buddy(first.id, { linkedDiverId: second.id }),
        await fixtures.buddy(second.id, { linkedDiverId: first.id }),
        await fixtures.buddy(second.id, { linkedDiverId: first.id, deletedAt: new Date() }),
      ];
      const before = await Promise.all(
        contacts.map((contact) => updatedAtOf(dataSource, 'buddies', contact.id)),
      );
      return { first, second, contacts, before };
    }

    async function expectUnlinked(contacts: readonly Buddy[], before: readonly string[]) {
      for (const [index, contact] of contacts.entries()) {
        expect(await dataSource.manager.findOneByOrFail(Buddy, { id: contact.id })).toMatchObject({
          linkedDiverId: null,
        });
        expect(await updatedAtOf(dataSource, 'buddies', contact.id)).not.toBe(before[index]);
      }
    }

    it('breaking unlinks the contacts on both sides, tombstones included, and deletes the connection', async () => {
      const { first, second, contacts, before } = await linkedPair();

      await connections.remove(second.id, first.id);

      expect(await connectionOf(first.id, second.id)).toBeNull();
      await expectUnlinked(contacts, before);
      await expect(connections.remove(second.id, first.id)).resolves.toBeUndefined();
    });

    it('refusing or cancelling a request deletes it', async () => {
      const [asker, asked] = [await fixtures.diver(), await fixtures.diver()];
      await fixtures.connection(asker.id, asked.id, 'pending');

      await connections.remove(asked.id, asker.id);

      expect(await connectionOf(asker.id, asked.id)).toBeNull();
    });

    it('blocking breaks the connection, unlinks both sides, and hides each diver from the other', async () => {
      const { first, second, contacts, before } = await linkedPair();
      await handles.update(first.id, { handle: 'first_one', discoverable: true });
      await handles.update(second.id, { handle: 'second_one', discoverable: true });

      await blocks.block(first.id, second.id);
      await blocks.block(first.id, second.id);

      expect(await connectionOf(first.id, second.id)).toBeNull();
      await expectUnlinked(contacts, before);
      await expect(connections.request(second.id, first.id)).rejects.toEqual(notFound);
      await expect(connections.request(first.id, second.id)).rejects.toEqual(notFound);
      await expect(connections.search(second.id, 'first_one')).resolves.toEqual({ results: [] });
      await expect(connections.search(first.id, 'second_one')).resolves.toEqual({ results: [] });
      await expect(connections.acceptInvite(second.id, await tokenOf(first.id))).rejects.toEqual(
        notFound,
      );
      await expect(blocks.list(first.id)).resolves.toMatchObject({
        blocked: [{ diver: { id: second.id } }],
      });
    });

    it('refuses blocking myself or an unknown diver with the same 404', async () => {
      const me = await fixtures.diver();

      await expect(blocks.block(me.id, me.id)).rejects.toEqual(notFound);
      await expect(blocks.block(me.id, '01900000-0000-7000-8000-0000000000aa')).rejects.toEqual(
        notFound,
      );
    });

    it('unblocking recreates nothing, and lets a new request through', async () => {
      const [me, other] = [await fixtures.diver(), await discoverable('other_one')];
      await fixtures.connection(me.id, other.id);
      await blocks.block(me.id, other.id);

      await blocks.unblock(me.id, other.id);

      expect(await connectionOf(me.id, other.id)).toBeNull();
      await expect(connections.request(me.id, other.id)).resolves.toMatchObject({ created: true });
    });
  });

  describe('contacts linked to a connection (RG-45)', () => {
    it('links a contact only with an accepted connection', async () => {
      const [me, friend, asked, stranger] = await fourDivers();
      await fixtures.connection(me.id, friend.id);
      await fixtures.connection(me.id, asked.id, 'pending');
      const contact = await fixtures.buddy(me.id);

      for (const id of [asked.id, stranger.id, me.id]) {
        await expect(connections.link(me.id, contact.id, id)).rejects.toThrow(
          InvalidReferenceError,
        );
      }
      await expect(connections.link(me.id, contact.id, friend.id)).resolves.toMatchObject({
        id: contact.id,
        linkedDiverId: friend.id,
      });
      await expect(connections.link(me.id, contact.id, null)).resolves.toMatchObject({
        linkedDiverId: null,
      });
    });

    it('refuses a second live contact linked to the same diver, and a contact not mine', async () => {
      const [me, friend, other] = [
        await fixtures.diver(),
        await fixtures.diver(),
        await fixtures.diver(),
      ];
      await fixtures.connection(me.id, friend.id);
      await fixtures.buddy(me.id, { linkedDiverId: friend.id });
      const second = await fixtures.buddy(me.id);
      const notMine = await fixtures.buddy(other.id);

      await expect(connections.link(me.id, second.id, friend.id)).rejects.toThrow(
        BuddyLinkConflictError,
      );
      await expect(connections.link(me.id, notMine.id, null)).rejects.toThrow(NotFoundException);
    });

    it('creates a contact linked to a connection (server UUIDv7), then answers the same one', async () => {
      const [me, friend, stranger] = [
        await fixtures.diver(),
        await fixtures.diver(),
        await fixtures.diver(),
      ];
      await fixtures.connection(friend.id, me.id);

      const created = await connections.createContact(me.id, friend.id, {
        firstName: ' Lucas ',
        lastName: 'Bernard',
      });
      const again = await connections.createContact(me.id, friend.id, {
        firstName: 'Other',
        lastName: 'Name',
      });

      expect(created).toEqual({
        created: true,
        contact: {
          id: expect.stringMatching(UUID_V7) as unknown,
          firstName: 'Lucas',
          lastName: 'Bernard',
          linkedDiverId: friend.id,
        },
      });
      expect(again).toEqual({ created: false, contact: created.contact });
      await expect(
        connections.createContact(me.id, stranger.id, { firstName: 'A', lastName: 'B' }),
      ).rejects.toEqual(notFound);
    });
  });

  describe('migration AddDiverConnections', () => {
    async function lastMigrationName(): Promise<string | undefined> {
      const [row] = await selectRows<{ name: string }>(
        dataSource,
        'SELECT name FROM migrations ORDER BY id DESC LIMIT 1',
      );
      return row?.name;
    }

    afterEach(async () => {
      await dataSource.runMigrations({ transaction: 'each' });
    });

    it('reverts, dropping the connections tables and the pseudo, then migrates again', async () => {
      const [first, second] = [await fixtures.diver(), await fixtures.diver()];
      await fixtures.connection(first.id, second.id);
      await handles.update(first.id, { handle: 'marine_r', discoverable: true });

      // The later migrations first (AddDiveShares), then AddDiverConnections.
      while ((await lastMigrationName()) !== 'AddDiverConnections1796161696931') {
        await dataSource.undoLastMigration({ transaction: 'all' });
      }
      await dataSource.undoLastMigration({ transaction: 'all' });

      const tables = await selectRows<{ name: string }>(
        dataSource,
        "SELECT table_name AS name FROM information_schema.tables WHERE table_name IN ('diver_invite_codes', 'diver_connections', 'diver_blocks')",
      );
      const columns = await selectRows<{ name: string }>(
        dataSource,
        "SELECT column_name AS name FROM information_schema.columns WHERE table_name = 'divers' AND column_name IN ('handle', 'discoverable')",
      );
      expect(tables).toEqual([]);
      expect(columns).toEqual([]);

      await dataSource.runMigrations({ transaction: 'each' });
      expect(await dataSource.manager.count(DiverConnection)).toBe(0);
    });
  });
});
