import { join } from 'node:path';
import type { DataSource } from 'typeorm';
import type * as CliRuntime from '../../src/cli/cli-runtime';
import { purgeCommand } from '../../src/cli/purge';
import { InactiveCertificationLevelError } from '../../src/common/errors/domain-errors';
import { AuthEvent } from '../../src/modules/auth/auth-event.entity';
import { Session } from '../../src/modules/auth/session.entity';
import { Buddy } from '../../src/modules/buddies/buddy.entity';
import { CertificationLevel } from '../../src/modules/certification-levels/certification-level.entity';
import { CertificationLevelsService } from '../../src/modules/certification-levels/certification-levels.service';
import { DiveSite } from '../../src/modules/dive-sites/dive-site.entity';
import { Diver } from '../../src/modules/divers/diver.entity';
import { DiversService } from '../../src/modules/divers/divers.service';
import { DiveBuddy } from '../../src/modules/dives/dive-buddy.entity';
import { DiveEvent } from '../../src/modules/dives/dive-event.entity';
import { DiveObservation } from '../../src/modules/dives/dive-observation.entity';
import { DiveParticipation } from '../../src/modules/dives/dive-participation.entity';
import { PurgeService } from '../../src/modules/dives/purge.service';
import { DiveSitesService } from '../../src/modules/dive-sites/dive-sites.service';
import { DivesService } from '../../src/modules/dives/dives.service';
import { Fixtures, SYNC_SETTINGS_90_DAYS } from './support/fixtures';
import { selectRows } from './support/sql';
import {
  createTestDataSource,
  resetDatabase,
  testDatabaseEnvironment,
} from './support/test-database';

