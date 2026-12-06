import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  JoinColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Product } from './product.entity';

// One delivery of an "own" product: how many came in, at what cost, and the
// markup ladder that suggests its storefront price as it ages
// (documents/13-inventory-markup.md). Sales take the oldest batch first.
// Constraint names match migrations/1796500000000-Inventory.ts so schema
// sync and the migration agree.
@Entity('stock_batches')
export class StockBatch {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_stock_batches_id',
  })
  id: string;

  @Index('IDX_stock_batches_product_id')
  @Column('uuid', { name: 'product_id' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'product_id',
    foreignKeyConstraintName: 'FK_stock_batches_product',
  })
  product?: Product;

  // Arrival day ('YYYY-MM-DD'). Each markup step lasts one calendar month
  // from here.
  @Column('date', { name: 'received_at' })
  receivedAt: string;

  @Column('integer', { name: 'qty_in' })
  qtyIn: number;

  // Still on the shelf; goes down with each sale.
  @Column('integer', { name: 'qty_left' })
  qtyLeft: number;

  // Purchase price per unit, US cents.
  @Column('integer', { name: 'cost_usd_cents' })
  costUsdCents: number;

  // Markup % per month, e.g. {50,30,20,10}. Copied from the product's
  // ladder on arrival so later edits to the product don't rewrite it.
  @Column('integer', { name: 'markup_steps', array: true })
  markupSteps: number[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
