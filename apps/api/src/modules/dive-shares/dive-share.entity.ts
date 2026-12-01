import type { ShareStatus } from '@e-deep/shared';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
  type Relation,
} from 'typeorm';
import { Diver } from '../divers/diver.entity';
import { DiveEvent } from '../dives/dive-event.entity';

/**
 * A dive proposed to a connection (D-51, RG-51 to RG-55): the event of the sender (its creator, not
 * stored: 3NF) offered to `recipient_id`, pre-filled from the event when opened, never copied.
 * `pending`, then `accepted` (with the dive the recipient recorded, `result_event_id`) or
 * `declined`, both final. Not synchronised. No participation data, ever (D-46).
 */
@Entity({ name: 'dive_shares' })
// Also serves the reconciliation, which reads the proposals of one source event (RG-51).
@Unique('uq_dive_shares__source_event_id_recipient_id', ['sourceEventId', 'recipientId'])
// The inbox and its count (D79).
@Index('idx_dive_shares__recipient_id_created_at_pending', ['recipientId', 'createdAt'], {
  where: "status = 'pending'",
})
// The `recipient_id` FK on every row (the partial index skips the answered ones).
@Index('idx_dive_shares__recipient_id', ['recipientId'])
// The `SET NULL` FK, and the provenance of a dive (`DiveDetail.sharedBy`).
@Index('idx_dive_shares__result_event_id', ['resultEventId'], {
  where: 'result_event_id IS NOT NULL',
})
@Check('ck_dive_shares__status', "status IN ('pending', 'accepted', 'declined')")
@Check('ck_dive_shares__result_needs_accepted', "result_event_id IS NULL OR status = 'accepted'")
@Check('ck_dive_shares__responded_at', "(status = 'pending') = (responded_at IS NULL)")
export class DiveShare {
  @PrimaryColumn('uuid', {
    name: 'id',
    default: () => 'uuidv7()',
    primaryKeyConstraintName: 'pk_dive_shares',
  })
  id: string;

  @Column({ type: 'uuid', name: 'source_event_id' })
  sourceEventId: string;

  @ManyToOne(() => DiveEvent, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({
    name: 'source_event_id',
    foreignKeyConstraintName: 'fk_dive_shares__source_event_id',
  })
  sourceEvent?: Relation<DiveEvent>;

  @Column({ type: 'uuid', name: 'recipient_id' })
  recipientId: string;

  @ManyToOne(() => Diver, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'recipient_id', foreignKeyConstraintName: 'fk_dive_shares__recipient_id' })
  recipient?: Relation<Diver>;

  @Column({ type: 'text', name: 'status' })
  status: ShareStatus;

  /** The dive the recipient recorded by accepting (`accepted` only). */
  @Column({ type: 'uuid', name: 'result_event_id', nullable: true })
  resultEventId: string | null;

  @ManyToOne(() => DiveEvent, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'result_event_id',
    foreignKeyConstraintName: 'fk_dive_shares__result_event_id',
  })
  resultEvent?: Relation<DiveEvent> | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  /** Set if and only if answered. */
  @Column({ type: 'timestamptz', name: 'responded_at', nullable: true })
  respondedAt: Date | null;
}
