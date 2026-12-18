import { randomBytes, randomUUID } from 'node:crypto';
import type { DataSource, EntityTarget, ObjectLiteral } from 'typeorm';
import { asDiverId, type DiverId } from '../../../src/common/auth/diver-id';
import { readUpdatedAtIn } from '../../../src/common/database/sync-instant-sql';
import {
  syncInstantMicros,
  toSyncInstant,
  type SyncInstant,
} from '../../../src/common/sync/sync-instant';
import type { SyncSettings } from '../../../src/common/sync/sync-settings';
import { Account } from '../../../src/modules/accounts/account.entity';
import { AuthEvent } from '../../../src/modules/auth/auth-event.entity';
import { Session } from '../../../src/modules/auth/session.entity';
import { Buddy } from '../../../src/modules/buddies/buddy.entity';
import type { BuddyWrite } from '../../../src/modules/buddies/buddies.service';
import { CertificationLevel } from '../../../src/modules/certification-levels/certification-level.entity';
import { DiverBlock } from '../../../src/modules/connections/diver-block.entity';
import { DiverConnection } from '../../../src/modules/connections/diver-connection.entity';
import { orderedPair } from '../../../src/modules/connections/ordered-pair';
import { Consent } from '../../../src/modules/consents/consent.entity';
import { DiveSite } from '../../../src/modules/dive-sites/dive-site.entity';
import type { DiveSiteWrite } from '../../../src/modules/dive-sites/dive-sites.service';
import {
  assertCompleteDiver,
  type CompleteDiver,
} from '../../../src/modules/divers/complete-diver';
import { Diver } from '../../../src/modules/divers/diver.entity';
import { DiveBuddy } from '../../../src/modules/dives/dive-buddy.entity';
import { DiveEvent } from '../../../src/modules/dives/dive-event.entity';
import { DiveObservation } from '../../../src/modules/dives/dive-observation.entity';
import { DiveParticipation } from '../../../src/modules/dives/dive-participation.entity';
import {
  NO_EVENT_CONDITIONS,
  NO_PARTICIPATION_DETAIL,
  type DiveWrite,
} from '../../../src/modules/dives/dive.types';

/** Shape of an Argon2id PHC string; not a real hash (the schema only checks the prefix). */
export const FAKE_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNo';

export const SYNC_SETTINGS_90_DAYS: SyncSettings = { purgeHorizonDays: 90 };

/** A last pull that is always within the purge horizon. */
export const recentPull = (): Date => new Date();

/**
 * `date` as a `SyncInstant`, its microseconds at zero: for a base that only has to be well before or
 * after a row. A base meant to be a row's own `updated_at` is read by `Fixtures.updatedAt`.
 */
export function syncInstantAt(date: Date): SyncInstant {
  return toSyncInstant(date.toISOString().replace(/Z$/, '000Z'));
}

/** `instant` moved by `micros` microseconds (after the epoch only): a base just before a row's own. */
export function shiftSyncInstant(instant: SyncInstant, micros: bigint): SyncInstant {
  const shifted = syncInstantMicros(instant) + micros;
  const milliseconds = new Date(Number(shifted / 1_000n)).toISOString();
  const microsecondDigits = (shifted % 1_000n).toString().padStart(3, '0');
  return toSyncInstant(milliseconds.replace(/Z$/, `${microsecondDigits}Z`));
}

/** A diver of the fixtures: its id is branded, as the services take it from the session. */
export type FixtureDiver = CompleteDiver & { id: DiverId };

/** Rows inserted directly (bypassing the services) to test the schema itself. */
export class Fixtures {
  constructor(private readonly dataSource: DataSource) {}

  private get manager() {
    return this.dataSource.manager;
  }

  /** The row's `updated_at` at the microsecond, as the pull serves it: the base of a next write. */
  updatedAt(target: EntityTarget<ObjectLiteral>, id: string): Promise<SyncInstant> {
    return readUpdatedAtIn(this.manager, target, id);
  }

  async levelId(code = 'N1', agency = 'FFESSM'): Promise<string> {
    return (await this.manager.findOneByOrFail(CertificationLevel, { agency, code })).id;
  }

