import type { DataSource } from 'typeorm';
import {
  BuddyLinkConflictError,
  FullSyncRequiredError,
  IdentifierConflictError,
  InvalidReferenceError,
  SiteInUseError,
} from '../../src/common/errors/domain-errors';
import { asDiverId } from '../../src/common/auth/diver-id';
import type { SyncCursor } from '../../src/common/sync/sync.types';
import { Buddy } from '../../src/modules/buddies/buddy.entity';
import { BuddiesService } from '../../src/modules/buddies/buddies.service';
import { DiveSite } from '../../src/modules/dive-sites/dive-site.entity';
import { DiveSitesService } from '../../src/modules/dive-sites/dive-sites.service';
import { DiveBuddy } from '../../src/modules/dives/dive-buddy.entity';
import {
  buddyWrite,
  Fixtures,
  recentPull,
  shiftSyncInstant,
  siteWrite,
  SYNC_SETTINGS_90_DAYS,
} from './support/fixtures';
import { createTestDataSource, resetDatabase } from './support/test-database';

const DAY = 86_400_000;

describe('DiveSitesService and BuddiesService', () => {
  let dataSource: DataSource;
  let fixtures: Fixtures;
  let sites: DiveSitesService;
  let buddies: BuddiesService;

  beforeAll(async () => {
    dataSource = await createTestDataSource().initialize();
    fixtures = new Fixtures(dataSource);
    sites = new DiveSitesService(dataSource, SYNC_SETTINGS_90_DAYS);
    buddies = new BuddiesService(dataSource, SYNC_SETTINGS_90_DAYS);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  describe('idempotent upsert without takeover', () => {
    it('creates then updates a site (last write wins)', async () => {
      const diver = await fixtures.diver();
      const write = siteWrite();

      const created = await sites.upsert(diver.id, write, recentPull());
      const updated = await sites.upsert(
        diver.id,
        { ...write, name: 'Renamed', baseUpdatedAt: await fixtures.updatedAt(DiveSite, write.id) },
        recentPull(),
      );

      expect(created).toMatchObject({ status: 'applied', current: { ownerId: diver.id } });
      expect(updated).toMatchObject({
        status: 'applied',
        current: { name: 'Renamed', latitude: 43.2 },
      });
      expect(await dataSource.manager.countBy(DiveSite, { id: write.id })).toBe(1);
    });

    it("refuses to upsert another diver's site id", async () => {
      const alice = await fixtures.diver();
      const bob = await fixtures.diver();
      const bobSite = await fixtures.site(bob.id);

      await expect(
        sites.upsert(alice.id, siteWrite({ id: bobSite.id, name: 'Taken' }), recentPull()),
      ).rejects.toThrow(IdentifierConflictError);
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: bobSite.id })).toMatchObject({
        ownerId: bob.id,
        name: bobSite.name,
      });
    });

    it("refuses to upsert another diver's buddy id", async () => {
      const alice = await fixtures.diver();
      const bob = await fixtures.diver();
      const bobBuddy = await fixtures.buddy(bob.id);

      await expect(
        buddies.upsert(alice.id, buddyWrite({ id: bobBuddy.id }), recentPull()),
      ).rejects.toThrow(IdentifierConflictError);
    });
  });

  describe('deletion guard (D-12 a)', () => {
    it('rejects reviving a tombstone newer than baseUpdatedAt, accepts an up-to-date restore', async () => {
      const diver = await fixtures.diver();
      const write = siteWrite();
      await sites.upsert(diver.id, write, recentPull());
      const base = await fixtures.updatedAt(DiveSite, write.id);
      await sites.remove(asDiverId(diver.id), write.id);
      const tombstone = await dataSource.manager.findOneByOrFail(DiveSite, { id: write.id });

      const late = await sites.upsert(
        diver.id,
        { ...write, name: 'Late edit', baseUpdatedAt: base },
        recentPull(),
      );
      expect(late).toEqual({ status: 'rejected', current: tombstone });
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: write.id })).toEqual(
        tombstone,
      );

      const restore = await sites.upsert(
        diver.id,
        { ...write, baseUpdatedAt: await fixtures.updatedAt(DiveSite, write.id) },
        recentPull(),
      );
      expect(restore).toMatchObject({ status: 'applied', current: { deletedAt: null } });
    });

    it('applies the same guard to buddies', async () => {
      const diver = await fixtures.diver();
      const write = buddyWrite();
      await buddies.upsert(diver.id, write, recentPull());
      await buddies.remove(diver.id, write.id);

      await expect(buddies.upsert(diver.id, write, recentPull())).resolves.toMatchObject({
        status: 'rejected',
      });
    });

    it('compares at the microsecond: a base 1 µs before the tombstone is stale, its own is not (D-41)', async () => {
      const diver = await fixtures.diver();
      const write = siteWrite();
      await sites.upsert(diver.id, write, recentPull());
      await sites.remove(asDiverId(diver.id), write.id);
      const tombstonedAt = await fixtures.updatedAt(DiveSite, write.id);

      const late = await sites.upsert(
        diver.id,
        { ...write, baseUpdatedAt: shiftSyncInstant(tombstonedAt, -1n) },
        recentPull(),
      );
      expect(late.status).toBe('rejected');
      expect(await fixtures.updatedAt(DiveSite, write.id)).toBe(tombstonedAt);

      const upToDate = await sites.upsert(
        diver.id,
        { ...write, baseUpdatedAt: tombstonedAt },
        recentPull(),
      );
      expect(upToDate).toMatchObject({ status: 'applied', current: { deletedAt: null } });
    });
  });

  describe('server-side tombstones (D-42)', () => {
    /** What a client could claim besides its intent: never read (spread, out of the type). */
    const clientClaim = { deletedAt: new Date('2001-01-01T00:00:00.000Z') };

    /** `deleted_at` and `updated_at` of a row, the latter at the microsecond. */
    async function tombstoneOf(target: typeof DiveSite | typeof Buddy, id: string) {
      const row = await dataSource.manager.findOneByOrFail(target, { id });
      return { deletedAt: row.deletedAt, updatedAt: await fixtures.updatedAt(target, id) };
    }

    function expectServerInstant(deletedAt: Date | null, before: Date, after: Date): void {
      expect(deletedAt).toBeInstanceOf(Date);
      expect(deletedAt?.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(deletedAt?.getTime()).toBeLessThanOrEqual(after.getTime());
    }

    it("stamps a site deleted through upsert with the server's now, never the client's", async () => {
      const diver = await fixtures.diver();
      const write = siteWrite();
      await sites.upsert(diver.id, write, recentPull());

      const before = new Date();
      const deleted = await sites.upsert(
        diver.id,
        { ...write, deleted: true, ...clientClaim },
        recentPull(),
      );
      const after = new Date();

      expect(deleted.status).toBe('applied');
      expectServerInstant(deleted.current.deletedAt, before, after);
      // Created directly as a tombstone: the same.
      const absent = siteWrite({ deleted: true });
      const created = await sites.upsert(diver.id, { ...absent, ...clientClaim }, recentPull());
      expectServerInstant(created.current.deletedAt, before, new Date());
    });

    it("stamps a buddy deleted through upsert with the server's now, never the client's", async () => {
      const diver = await fixtures.diver();
      const write = buddyWrite();
      await buddies.upsert(diver.id, write, recentPull());

      const before = new Date();
      const deleted = await buddies.upsert(
        diver.id,
        { ...write, deleted: true, ...clientClaim },
        recentPull(),
      );

      expect(deleted.status).toBe('applied');
      expectServerInstant(deleted.current.deletedAt, before, new Date());
    });

    it('keeps the deleted_at of a tombstone sent again as deleted', async () => {
      const diver = await fixtures.diver();
      const site = siteWrite({ deleted: true });
      const buddy = buddyWrite({ deleted: true });
      await sites.upsert(diver.id, site, recentPull());
      await buddies.upsert(diver.id, buddy, recentPull());
      // Aged, so that a rewrite of `deleted_at` cannot hide in the same millisecond.
      await fixtures.ageTombstone('dive_sites', site.id, 1);
      await fixtures.ageTombstone('buddies', buddy.id, 1);
      const siteTombstone = await tombstoneOf(DiveSite, site.id);
      const buddyTombstone = await tombstoneOf(Buddy, buddy.id);

      await sites.upsert(
        diver.id,
        { ...site, baseUpdatedAt: siteTombstone.updatedAt, ...clientClaim },
        recentPull(),
      );
      await buddies.upsert(
        diver.id,
        { ...buddy, baseUpdatedAt: buddyTombstone.updatedAt, ...clientClaim },
        recentPull(),
      );

      // The instant of the deletion is kept exactly. `updated_at` is not: the upsert rewrites the
      // row and the `set_updated_at()` trigger moves it (unlike `DELETE /api/dives/:id`, which
      // writes nothing for a dive already deleted).
      expect((await tombstoneOf(DiveSite, site.id)).deletedAt).toEqual(siteTombstone.deletedAt);
      expect((await tombstoneOf(Buddy, buddy.id)).deletedAt).toEqual(buddyTombstone.deletedAt);
    });

    it('clears the tombstone on a live write', async () => {
      const diver = await fixtures.diver();
      const site = siteWrite({ deleted: true });
      const buddy = buddyWrite({ deleted: true });
      await sites.upsert(diver.id, site, recentPull());
      await buddies.upsert(diver.id, buddy, recentPull());

      const restoredSite = await sites.upsert(
        diver.id,
        { ...site, deleted: false, baseUpdatedAt: await fixtures.updatedAt(DiveSite, site.id) },
        recentPull(),
      );
      const restoredBuddy = await buddies.upsert(
        diver.id,
        { ...buddy, deleted: false, baseUpdatedAt: await fixtures.updatedAt(Buddy, buddy.id) },
        recentPull(),
      );

      expect(restoredSite).toMatchObject({ status: 'applied', current: { deletedAt: null } });
      expect(restoredBuddy).toMatchObject({ status: 'applied', current: { deletedAt: null } });
    });
  });

  it('requires a full sync when the last pull predates the purge horizon', async () => {
    const diver = await fixtures.diver();
    const tooOld = new Date(Date.now() - 91 * DAY);

    await expect(sites.upsert(diver.id, siteWrite(), tooOld)).rejects.toThrow(
      FullSyncRequiredError,
    );
    await expect(buddies.upsert(diver.id, buddyWrite(), tooOld)).rejects.toThrow(
      FullSyncRequiredError,
    );
    expect(await dataSource.manager.count(DiveSite)).toBe(0);
  });

  describe('site deletion', () => {
    it('refuses to delete a site used by a live dive event', async () => {
      const diver = await fixtures.diver();
      const { site } = await fixtures.dive(diver.id);

      await expect(sites.remove(asDiverId(diver.id), site.id)).rejects.toThrow(SiteInUseError);
      await expect(
        sites.upsert(
          diver.id,
          siteWrite({
            ...site,
            deleted: true,
            baseUpdatedAt: await fixtures.updatedAt(DiveSite, site.id),
          }),
          recentPull(),
        ),
      ).rejects.toThrow(SiteInUseError);
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: site.id })).toMatchObject({
        deletedAt: null,
      });
    });

    it('deletes a site whose events are all tombstoned', async () => {
      const diver = await fixtures.diver();
      const site = await fixtures.site(diver.id);
      await fixtures.event(diver.id, site.id, { deletedAt: new Date() });

      await sites.remove(asDiverId(diver.id), site.id);

      const stored = await dataSource.manager.findOneByOrFail(DiveSite, { id: site.id });
      expect(stored.deletedAt).toBeInstanceOf(Date);
    });
  });

  describe('buddy deletion', () => {
    it('tombstones the buddy and removes it from its dive teams', async () => {
      const diver = await fixtures.diver();
      const buddy = await fixtures.buddy(diver.id);
      const other = await fixtures.buddy(diver.id);
      const { participation } = await fixtures.dive(diver.id, [buddy.id, other.id]);

      await buddies.remove(diver.id, buddy.id);

      expect(
        (await dataSource.manager.findBy(DiveBuddy, { participationId: participation.id })).map(
          (line) => line.buddyId,
        ),
      ).toEqual([other.id]);
      expect(
        (await dataSource.manager.findOneByOrFail(Buddy, { id: buddy.id })).deletedAt,
      ).toBeInstanceOf(Date);
    });

    it('removes the dive team lines when the tombstone arrives through sync', async () => {
      const diver = await fixtures.diver();
      const buddy = await fixtures.buddy(diver.id);
      await fixtures.dive(diver.id, [buddy.id]);

      await buddies.upsert(
        diver.id,
        buddyWrite({
          ...buddy,
          baseUpdatedAt: await fixtures.updatedAt(Buddy, buddy.id),
          deleted: true,
        }),
        recentPull(),
      );

      expect(await dataSource.manager.countBy(DiveBuddy, { buddyId: buddy.id })).toBe(0);
    });
  });

  describe('buddy link (RG-45: written by the server only)', () => {
    it('creates a contact without a link', async () => {
      const diver = await fixtures.diver();

      const { current } = await buddies.upsert(diver.id, buddyWrite(), recentPull());

      expect(current.linkedDiverId).toBeNull();
    });

    it('keeps the server link of an existing contact', async () => {
      const owner = await fixtures.diver();
      const linked = await fixtures.diver();
      const contact = await fixtures.buddy(owner.id, { linkedDiverId: linked.id });

      const { current } = await buddies.upsert(
        owner.id,
        buddyWrite({
          id: contact.id,
          lastName: 'Renamed',
          baseUpdatedAt: await fixtures.updatedAt(Buddy, contact.id),
        }),
        recentPull(),
      );

      expect(current).toMatchObject({ lastName: 'Renamed', linkedDiverId: linked.id });
    });

    it('refuses restoring a contact whose account is linked to another live contact', async () => {
      const owner = await fixtures.diver();
      const linked = await fixtures.diver();
      const removed = await fixtures.buddy(owner.id, {
        linkedDiverId: linked.id,
        deletedAt: new Date(),
      });
      await fixtures.buddy(owner.id, { linkedDiverId: linked.id });

      await expect(
        buddies.upsert(
          owner.id,
          buddyWrite({
            id: removed.id,
            baseUpdatedAt: await fixtures.updatedAt(Buddy, removed.id),
            deleted: false,
          }),
          recentPull(),
        ),
      ).rejects.toThrow(BuddyLinkConflictError);
    });
  });

  describe('detail fields (D-20, D-21)', () => {
    it('writes a site area, and a null erases it', async () => {
      const diver = await fixtures.diver();
      const write = siteWrite({ area: 'Méditerranée' });

      const created = await sites.upsert(diver.id, write, recentPull());
      const erased = await sites.upsert(
        diver.id,
        { ...write, area: null, baseUpdatedAt: await fixtures.updatedAt(DiveSite, write.id) },
        recentPull(),
      );

      expect(created.current.area).toBe('Méditerranée');
      expect(erased.current.area).toBeNull();
      expect(
        (await sites.pullIn(dataSource.manager, diver.id, null)).items[0]?.value.area,
      ).toBeNull();
    });

    it('writes and pulls the level of a buddy, a deactivated one included', async () => {
      const diver = await fixtures.diver();
      const retired = await fixtures.addLevel({ isActive: false });
      const n3 = await fixtures.levelId('N3');
      const write = buddyWrite({ certificationLevelId: n3 });

      const created = await buddies.upsert(diver.id, write, recentPull());
      const changed = await buddies.upsert(
        diver.id,
        { ...write, certificationLevelId: retired.id },
        recentPull(),
      );

      expect(created.current.certificationLevelId).toBe(n3);
      expect(changed.current.certificationLevelId).toBe(retired.id);
      expect(
        (await buddies.pullIn(dataSource.manager, diver.id, null)).items[0]?.value
          .certificationLevelId,
      ).toBe(retired.id);
    });

    it('refuses an unknown buddy level, without writing', async () => {
      const diver = await fixtures.diver();
      const write = buddyWrite({ certificationLevelId: '01900000-0000-7000-8000-0000000000ff' });

      await expect(buddies.upsert(diver.id, write, recentPull())).rejects.toThrow(
        InvalidReferenceError,
      );
      expect(await dataSource.manager.existsBy(Buddy, { id: write.id })).toBe(false);
    });
  });

  it('pulls by (updated_at, id) cursor, tombstones included, owner only', async () => {
    const diver = await fixtures.diver();
    const other = await fixtures.diver();
    await fixtures.site(other.id);
    const ids: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      ids.push((await sites.upsert(diver.id, siteWrite(), recentPull())).current.id);
    }
    await sites.remove(asDiverId(diver.id), ids[1] ?? '');

    const seen: string[] = [];
    let cursor: SyncCursor | null = null;
    let pages = 0;
    do {
      const page = await sites.pullIn(dataSource.manager, diver.id, cursor, 2);
      seen.push(...page.items.map(({ value }) => value.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null && pages < 10);

    expect(seen).toHaveLength(5);
    expect(new Set(seen)).toEqual(new Set(ids));
    // The tombstoned site was updated last: it comes last.
    expect(seen.at(-1)).toBe(ids[1]);
  });
});
