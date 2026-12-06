import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

// One recorded sale, entered by hand in the admin. A sale that spans two
// batches is stored as two rows, so each row knows its own purchase cost.
// Name and cost are snapshots — later product edits never change history.
@Entity('sales')
export class Sale {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_sales_id' })
  id: string;

  // Null once the product is deleted; productName keeps the record readable.
  @Index('IDX_sales_product_id')
  @Column('uuid', { name: 'product_id', nullable: true })
  productId: string | null;

  @Column('uuid', { name: 'batch_id', nullable: true })
  batchId: string | null;

  // Set when the sale was recorded from a picked-up reservation, so the same
  // reservation can't be recorded twice.
  @Index('IDX_sales_reservation_id')
  @Column('uuid', { name: 'reservation_id', nullable: true })
  reservationId: string | null;

  @Column('text', { name: 'product_name' })
  productName: string;

  @Column('integer')
  qty: number;

  // What the customer paid per unit, US cents.
  @Column('integer', { name: 'unit_price_usd_cents' })
  unitPriceUsdCents: number;

  // Purchase cost per unit of the batch it came from, US cents.
  @Column('integer', { name: 'cost_usd_cents' })
  costUsdCents: number;

  @Column('date', { name: 'sold_at' })
  soldAt: string;

  @Column('text', { nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