  async addLevel(values: Partial<CertificationLevel> = {}): Promise<CertificationLevel> {
    const id = randomUUID();
    await this.manager.insert(CertificationLevel, {
      id,
      agency: 'CMAS',
      code: `L${id.slice(0, 8)}`,
      label: 'Test level',
      rank: 50,
      ...values,
    });
    return this.manager.findOneByOrFail(CertificationLevel, { id });
  }

  /** A diver past onboarding (D36): with a level. */
  async diver(values: Partial<CompleteDiver> = {}): Promise<FixtureDiver> {
    const id = randomUUID();
    await this.manager.insert(Diver, {
      id,
      firstName: 'Alex',
      lastName: 'Martin',
      certificationLevelId: values.certificationLevelId ?? (await this.levelId()),
      avatarUrl: null,
      ...values,
    });
    const diver = await this.manager.findOneByOrFail(Diver, { id });
    assertCompleteDiver(diver);
    return Object.assign(diver, { id: asDiverId(diver.id) });
  }

  /** A diver right after the minimal sign-up (D36): no last name, no level. */
  async incompleteDiver(): Promise<Diver> {
    const id = randomUUID();
    await this.manager.insert(Diver, {
      id,
      firstName: 'Alex',
      lastName: null,
      certificationLevelId: null,
      avatarUrl: null,
    });
    return this.manager.findOneByOrFail(Diver, { id });
  }

  async site(ownerId: string, values: Partial<DiveSite> = {}): Promise<DiveSite> {
    const id = values.id ?? randomUUID();
    await this.manager.insert(DiveSite, {
      ownerId,
      name: 'La Vesse',
      region: 'Côte Bleue',
      latitude: 43.33,
      longitude: 5.25,
      createdVia: 'full',
      ...values,
      id,
    });
    return this.manager.findOneByOrFail(DiveSite, { id });
  }

  async buddy(ownerId: string, values: Partial<Buddy> = {}): Promise<Buddy> {
    const id = values.id ?? randomUUID();
    await this.manager.insert(Buddy, {
      ownerId,
      firstName: 'Sam',
      lastName: 'Durand',
      linkedDiverId: null,
      ...values,
      id,
    });
    return this.manager.findOneByOrFail(Buddy, { id });
  }

  async event(
    creatorId: string,
    siteId: string,
    values: Partial<DiveEvent> = {},
  ): Promise<DiveEvent> {
    const id = values.id ?? randomUUID();
    await this.manager.insert(DiveEvent, {
      creatorId,
      siteId,
      startedAt: new Date('2026-07-14T08:00:00.000Z'),
      utcOffsetMinutes: 120,
      ...values,
      id,
    });
    return this.manager.findOneByOrFail(DiveEvent, { id });
  }

  async participation(
    diveEventId: string,
    diverId: string,
    values: Partial<DiveParticipation> = {},
  ): Promise<DiveParticipation> {
    const id = values.id ?? randomUUID();
    await this.manager.insert(DiveParticipation, {
      diveEventId,
      diverId,
      certificationLevelId: values.certificationLevelId ?? (await this.levelId()),
      maxDepthM: 20,
      durationMin: 45,
      waterTemperatureC: 18.5,
      visibilityM: 15,
      gasMix: 'AIR',
      hasDecompression: false,
      stopsOk: true,
      notes: null,
      ...values,
      id,
    });
    return this.manager.findOneByOrFail(DiveParticipation, { id });
  }

  async diveBuddy(ownerId: string, participationId: string, buddyId: string): Promise<void> {
    await this.manager.insert(DiveBuddy, { ownerId, participationId, buddyId });
  }

  async observation(
    participationId: string,
    position: number,
    label: string,
    count: number | null = null,
  ): Promise<void> {
    await this.manager.insert(DiveObservation, { participationId, position, label, count });
  }

  /** Site + event + participation (+ dive team) of one diver, as the MVP writes them. */
  async dive(diverId: string, buddyIds: readonly string[] = []) {
    const site = await this.site(diverId);
    const event = await this.event(diverId, site.id);
    const participation = await this.participation(event.id, diverId);
    for (const buddyId of buddyIds) {
      await this.diveBuddy(diverId, participation.id, buddyId);
    }
    return { site, event, participation };
  }

