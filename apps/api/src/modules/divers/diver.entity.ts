import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
  type Relation,
} from 'typeorm';
import { TimestampedEntity } from '../../common/database/timestamped.entity';
import { CertificationLevel } from '../certification-levels/certification-level.entity';

/**
 * Owner of the dive log (D28, D36). The minimal sign-up creates a diver without last name nor level
 * (incomplete profile); `/welcome` sets the level before any access to the log (D38). Readers that
 * need the level go through `CompleteDiver`.
 */
@Entity({ name: 'divers' })
@Check('ck_divers__first_name', 'char_length(btrim(first_name)) BETWEEN 1 AND 100')
@Check(
  'ck_divers__last_name',
  'last_name IS NULL OR char_length(btrim(last_name)) BETWEEN 1 AND 100',
)
@Check('ck_divers__avatar_url', 'avatar_url IS NULL OR char_length(avatar_url) <= 2048')
// Pseudo (D-48, RG-49): normalised by the service (`btrim` + `lower`); the pattern only admits a
// normalised value. No `citext`, like `accounts.email`. The unique index serves the exact search.
@Check('ck_divers__handle', "handle IS NULL OR handle ~ '^[a-z0-9_]{3,30}$'")
@Check('ck_divers__discoverable_needs_handle', 'NOT discoverable OR handle IS NOT NULL')
@Unique('uq_divers__handle', ['handle'])
export class Diver extends TimestampedEntity {
  @PrimaryColumn('uuid', {
    name: 'id',
    default: () => 'uuidv7()',
    primaryKeyConstraintName: 'pk_divers',
  })
  id: string;

  @Column({ type: 'text', name: 'first_name' })
  firstName: string;

  /** Optional (D36). */
  @Column({ type: 'text', name: 'last_name', nullable: true })
  lastName: string | null;

  /**
   * Current level; it determines the agency. Must be active when chosen (service rule). `NULL`
   * until onboarding (D36).
   */
  @Column({ type: 'uuid', name: 'certification_level_id', nullable: true })
  certificationLevelId: string | null;

  // Deliberately not indexed: levels are never deleted.
  @ManyToOne(() => CertificationLevel, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({
    name: 'certification_level_id',
    foreignKeyConstraintName: 'fk_divers__certification_level_id',
  })
  certificationLevel?: Relation<CertificationLevel> | null;

  @Column({ type: 'text', name: 'avatar_url', nullable: true })
  avatarUrl: string | null;

  /** Pseudo, unique, optional (D-48). Found by the exact search only when `discoverable`. */
  @Column({ type: 'text', name: 'handle', nullable: true })
  handle: string | null;

  /** Opt-in to the search by pseudo, off by default (D-48); requires a pseudo. */
  @Column({ type: 'boolean', name: 'discoverable', default: false })
  discoverable: boolean;
}