describe('DiversService, CertificationLevelsService and PurgeService', () => {
  let dataSource: DataSource;
  let fixtures: Fixtures;
  let divers: DiversService;
  let purge: PurgeService;

  beforeAll(async () => {
    dataSource = await createTestDataSource().initialize();
    fixtures = new Fixtures(dataSource);
    divers = new DiversService(dataSource);
    purge = new PurgeService(dataSource, SYNC_SETTINGS_90_DAYS);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  describe('current level', () => {
    it('creates a diver with an active level, generating its id', async () => {
      const diver = await divers.create({
        firstName: 'Lou',
        lastName: 'Petit',
        certificationLevelId: await fixtures.levelId('N2'),
        avatarUrl: null,
      });
      expect(diver.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    });

    it('refuses a deactivated level as the current level', async () => {
      const retired = await fixtures.addLevel({ isActive: false });
      const diver = await fixtures.diver();

      await expect(divers.changeCertificationLevel(diver.id, retired.id)).rejects.toThrow(
        InactiveCertificationLevelError,
      );
      await expect(
        divers.create({
          firstName: 'Lou',
          lastName: 'Petit',
          certificationLevelId: retired.id,
          avatarUrl: null,
        }),
      ).rejects.toThrow(InactiveCertificationLevelError);
    });
  });

  it('lists the whole reference data', async () => {
    await fixtures.addLevel({ agency: 'CMAS', code: '1*', isActive: false });
    const levels = await new CertificationLevelsService(dataSource).findAllIn(dataSource.manager);
    expect(levels.map((level) => `${level.agency} ${level.code}`)).toEqual([
      'CMAS 1*',
      'FFESSM N1',
      'FFESSM N2',
      'FFESSM N3',
      'FFESSM N4',
    ]);
  });

  it('deleteAccount erases everything of the diver and unlinks the contacts of others', async () => {
    const leaving = await fixtures.diver();
    const other = await fixtures.diver();
    const buddy = await fixtures.buddy(leaving.id, {
      certificationLevelId: await fixtures.levelId('N3'),
    });
    const liveDive = await fixtures.dive(leaving.id, [buddy.id]);
    await fixtures.observation(liveDive.participation.id, 0, 'Murène');
    const deletedDive = await fixtures.dive(leaving.id, [buddy.id]);
    await dataSource.manager.update(
      DiveEvent,
      { id: deletedDive.event.id },
      { deletedAt: new Date() },
    );
    const othersContact = await fixtures.buddy(other.id, { linkedDiverId: leaving.id });
    const othersDive = await fixtures.dive(other.id);
    await fixtures.observation(othersDive.participation.id, 0, 'Corb');

    await divers.deleteAccount(leaving.id);

    const manager = dataSource.manager;
    expect(await manager.existsBy(Diver, { id: leaving.id })).toBe(false);
    expect(await manager.countBy(DiveSite, { ownerId: leaving.id })).toBe(0);
    expect(await manager.countBy(Buddy, { ownerId: leaving.id })).toBe(0);
    expect(await manager.countBy(DiveEvent, { creatorId: leaving.id })).toBe(0);
    expect(await manager.countBy(DiveParticipation, { diverId: leaving.id })).toBe(0);
    expect(await manager.countBy(DiveBuddy, { ownerId: leaving.id })).toBe(0);
    expect(
      await manager.countBy(DiveObservation, { participationId: liveDive.participation.id }),
    ).toBe(0);
    expect(
      await manager.countBy(DiveObservation, { participationId: othersDive.participation.id }),
    ).toBe(1);
    expect(await manager.findOneByOrFail(Buddy, { id: othersContact.id })).toMatchObject({
      linkedDiverId: null,
    });
    expect(await manager.existsBy(DiveParticipation, { id: othersDive.participation.id })).toBe(
      true,
    );
  });

  describe('purge', () => {
    it('cascade + trigger, case 2: purges old tombstones in order, dive teams and observations included', async () => {
      const diver = await fixtures.diver();
      const buddy = await fixtures.buddy(diver.id);
      const { site, event, participation } = await fixtures.dive(diver.id, [buddy.id]);
      await fixtures.observation(participation.id, 0, 'Murène');
      await fixtures.observation(participation.id, 1, 'Corb', 2);
      for (const [table, id] of [
        ['dive_participations', participation.id],
        ['dive_events', event.id],
        ['buddies', buddy.id],
        ['dive_sites', site.id],
      ] as const) {
        await fixtures.ageTombstone(table, id, 91);
      }

      const report = await purge.purge();

      expect(report).toEqual({
        participations: 1,
        events: 1,
        buddies: 1,
        sites: 1,
        sessions: 0,
        authEvents: 0,
      });
      expect(await dataSource.manager.count(DiveBuddy)).toBe(0);
      expect(await dataSource.manager.count(DiveObservation)).toBe(0);
      expect(await dataSource.manager.count(DiveSite)).toBe(0);
    });

    it('keeps an event with a remaining participation and a site with a remaining event', async () => {
      const diver = await fixtures.diver();
      const { site, event } = await fixtures.dive(diver.id);
      await fixtures.ageTombstone('dive_events', event.id, 91);
      await fixtures.ageTombstone('dive_sites', site.id, 91);

      const report = await purge.purge();

      expect(report).toEqual({
        participations: 0,
        events: 0,
        buddies: 0,
        sites: 0,
        sessions: 0,
        authEvents: 0,
      });
      expect(await dataSource.manager.existsBy(DiveEvent, { id: event.id })).toBe(true);
      expect(await dataSource.manager.existsBy(DiveSite, { id: site.id })).toBe(true);
    });

    it('keeps a site referenced by a tombstoned event that is not purgeable yet', async () => {
      const diver = await fixtures.diver();
      const { site, event, participation } = await fixtures.dive(diver.id);
      await fixtures.ageTombstone('dive_participations', participation.id, 91);
      await fixtures.ageTombstone('dive_events', event.id, 10);
      await fixtures.ageTombstone('dive_sites', site.id, 91);

      const report = await purge.purge();

      expect(report).toEqual({
        participations: 1,
        events: 0,
        buddies: 0,
        sites: 0,
        sessions: 0,
        authEvents: 0,
      });
      expect(await dataSource.manager.existsBy(DiveSite, { id: site.id })).toBe(true);
    });

    it('purges a merged site and its deleted target together (D-30)', async () => {
      const diver = await fixtures.diver();
      const target = await fixtures.site(diver.id, { deletedAt: new Date() });
      const source = await fixtures.site(diver.id, {
        deletedAt: new Date(),
        mergedIntoId: target.id,
      });
      await fixtures.ageTombstone('dive_sites', target.id, 91);
      await fixtures.ageTombstone('dive_sites', source.id, 91);

      const report = await purge.purge();

      expect(report.sites).toBe(2);
      expect(await dataSource.manager.count(DiveSite)).toBe(0);
    });

    it('keeps a target still pointed to by a merged site that is not purgeable yet', async () => {
      const diver = await fixtures.diver();
      const target = await fixtures.site(diver.id, { deletedAt: new Date() });
      const recent = await fixtures.site(diver.id, {
        deletedAt: new Date(),
        mergedIntoId: target.id,
      });
      const withEvent = await fixtures.site(diver.id, {
        deletedAt: new Date(),
        mergedIntoId: target.id,
      });
      // A tombstoned event still on a merged site (written before the merge reached it).
      await fixtures.event(diver.id, withEvent.id, { deletedAt: new Date() });
      await fixtures.ageTombstone('dive_sites', target.id, 91);
      await fixtures.ageTombstone('dive_sites', withEvent.id, 91);

      const report = await purge.purge();

      expect(report.sites).toBe(0);
      for (const site of [target, recent, withEvent]) {
        expect(await dataSource.manager.existsBy(DiveSite, { id: site.id })).toBe(true);
      }
    });

    it('purges a merged site whose live target stays', async () => {
      const diver = await fixtures.diver();
      const target = await fixtures.site(diver.id);
      const source = await fixtures.site(diver.id, {
        deletedAt: new Date(),
        mergedIntoId: target.id,
      });
      await fixtures.ageTombstone('dive_sites', source.id, 91);

      expect((await purge.purge()).sites).toBe(1);
      expect(await dataSource.manager.existsBy(DiveSite, { id: target.id })).toBe(true);
      expect(await dataSource.manager.existsBy(DiveSite, { id: source.id })).toBe(false);
    });

    it('purges the sessions past their absolute expiry or their idle window', async () => {
      const now = new Date('2026-11-24T10:00:00.000Z');
      const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
      const daysAgo = (days: number) => minutesAgo(days * 24 * 60);
      const account = await fixtures.account((await fixtures.diver()).id);
      const staff = await fixtures.account(null);
      const session = (values: Partial<Session>) =>
        fixtures.session(values.audience === 'admin' ? staff.id : account.id, {
          createdAt: daysAgo(40),
          ...values,
        });
      const absoluteExpired = await session({ expiresAt: now, lastSeenAt: minutesAgo(1) });
      const webIdle = await session({ expiresAt: daysAgo(-100), lastSeenAt: daysAgo(30) });
      const webLive = await session({ expiresAt: daysAgo(-100), lastSeenAt: daysAgo(29) });
      const adminIdle = await session({
        audience: 'admin',
        expiresAt: minutesAgo(-60),
        lastSeenAt: minutesAgo(30),
      });
      const adminLive = await session({
        audience: 'admin',
        expiresAt: minutesAgo(-60),
        lastSeenAt: minutesAgo(29),
      });
      // Mobile (D53): 90 days of inactivity, past the web window.
      const mobileIdle = await session({
        audience: 'mobile',
        createdAt: daysAgo(100),
        expiresAt: daysAgo(-80),
        lastSeenAt: daysAgo(90),
      });
      const mobileLive = await session({
        audience: 'mobile',
        createdAt: daysAgo(100),
        expiresAt: daysAgo(-80),
        lastSeenAt: daysAgo(89),
      });

      const report = await purge.purge(now);

      expect(report.sessions).toBe(4);
      const remaining = await dataSource.manager.find(Session);
      expect(remaining.map((row) => row.id).sort()).toEqual(
        [webLive.id, adminLive.id, mobileLive.id].sort(),
      );
      for (const gone of [absoluteExpired, webIdle, adminIdle, mobileIdle]) {
        expect(await dataSource.manager.existsBy(Session, { id: gone.id })).toBe(false);
      }
    });

    it('purges the auth events older than 180 days', async () => {
      const now = new Date('2026-11-24T10:00:00.000Z');
      const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
      const account = await fixtures.account((await fixtures.diver()).id);
      const old = await fixtures.authEvent(account.id, { occurredAt: daysAgo(181) });
      const anonymousOld = await fixtures.authEvent(null, {
        type: 'account_deleted',
        occurredAt: daysAgo(200),
      });
      const recent = await fixtures.authEvent(account.id, { occurredAt: daysAgo(179) });

      const report = await purge.purge(now);

      expect(report.authEvents).toBe(2);
      expect(await dataSource.manager.existsBy(AuthEvent, { id: old.id })).toBe(false);
      expect(await dataSource.manager.existsBy(AuthEvent, { id: anonymousOld.id })).toBe(false);
      expect(await dataSource.manager.existsBy(AuthEvent, { id: recent.id })).toBe(true);
    });

    it('keeps recent tombstones and never purges certification levels', async () => {
      const diver = await fixtures.diver();
      const retired = await fixtures.addLevel({ isActive: false });
      const site = await fixtures.site(diver.id);
      await fixtures.ageTombstone('dive_sites', site.id, 30);

      await purge.purge();

      expect(await dataSource.manager.existsBy(DiveSite, { id: site.id })).toBe(true);
      expect(await dataSource.manager.existsBy(CertificationLevel, { id: retired.id })).toBe(true);
      expect(await dataSource.manager.count(CertificationLevel)).toBe(5);
    });
  });

  describe('purge command (D55, plan mobile-foundations §7.2 scenario 10)', () => {
    it('purges the tombstones beyond the horizon, keeps the recent ones, prints the counters only', async () => {
      const diver = await fixtures.diver();
      const buddy = await fixtures.buddy(diver.id);
      const old = await fixtures.dive(diver.id, [buddy.id]);
      for (const [table, id] of [
        ['dive_participations', old.participation.id],
        ['dive_events', old.event.id],
        ['buddies', buddy.id],
        ['dive_sites', old.site.id],
      ] as const) {
        await fixtures.ageTombstone(table, id, 91);
      }
      const recent = await fixtures.dive(diver.id);
      for (const [table, id] of [
        ['dive_participations', recent.participation.id],
        ['dive_events', recent.event.id],
        ['dive_sites', recent.site.id],
      ] as const) {
        await fixtures.ageTombstone(table, id, 89);
      }

      const output = await purgeCommand(new PurgeService(dataSource, SYNC_SETTINGS_90_DAYS), []);

      expect(output).toBe(
        'Purged: participations=1, events=1, buddies=1, sites=1, sessions=0, authEvents=0',
      );
      // A full pull afterwards no longer serves the purged tombstones, still serves the recent ones.
      const manager = dataSource.manager;
      const sites = await new DiveSitesService(dataSource, SYNC_SETTINGS_90_DAYS).pullIn(
        manager,
        diver.id,
        null,
      );
      const dives = new DivesService(dataSource, SYNC_SETTINGS_90_DAYS);
      const events = await dives.pullEventsIn(manager, diver.id, null);
      const participations = await dives.pullParticipationsIn(manager, diver.id, null);
      expect(sites.items.map(({ value }) => value.id)).toEqual([recent.site.id]);
      expect(events.items.map(({ value }) => value.id)).toEqual([recent.event.id]);
      expect(participations.items.map(({ value }) => value.participation.id)).toEqual([
        recent.participation.id,
      ]);
    });

    describe('openCliDataSource (compiled, as the command runs it)', () => {
      /** The compiled runtime: its migrations glob reads `dist`, as in production. */
      async function compiledRuntime(): Promise<typeof CliRuntime> {
        // `pnpm test:db` builds first.
        const runtime: unknown = await import(
          join(__dirname, '..', '..', 'dist', 'cli', 'cli-runtime.js')
        );
        return runtime as typeof CliRuntime;
      }

      it('connects when every migration ran', async () => {
        const { openCliDataSource } = await compiledRuntime();

        const opened = await openCliDataSource(testDatabaseEnvironment());
        try {
          expect(opened.isInitialized).toBe(true);
          await expect(opened.showMigrations()).resolves.toBe(false);
        } finally {
          await opened.destroy();
        }
      });

      it('refuses while a migration is pending, with the static usage message', async () => {
        const { openCliDataSource } = await compiledRuntime();
        const [last] = await selectRows<{ id: number; timestamp: string; name: string }>(
          dataSource,
          'SELECT id, timestamp::text AS timestamp, name FROM migrations ORDER BY id DESC LIMIT 1',
        );
        if (last === undefined) {
          throw new Error('No migration ran');
        }
        // Forget the last migration for the time of the call, then restore its row as it was.
        await dataSource.query('DELETE FROM migrations WHERE id = $1', [last.id]);
        try {
          await expect(openCliDataSource(testDatabaseEnvironment())).rejects.toThrow(
            'Pending migrations: run `pnpm migration:run` first',
          );
        } finally {
          await dataSource.query(
            'INSERT INTO migrations (id, timestamp, name) VALUES ($1, $2::bigint, $3)',
            [last.id, last.timestamp, last.name],
          );
        }
      });
    });
  });
});
