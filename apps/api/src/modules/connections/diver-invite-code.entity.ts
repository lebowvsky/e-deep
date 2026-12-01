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
import { Diver } from '../divers/diver.entity';

/**
 * Invitation code of a diver (D-49, RG-50): one per diver, created the first time it is shown,
 * permanent until rotated. The token is never stored: it is `base64url(HMAC-SHA256(INVITE_TOKEN_KEY,
 * diver_id || ':' || version))`, recomputed to show the QR again; only its SHA-256 is kept, to find
 * the code back from a scanned token. Rotating increments `version`. Not synchronised.
 */
@Entity({ name: 'diver_invite_codes' })
@Unique('uq_diver_invite_codes__token_hash', ['tokenHash'])
@Check('ck_diver_invite_codes__version', 'version > 0')
@Check('ck_diver_invite_codes__token_hash', 'octet_length(token_hash) = 32')
export class DiverInviteCode {
  @PrimaryColumn('uuid', { name: 'diver_id', primaryKeyConstraintName: 'pk_diver_invite_codes' })
  diverId: string;

  // `ManyToOne` on the primary key rather than `OneToOne`, which adds an unnamed UNIQUE.
  @ManyToOne(() => Diver, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'diver_id', foreignKeyConstraintName: 'fk_diver_invite_codes__diver_id' })
  diver?: Relation<Diver>;

  @Column({ type: 'integer', name: 'version', default: 1 })
  version: number;

  /** SHA-256 of the token (32 bytes). */
  @Column({ type: 'bytea', name: 'token_hash' })
  tokenHash: Buffer;

  @Column({ type: 'timestamptz', name: 'issued_at', default: () => 'now()' })
  issuedAt: Date;
}
