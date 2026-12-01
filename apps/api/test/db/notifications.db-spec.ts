import type { DataSource } from 'typeorm';
import { DiveShare } from '../../src/modules/dive-shares/dive-share.entity';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { Fixtures } from './support/fixtures';
import { createTestDataSource, resetDatabase } from './support/test-database';

// The bell's single counter (D81, docs/plans/buddy-connections.md lot 2 bis), on the `_test`
// database. Raw rows: the setup, not the rules that write them.

describe('notifications count (db)', () => {
  let dataSource: DataSource;
  let fixtures: Fixtures;
  let notifications: NotificationsService;

  beforeAll(async () => {
    dataSource = await createTestDataSource().initialize();
    fixtures = new Fixtures(dataSource);
    notifications = new NotificationsService(dataSource);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  /** A dive event of `senderId` proposed to `recipientId` with `status`. */
  async function proposal(
    senderId: string,
    recipientId: string,
    status: DiveShare['status'] = 'pending',
    eventDeletedAt: Date | null = null,
  ): Promise<void> {
    const site = await fixtures.site(senderId);
    const event = await fixtures.event(senderId, site.id, { deletedAt: eventDeletedAt });
    await dataSource.manager.insert(DiveShare, {
      sourceEventId: event.id,
      recipientId,
      status,
      respondedAt: status === 'pending' ? null : new Date(),
    });
  }

  it('counts nothing for a new diver', async () => {
    const diver = await fixtures.diver();

    await expect(notifications.count(diver.id)).resolves.toEqual({
      proposals: 0,
      connectionRequests: 0,
    });
  });

  it('counts the pending proposals whose source is alive, never a declined, accepted or tombstoned one', async () => {
    const me = await fixtures.diver();
    const sender = await fixtures.diver();
    const other = await fixtures.diver();
    await proposal(sender.id, me.id);
    await proposal(sender.id, me.id);
    await proposal(sender.id, me.id, 'declined');
    await proposal(sender.id, me.id, 'accepted');
    await proposal(sender.id, me.id, 'pending', new Date());
    await proposal(sender.id, other.id);

    await expect(notifications.count(me.id)).resolves.toEqual({
      proposals: 2,
      connectionRequests: 0,
    });
    await expect(notifications.count(other.id)).resolves.toEqual({
      proposals: 1,
      connectionRequests: 0,
    });
  });

  it('counts the pending requests received, on either side of the ordered pair, never a sent or accepted one', async () => {
    // Sorted ids: `me` is `diver_b_id` of the first pair and `diver_a_id` of the second
    // (`diver_a_id < diver_b_id`), so both branches of the lookup run on every run.
    const trio = [await fixtures.diver(), await fixtures.diver(), await fixtures.diver()];
    const [lower, me, higher] = trio.sort((left, right) => left.id.localeCompare(right.id));
    if (lower === undefined || me === undefined || higher === undefined) {
      throw new Error('Expected three divers');
    }
    const asked = await fixtures.diver();
    const friend = await fixtures.diver();
    await fixtures.connection(lower.id, me.id, 'pending');
    await fixtures.connection(higher.id, me.id, 'pending');
    await fixtures.connection(me.id, asked.id, 'pending');
    await fixtures.connection(friend.id, me.id, 'accepted');

    await expect(notifications.count(me.id)).resolves.toEqual({
      proposals: 0,
      connectionRequests: 2,
    });
    await expect(notifications.count(asked.id)).resolves.toEqual({
      proposals: 0,
      connectionRequests: 1,
    });
  });

  it('never counts a request from a diver I blocked, nor from one who blocked me', async () => {
    const me = await fixtures.diver();
    const blockedByMe = await fixtures.diver();
    const blockingMe = await fixtures.diver();
    const asker = await fixtures.diver();
    await fixtures.connection(blockedByMe.id, me.id, 'pending');
    await fixtures.connection(blockingMe.id, me.id, 'pending');
    await fixtures.connection(asker.id, me.id, 'pending');
    await fixtures.block(me.id, blockedByMe.id);
    await fixtures.block(blockingMe.id, me.id);

    await expect(notifications.count(me.id)).resolves.toEqual({
      proposals: 0,
      connectionRequests: 1,
    });
  });

  it('counts both at once', async () => {
    const me = await fixtures.diver();
    const sender = await fixtures.diver();
    await proposal(sender.id, me.id);
    await fixtures.connection(sender.id, me.id, 'pending');

    await expect(notifications.count(me.id)).resolves.toEqual({
      proposals: 1,
      connectionRequests: 1,
    });
  });
});
