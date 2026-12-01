import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * D-51, D80 (docs/plans/buddy-connections.md, lot 2): the dive proposals between connected divers.
 * Purely additive (D73): one table, not synchronised. No sender column (the creator of the source
 * event, 3NF) and no copy of the event: the proposal is read from the source event when opened.
 * The proposals leave with their source event (`CASCADE`: tombstone purge, account deletion) and
 * with their recipient; a dive recorded from one keeps living without it (`SET NULL`).
 *
 * The `down()` drops every proposal (and the provenance of the dives recorded from one).
 */

export class AddDiveShares1796164402126 implements MigrationInterface {
    name = 'AddDiveShares1796164402126'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "dive_shares" ("id" uuid NOT NULL DEFAULT uuidv7(), "source_event_id" uuid NOT NULL, "recipient_id" uuid NOT NULL, "status" text NOT NULL, "result_event_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "responded_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "uq_dive_shares__source_event_id_recipient_id" UNIQUE ("source_event_id", "recipient_id"), CONSTRAINT "ck_dive_shares__responded_at" CHECK ((status = 'pending') = (responded_at IS NULL)), CONSTRAINT "ck_dive_shares__result_needs_accepted" CHECK (result_event_id IS NULL OR status = 'accepted'), CONSTRAINT "ck_dive_shares__status" CHECK (status IN ('pending', 'accepted', 'declined')), CONSTRAINT "pk_dive_shares" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_dive_shares__result_event_id" ON "dive_shares"  ("result_event_id") WHERE result_event_id IS NOT NULL`);
        await queryRunner.query(`CREATE INDEX "idx_dive_shares__recipient_id" ON "dive_shares"  ("recipient_id") `);
        await queryRunner.query(`CREATE INDEX "idx_dive_shares__recipient_id_created_at_pending" ON "dive_shares"  ("recipient_id", "created_at") WHERE status = 'pending'`);
        await queryRunner.query(`ALTER TABLE "dive_shares" ADD CONSTRAINT "fk_dive_shares__source_event_id" FOREIGN KEY ("source_event_id") REFERENCES "dive_events"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "dive_shares" ADD CONSTRAINT "fk_dive_shares__recipient_id" FOREIGN KEY ("recipient_id") REFERENCES "divers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "dive_shares" ADD CONSTRAINT "fk_dive_shares__result_event_id" FOREIGN KEY ("result_event_id") REFERENCES "dive_events"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "dive_shares" DROP CONSTRAINT "fk_dive_shares__result_event_id"`);
        await queryRunner.query(`ALTER TABLE "dive_shares" DROP CONSTRAINT "fk_dive_shares__recipient_id"`);
        await queryRunner.query(`ALTER TABLE "dive_shares" DROP CONSTRAINT "fk_dive_shares__source_event_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_dive_shares__recipient_id_created_at_pending"`);
        await queryRunner.query(`DROP INDEX "public"."idx_dive_shares__recipient_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_dive_shares__result_event_id"`);
        await queryRunner.query(`DROP TABLE "dive_shares"`);
    }

}
