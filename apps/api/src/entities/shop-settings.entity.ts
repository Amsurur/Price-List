import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// The shop's public details, edited by the owner in the admin and shown on
// the storefront (footer, product page, reservation confirmation). Exactly
// one row, id = 1.
@Entity('shop_settings')
export class ShopSettings {
  @PrimaryColumn('integer')
  id: number;

  @Column('text', { nullable: true })
  address: string | null;

  @Column('text', { nullable: true })
  phone: string | null;

  // Telegram username without the @, e.g. "computerra_tj".
  @Column('text', { nullable: true })
  telegram: string | null;

  // Free text, e.g. "Пн–Сб 10:00–19:00".
  @Column('text', { nullable: true })
  hours: string | null;

  // How many days a reservation is held for pickup.
  @Column('integer', { name: 'hold_days', default: 3 })
  holdDays: number;

  // The student discount %, the same for every product. A student with a
  // valid code gets this instead of the product's sale — the bigger of the
  // two, never both (see common/pricing.ts).
  @Column('integer', { name: 'student_discount', default: 10 })
  studentDiscount: number;

  // Dollar rate: somoni per $1, ×100 so it stays an integer (10.25 → 1025).
  // Every storefront price is the product's dollar price × this rate.
  @Column('integer', { name: 'usd_rate_x100', default: 1000 })
  usdRateX100: number;

  // Cash on hand, US cents. Typed in by the owner; shown next to the money
  // tied up in stock.
  @Column('integer', { name: 'cash_usd_cents', default: 0 })
  cashUsdCents: number;

  // Optional link to the shop on a map (2GIS, Google Maps…).
  @Column('text', { name: 'map_url', nullable: true })
  mapUrl: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