  /** A diver account (`role = 'diver'`) when `diverId` is given, else a staff account. */
  async account(diverId: string | null, values: Partial<Account> = {}): Promise<Account> {
    const id = values.id ?? randomUUID();
    await this.manager.insert(Account, {
      diverId,
      email: `${id}@example.test`,
      passwordHash: FAKE_PASSWORD_HASH,
      role: diverId === null ? 'support' : 'diver',
      ...values,
      id,
    });
    return this.manager.findOneByOrFail(Account, { id });
  }

  async session(accountId: string, values: Partial<Session> = {}): Promise<Session> {
    const id = values.id ?? randomUUID();
    await this.manager.insert(Session, {
      accountId,
      tokenHash: randomBytes(32),
      audience: 'web',
      expiresAt: new Date(Date.now() + 86_400_000),
      ...values,
      id,
    });
    return this.manager.findOneByOrFail(Session, { id });
  }

  async consent(diverId: string, values: Partial<Consent> = {}): Promise<Consent> {
    const id = values.id ?? randomUUID();
    await this.manager.insert(Consent, {
      diverId,
      purpose: 'health_data_processing',
      policyVersion: '2026-11',
      ...values,
      id,
    });
    return this.manager.findOneByOrFail(Consent, { id });
  }

  async authEvent(accountId: string | null, values: Partial<AuthEvent> = {}): Promise<AuthEvent> {
    const id = values.id ?? randomUUID();
    await this.manager.insert(AuthEvent, { accountId, type: 'login_succeeded', ...values, id });
    return this.manager.findOneByOrFail(AuthEvent, { id });
  }

  /** Moves a tombstone back in time, beyond the purge horizon. */
  /** A connection between two divers, accepted unless `status` says otherwise; `first` asked. */
  async connection(
    first: string,
    second: string,
    status: DiverConnection['status'] = 'accepted',
  ): Promise<DiverConnection> {
    const pair = orderedPair(first, second);
    await this.manager.insert(DiverConnection, {
      ...pair,
      status,
      requestedById: first,
      acceptedAt: status === 'accepted' ? new Date() : null,
    });
    return this.manager.findOneByOrFail(DiverConnection, pair);
  }

  async block(blockerId: string, blockedId: string): Promise<void> {
    await this.manager.insert(DiverBlock, { blockerId, blockedId });
  }

  async ageTombstone(table: string, id: string, days: number): Promise<void> {
    await this.dataSource.query(
      `UPDATE "${table}" SET deleted_at = now() - make_interval(days => $2) WHERE id = $1`,
      [id, days],
    );
  }
}

export function siteWrite(values: Partial<DiveSiteWrite> = {}): DiveSiteWrite {
  return {
    id: randomUUID(),
    name: 'Les Impériaux',
    locality: null,
    region: 'Marseille',
    area: null,
    latitude: 43.2,
    longitude: 5.33,
    type: null,
    depthMinM: null,
    depthMaxM: null,
    accessNotes: null,
    createdVia: 'full',
    baseUpdatedAt: null,
    deleted: false,
    ...values,
  };
}

export function buddyWrite(values: Partial<BuddyWrite> = {}): BuddyWrite {
  return {
    id: randomUUID(),
    firstName: 'Camille',
    lastName: 'Bernard',
    certificationLevelId: null,
    baseUpdatedAt: null,
    deleted: false,
    ...values,
  };
}

export function diveWrite(
  siteId: string,
  values: {
    event?: Partial<DiveWrite['event']>;
    participation?: Partial<DiveWrite['participation']>;
    buddyIds?: readonly string[];
    observations?: DiveWrite['observations'];
  } = {},
): DiveWrite {
  return {
    event: {
      id: randomUUID(),
      siteId,
      startedAt: new Date('2026-08-01T07:30:00.000Z'),
      utcOffsetMinutes: 120,
      ...NO_EVENT_CONDITIONS,
      baseUpdatedAt: null,
      deleted: false,
      ...values.event,
    },
    participation: {
      id: randomUUID(),
      maxDepthM: 32.5,
      durationMin: 52,
      waterTemperatureC: 19,
      visibilityM: 20,
      gasMix: 'NITROX32',
      hasDecompression: false,
      stopsOk: true,
      notes: null,
      ...NO_PARTICIPATION_DETAIL,
      baseUpdatedAt: null,
      deleted: false,
      ...values.participation,
    },
    buddyIds: values.buddyIds ?? [],
    observations: values.observations ?? [],
  };
}
