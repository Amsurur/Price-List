import { MigrationInterface, QueryRunner } from 'typeorm';

// Prices move to US dollars. Products (and their colour/config extras) are
// entered in dollars, stored as cents, and shown in somoni at the rate set
// in Настройки (shop_settings.usd_rate_x100, somoni per $1 ×100).
//
// Existing somoni prices are converted at the starting rate of 10, so the
// storefront shows exactly the same somoni prices right after the deploy:
// 3500c ÷ 10 = $350 = 35000 cents → price × 10.
//
// down() converts back the same way (÷ 10), so a rollback restores the old
// somoni values for anything not edited in between.
export class DollarPrices1796400000000 implements MigrationInterface {
  name = 'DollarPrices1796400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "shop_settings" ADD COLUMN IF NOT EXISTS "usd_rate_x100" integer NOT NULL DEFAULT '1000'`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "usd_rate_x100" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" RENAME COLUMN "price" TO "price_usd_cents"`,
    );
    await queryRunner.query(
      `UPDATE "products" SET "price_usd_cents" = "price_usd_cents" * 10`,
    );
    await queryRunner.query(`
      UPDATE "products" SET
        "colors" = COALESCE((
          SELECT jsonb_agg(c || jsonb_build_object('extraPrice', COALESCE((c->>'extraPrice')::int, 0) * 10))
          FROM jsonb_array_elements("colors") AS c
        ), '[]'::jsonb),
        "configs" = COALESCE((
          SELECT jsonb_agg(k || jsonb_build_object('extraPrice', COALESCE((k->>'extraPrice')::int, 0) * 10))
          FROM jsonb_array_elements("configs") AS k
        ), '[]'::jsonb)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "products" SET
        "colors" = COALESCE((
          SELECT jsonb_agg(c || jsonb_build_object('extraPrice', round(COALESCE((c->>'extraPrice')::int, 0) / 10.0)::int))
          FROM jsonb_array_elements("colors") AS c
        ), '[]'::jsonb),
        "configs" = COALESCE((
          SELECT jsonb_agg(k || jsonb_build_object('extraPrice', round(COALESCE((k->>'extraPrice')::int, 0) / 10.0)::int))
          FROM jsonb_array_elements("configs") AS k
        ), '[]'::jsonb)
    `);
    await queryRunner.query(
      `UPDATE "products" SET "price_usd_cents" = round("price_usd_cents" / 10.0)::int`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" RENAME COLUMN "price_usd_cents" TO "price"`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" DROP COLUMN IF EXISTS "usd_rate_x100"`,
    );
    await queryRunner.query(
      `ALTER TABLE "shop_settings" DROP COLUMN IF EXISTS "usd_rate_x100"`,
    );
  }
}
