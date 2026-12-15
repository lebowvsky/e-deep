import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * D51, D53 (docs/plans/mobile-foundations.md, lot 2): the `mobile` session audience (Bearer token)
 * and the `(audience, last_seen_at)` index the purge of idle sessions reads, one range per
 * audience. Expand only (D73): the code in production never writes `mobile` and ignores the
 * index. The `ck_sessions__audience` change is written by hand: the generator compares CHECKs by
 * name and misses a changed expression.
 *
 * The `down()` fails while a `mobile` session is left: revoke them first (the app signs in again).
 */
export class AddMobileSessionAudience1797368162494 implements MigrationInterface {
    name = 'AddMobileSessionAudience1797368162494'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sessions" DROP CONSTRAINT "ck_sessions__audience"`);
        await queryRunner.query(`ALTER TABLE "sessions" ADD CONSTRAINT "ck_sessions__audience" CHECK (audience IN ('web', 'admin', 'mobile'))`);
        await queryRunner.query(`CREATE INDEX "idx_sessions__audience_last_seen_at" ON "sessions"  ("audience", "last_seen_at") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM sessions WHERE audience = 'mobile') THEN
                    RAISE EXCEPTION 'Cannot revert AddMobileSessionAudience: some sessions are mobile';
                END IF;
            END
            $$`);
        await queryRunner.query(`DROP INDEX "public"."idx_sessions__audience_last_seen_at"`);
        await queryRunner.query(`ALTER TABLE "sessions" DROP CONSTRAINT "ck_sessions__audience"`);
        await queryRunner.query(`ALTER TABLE "sessions" ADD CONSTRAINT "ck_sessions__audience" CHECK (audience IN ('web', 'admin'))`);
    }

}
