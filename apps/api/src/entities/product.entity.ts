import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// One colour a product comes in. extraPrice (USD cents) is added to the base price;
// images (a subset of the product's photos) show when the colour is picked.
export interface ProductColor {
  name: string;
  hex: string;
  extraPrice: number;
  images: string[];
  // Stock of this colour. Null/absent means "use the product's stock".
  stock?: number | null;
}

// One configuration (e.g. "16 ГБ / 512 ГБ"), priced on top of the base
// (extraPrice in USD cents).
export interface ProductConfig {
  label: string;
  extraPrice: number;
}

// One row of the specification table, e.g. { label: 'Экран', value: '13.6″' }.
export interface ProductSpec {
  label: string;
  value: string;
}

// "own": bought in and kept in stock — tracked in batches with a markup
// ladder, no per-product sale. "market": ordered on demand, priced by hand.
export type ProductKind = 'own' | 'market';
export const PRODUCT_KINDS: ProductKind[] = ['own', 'market'];

// Catalogue item. Prices are US dollars stored as integer cents and shown in
// somoni at the rate from Настройки; sale_percent is a percent 0–90.
// See documents/03-data-model.md.
@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('text')
  name: string;

  @Column('text', { nullable: true })
  description: string | null;

  @Column('text', { nullable: true })
  category: string | null;

  // Manufacturer, e.g. "Apple". Drives the storefront's brand tiles.
  @Column('text', { nullable: true })
  brand: string | null;

  // Lowercased tags used by storefront filters, e.g. {laptop, design, i7}.
  @Column('text', { array: true, default: () => "'{}'" })
  tags: string[];

  // Regular price in US cents ($389.99 → 38999), before any discount.
  @Column('integer', { name: 'price_usd_cents' })
  priceUsdCents: number;

  // The product's one discount: a sale for everyone, no code needed (the
  // "Акция" badge); 0 means none. Students with a code get the shop-wide
  // student discount instead when it is bigger (see common/pricing.ts).
  // The old member_discount column is left in the database, unused.
  @Column('integer', { name: 'sale_percent', default: 0 })
  salePercent: number;

  // "Кому подойдёт": short audience labels, e.g. {Для учёбы, Для дизайна}.
  @Column('text', { array: true, default: () => "'{}'" })
  audience: string[];

  // For "own" products this is kept equal to the batches' qty_left total.
  @Column('integer', { default: 0 })
  stock: number;

  @Column('text', { default: 'market' })
  kind: ProductKind;

  // Markup ladder for new batches of an "own" product: % per month, in order
  // (documents/13-inventory-markup.md).
  @Column('integer', {
    name: 'markup_steps',
    array: true,
    default: () => "'{50,30,20,10}'",
  })
  markupSteps: number[];

  @Column('text', { name: 'image_url', nullable: true })
  imageUrl: string | null;

  // Photo URLs in display order; the first is the cover shown on the card.
  // imageUrl is kept for one transitional slice — see toView() in
  // products.service.ts for the derivation used until it's dropped.
  @Column('text', { array: true, default: () => "'{}'" })
  images: string[];

  // Options and specs are small, product-owned lists, so they live as
  // jsonb on the product rather than separate tables. Empty by default, so
  // existing rows are unaffected when the columns are added.
  @Column('jsonb', { default: () => "'[]'" })
  colors: ProductColor[];

  @Column('jsonb', { default: () => "'[]'" })
  configs: ProductConfig[];

  @Column('jsonb', { default: () => "'[]'" })
  specs: ProductSpec[];

  // Hide from the store without deleting.
  @Column('boolean', { default: true })
  active: boolean;

  // Manual display order (admin drag-and-drop). Lower sorts first; ties break
  // on created_at. New products are appended after the current max.
  @Column('integer', { name: 'sort_order', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
