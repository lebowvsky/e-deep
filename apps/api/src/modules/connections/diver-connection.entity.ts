import type { ConnectionStatus } from '@e-deep/shared';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { Diver } from '../divers/diver.entity';

/**
 * Connection between two accounts (D-47, RG-44): symmetric, one row per pair, stored ordered
 * (`diver_a_id < diver_b_id`, `orderedPair`) so that the primary key is the pair. `pending`, then
 * `accepted`; refusing, cancelling or breaking it deletes the row. Not synchronised: no
 * `updated_at`, no tombstone. Grants no access to the dives (RG-10).
 */
@Entity({ name: 'diver_connections' })
// The primary key covers `diver_a_id`.
@Index('idx_diver_connections__diver_b_id', ['diverBId'])
@Check('ck_diver_connections__ordered', 'diver_a_id < diver_b_id')
@Check('ck_diver_connections__status', "status IN ('pending', 'accepted')")
@Check('ck_diver_connections__requested_by', 'requested_by_id IN (diver_a_id, diver_b_id)')
@Check('ck_diver_connections__accepted_at', "(status = 'accepted') = (accepted_at IS NOT NULL)")
export class DiverConnection {
  @PrimaryColumn('uuid', { name: 'diver_a_id', primaryKeyConstraintName: 'pk_diver_connections' })
  diverAId: string;

  @PrimaryColumn('uuid', { name: 'diver_b_id', primaryKeyConstraintName: 'pk_diver_connections' })
  diverBId: string;

  @ManyToOne(() => Diver, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'diver_a_id', foreignKeyConstraintName: 'fk_diver_connections__diver_a_id' })
  diverA?: Relation<Diver>;

  @ManyToOne(() => Diver, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'diver_b_id', foreignKeyConstraintName: 'fk_diver_connections__diver_b_id' })
  diverB?: Relation<Diver>;

  @Column({ type: 'text', name: 'status' })
  status: ConnectionStatus;

  /** One of the two divers (`ck_diver_connections__requested_by`): the two FKs cover it. */
  @Column({ type: 'uuid', name: 'requested_by_id' })
  requestedById: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  /** Set if and only if `accepted`. */
  @Column({ type: 'timestamptz', name: 'accepted_at', nullable: true })
  acceptedAt: Date | null;
}
