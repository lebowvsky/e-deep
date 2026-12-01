import {
  Check,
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
 * `blocker_id` blocks `blocked_id` (D-50, RG-48). A block acts both ways (request, invitation,
 * search) and is never revealed to the blocked diver. Not synchronised; unblocking deletes the row.
 */
@Entity({ name: 'diver_blocks' })
// The primary key covers `blocker_id`.
@Index('idx_diver_blocks__blocked_id', ['blockedId'])
@Check('ck_diver_blocks__not_self', 'blocker_id <> blocked_id')
export class DiverBlock {
  @PrimaryColumn('uuid', { name: 'blocker_id', primaryKeyConstraintName: 'pk_diver_blocks' })
  blockerId: string;

  @PrimaryColumn('uuid', { name: 'blocked_id', primaryKeyConstraintName: 'pk_diver_blocks' })
  blockedId: string;

  @ManyToOne(() => Diver, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'blocker_id', foreignKeyConstraintName: 'fk_diver_blocks__blocker_id' })
  blocker?: Relation<Diver>;

  @ManyToOne(() => Diver, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'blocked_id', foreignKeyConstraintName: 'fk_diver_blocks__blocked_id' })
  blocked?: Relation<Diver>;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;
}
