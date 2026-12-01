import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * D-47 to D-50, D77, D78 (docs/plans/buddy-connections.md, lot 1): connections between divers.
 * Purely additive (D73): `divers.handle` (pseudo, unique) and `divers.discoverable` (off by
 * default, requires a pseudo), the invitation codes (token never stored, only its SHA-256), the
 * connections (one row per ordered pair) and the blocks. None of these tables is synchronised.
 * The generator named the unique constraint of `handle` with a hash: renamed by hand to
 * `uq_divers__handle`, the name of the entity.
 *
 * The `down()` drops the pseudos, invitation codes, connections and blocks.
 */

export class AddDiverConnections1796161696931 implements MigrationInterface {
    name = 'AddDiverConnections1796161696931'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "diver_blocks" ("blocker_id" uuid NOT NULL, "blocked_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "ck_diver_blocks__not_self" CHECK (blocker_id <> blocked_id), CONSTRAINT "pk_diver_blocks" PRIMARY KEY ("blocker_id", "blocked_id"))`);
        await queryRunner.query(`CREATE INDEX "idx_diver_blocks__blocked_id" ON "diver_blocks"  ("blocked_id") `);
        await queryRunner.query(`CREATE TABLE "diver_connections" ("diver_a_id" uuid NOT NULL, "diver_b_id" uuid NOT NULL, "status" text NOT NULL, "requested_by_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "accepted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "ck_diver_connections__accepted_at" CHECK ((status = 'accepted') = (accepted_at IS NOT NULL)), CONSTRAINT "ck_diver_connections__requested_by" CHECK (requested_by_id IN (diver_a_id, diver_b_id)), CONSTRAINT "ck_diver_connections__status" CHECK (status IN ('pending', 'accepted')), CONSTRAINT "ck_diver_connections__ordered" CHECK (diver_a_id < diver_b_id), CONSTRAINT "pk_diver_connections" PRIMARY KEY ("diver_a_id", "diver_b_id"))`);
        await queryRunner.query(`CREATE INDEX "idx_diver_connections__diver_b_id" ON "diver_connections"  ("diver_b_id") `);
        await queryRunner.query(`CREATE TABLE "diver_invite_codes" ("diver_id" uuid NOT NULL, "version" integer NOT NULL DEFAULT '1', "token_hash" bytea NOT NULL, "issued_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_diver_invite_codes__token_hash" UNIQUE ("token_hash"), CONSTRAINT "ck_diver_invite_codes__token_hash" CHECK (octet_length(token_hash) = 32), CONSTRAINT "ck_diver_invite_codes__version" CHECK (version > 0), CONSTRAINT "pk_diver_invite_codes" PRIMARY KEY ("diver_id"))`);
        await queryRunner.query(`ALTER TABLE "divers" ADD "handle" text`);
        await queryRunner.query(`ALTER TABLE "divers" ADD CONSTRAINT "uq_divers__handle" UNIQUE ("handle")`);
        await queryRunner.query(`ALTER TABLE "divers" ADD "discoverable" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "divers" ADD CONSTRAINT "ck_divers__discoverable_needs_handle" CHECK (NOT discoverable OR handle IS NOT NULL)`);
        await queryRunner.query(`ALTER TABLE "divers" ADD CONSTRAINT "ck_divers__handle" CHECK (handle IS NULL OR handle ~ '^[a-z0-9_]{3,30}$')`);
        await queryRunner.query(`ALTER TABLE "diver_blocks" ADD CONSTRAINT "fk_diver_blocks__blocker_id" FOREIGN KEY ("blocker_id") REFERENCES "divers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "diver_blocks" ADD CONSTRAINT "fk_diver_blocks__blocked_id" FOREIGN KEY ("blocked_id") REFERENCES "divers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "diver_connections" ADD CONSTRAINT "fk_diver_connections__diver_a_id" FOREIGN KEY ("diver_a_id") REFERENCES "divers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "diver_connections" ADD CONSTRAINT "fk_diver_connections__diver_b_id" FOREIGN KEY ("diver_b_id") REFERENCES "divers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "diver_invite_codes" ADD CONSTRAINT "fk_diver_invite_codes__diver_id" FOREIGN KEY ("diver_id") REFERENCES "divers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "diver_invite_codes" DROP CONSTRAINT "fk_diver_invite_codes__diver_id"`);
        await queryRunner.query(`ALTER TABLE "diver_connections" DROP CONSTRAINT "fk_diver_connections__diver_b_id"`);
        await queryRunner.query(`ALTER TABLE "diver_connections" DROP CONSTRAINT "fk_diver_connections__diver_a_id"`);
        await queryRunner.query(`ALTER TABLE "diver_blocks" DROP CONSTRAINT "fk_diver_blocks__blocked_id"`);
        await queryRunner.query(`ALTER TABLE "diver_blocks" DROP CONSTRAINT "fk_diver_blocks__blocker_id"`);
        await queryRunner.query(`ALTER TABLE "divers" DROP CONSTRAINT "ck_divers__handle"`);
        await queryRunner.query(`ALTER TABLE "divers" DROP CONSTRAINT "ck_divers__discoverable_needs_handle"`);
        await queryRunner.query(`ALTER TABLE "divers" DROP COLUMN "discoverable"`);
        await queryRunner.query(`ALTER TABLE "divers" DROP CONSTRAINT "uq_divers__handle"`);
        await queryRunner.query(`ALTER TABLE "divers" DROP COLUMN "handle"`);
        await queryRunner.query(`DROP TABLE "diver_invite_codes"`);
        await queryRunner.query(`DROP INDEX "public"."idx_diver_connections__diver_b_id"`);
        await queryRunner.query(`DROP TABLE "diver_connections"`);
        await queryRunner.query(`DROP INDEX "public"."idx_diver_blocks__blocked_id"`);
        await queryRunner.query(`DROP TABLE "diver_blocks"`);
    }

}
