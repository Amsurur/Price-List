import { MigrationInterface, QueryRunner } from 'typeorm';

// Own stock with a markup ladder (documents/13-inventory-markup.md):
// product kind + ladder, stock batches, hand-recorded sales and cash on hand.
// Additive only: every existing product becomes "market" and keeps working
// exactly as before.
export class Inventory1796500000000 implements MigrationInterface {
  name = 'Inventory1796500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "kind" text NOT NULL DEFAULT 'market'`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "markup_steps" integer array NOT NULL DEFAULT '{50,30,20,10}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "shop_settings" ADD COLUMN IF NOT EXISTS "cash_usd_cents" integer NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "stock_batches" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "product_id" uuid NOT NULL,
        "received_at" date NOT NULL,
        "qty_in" integer NOT NULL,
        "qty_left" integer NOT NULL,
        "cost_usd_cents" integer NOT NULL,
        "markup_steps" integer array NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_stock_batches_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_stock_batches_product" FOREIGN KEY ("product_id")
          REFERENCES "products"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_stock_batches_product_id" ON "stock_batches" ("product_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sales" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "product_id" uuid,
        "batch_id" uuid,
        "reservation_id" uuid,
        "product_name" text NOT NULL,
        "qty" integer NOT NULL,
        "unit_price_usd_cents" integer NOT NULL,
        "cost_usd_cents" integer NOT NULL,
        "sold_at" date NOT NULL,
        "note" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sales_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_sales_product_id" ON "sales" ("product_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_sales_reservation_id" ON "sales" ("reservation_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "sales"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "stock_batches"`);
    await queryRunner.query(
      `ALTER TABLE "shop_settings" DROP COLUMN IF EXISTS "cash_usd_cents"`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" DROP COLUMN IF EXISTS "markup_steps"`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" DROP COLUMN IF EXISTS "kind"`,
    );
  }
}
