import type { DataSource } from 'typeorm';
import { BuddiesService } from '../../src/modules/buddies/buddies.service';
import { Fixtures, SYNC_SETTINGS_90_DAYS } from './support/fixtures';
import { createTestDataSource, resetDatabase } from './support/test-database';

// `GET /api/buddies` (D83) on the `_test` database: the live contacts of a diver with the number of
// live dives shared with each. Raw rows: the setup, not the rules that write them.

describe('buddies list (db)', () => {
  let dataSource: DataSource;
  let fixtures: Fixtures;
  let buddies: BuddiesService;

  beforeAll(async () => {
    dataSource = await createTestDataSource().initialize();
    fixtures = new Fixtures(dataSource);
    buddies = new BuddiesService(dataSource, SYNC_SETTINGS_90_DAYS);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  it('lists nothing for a new diver', async () => {
    const diver = await fixtures.diver();

    await expect(buddies.list(diver.id)).resolves.toEqual({ buddies: [] });
  });

  it('lists the live contacts of the diver only, with their link', async () => {
    const me = await fixtures.diver();
    const other = await fixtures.diver();
    const friend = await fixtures.diver();
    await fixtures.connection(me.id, friend.id);
    const linked = await fixtures.buddy(me.id, {
      firstName: 'Lucas',
      lastName: 'Bernard',
      linkedDiverId: friend.id,
    });
    const unlinked = await fixtures.buddy(me.id, { firstName: 'Sam', lastName: 'Durand' });
    await fixtures.buddy(me.id, { lastName: 'Tombstoned', deletedAt: new Date() });
    await fixtures.buddy(other.id, { lastName: 'Foreign' });

    await expect(buddies.list(me.id)).resolves.toEqual({
      buddies: [
        {
          id: linked.id,
          firstName: 'Lucas',
          lastName: 'Bernard',
          linkedDiverId: friend.id,
          diveCount: 0,
        },
        {
          id: unlinked.id,
          firstName: 'Sam',
          lastName: 'Durand',
          linkedDiverId: null,
          diveCount: 0,
        },
      ],
    });
  });

  it('counts the live dives of the diver only, never a tombstoned participation or event', async () => {
    const me = await fixtures.diver();
    const other = await fixtures.diver();
    const buddy = await fixtures.buddy(me.id);
    await fixtures.dive(me.id, [buddy.id]);
    await fixtures.dive(me.id, [buddy.id]);
    await fixtures.dive(me.id);
    // A tombstoned participation on a live event.
    const site = await fixtures.site(me.id);
    const event = await fixtures.event(me.id, site.id);
    const deleted = await fixtures.participation(event.id, me.id, { deletedAt: new Date() });
    await fixtures.diveBuddy(me.id, deleted.id, buddy.id);
    // A live participation on a tombstoned event.
    const deletedEvent = await fixtures.event(me.id, site.id, { deletedAt: new Date() });
    const orphan = await fixtures.participation(deletedEvent.id, me.id);
    await fixtures.diveBuddy(me.id, orphan.id, buddy.id);
    // Another diver on my event, with a team of their own.
    const otherBuddy = await fixtures.buddy(other.id);
    const theirs = await fixtures.participation(event.id, other.id);
    await fixtures.diveBuddy(other.id, theirs.id, otherBuddy.id);
    await fixtures.dive(other.id, [otherBuddy.id]);

    const mine = await buddies.list(me.id);
    const their = await buddies.list(other.id);

    expect(mine.buddies.map(({ id, diveCount }) => ({ id, diveCount }))).toEqual([
      { id: buddy.id, diveCount: 2 },
    ]);
    expect(their.buddies.map(({ id, diveCount }) => ({ id, diveCount }))).toEqual([
      { id: otherBuddy.id, diveCount: 2 },
    ]);
  });

  it('orders by shared dives, then last name and first name whatever the case and accents, then id', async () => {
    const me = await fixtures.diver();
    const often = await fixtures.buddy(me.id, { firstName: 'Zoé', lastName: 'Zola' });
    const once = await fixtures.buddy(me.id, { firstName: 'Yann', lastName: 'Yvon' });
    const zola = await fixtures.buddy(me.id, { firstName: 'Anna', lastName: 'Zola' });
    const elan = await fixtures.buddy(me.id, { firstName: 'Inès', lastName: 'élan' });
    const hugo = await fixtures.buddy(me.id, { firstName: 'Hugo', lastName: 'Durand' });
    const eve = await fixtures.buddy(me.id, { firstName: 'Ève', lastName: 'Durand' });
    const twinA = await fixtures.buddy(me.id, {
      id: '01900000-0000-7000-8000-00000000000a',
      firstName: 'Paul',
      lastName: 'Morvan',
    });
    const twinB = await fixtures.buddy(me.id, {
      id: '01900000-0000-7000-8000-00000000000b',
      firstName: 'Paul',
      lastName: 'Morvan',
    });
    await fixtures.dive(me.id, [often.id, once.id]);
    await fixtures.dive(me.id, [often.id]);

    const { buddies: list } = await buddies.list(me.id);

    expect(list.map((buddy) => buddy.id)).toEqual([
      often.id,
      once.id,
      eve.id,
      hugo.id,
      elan.id,
      twinA.id,
      twinB.id,
      zola.id,
    ]);
  });
});
