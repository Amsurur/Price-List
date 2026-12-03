import { MigrationInterface, QueryRunner } from 'typeorm';

// One discount per product: the product keeps only its sale for everyone
// (sale_percent), and the student discount becomes one shop-wide number in
// Настройки (shop_settings.student_discount, default 10%). A student with a
// code gets the bigger of the two, never both.
//
// products.member_discount is deliberately NOT dropped: the app stops reading
// it, but keeping it means rolling back to the previous image still works and
// no data is lost. Drop it in a later migration once this has settled.
export class StudentDiscount1796300000000 implements MigrationInterface {
  name = 'StudentDiscount1796300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "shop_settings" ADD COLUMN IF NOT EXISTS "student_discount" integer NOT NULL DEFAULT '10'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "shop_settings" DROP COLUMN IF EXISTS "student_discount"`,
    );
  }
}
