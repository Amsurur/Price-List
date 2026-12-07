import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type ReservationStatus =
  'new' | 'contacted' | 'ready' | 'completed' | 'cancelled';

// A student's reserve-for-pickup request. product_name and unit_price are
// SNAPSHOTS taken at creation so later product edits never rewrite history.
// See documents/03-data-model.md and documents/04-business-logic.md.
@Entity('reservations')
export class Reservation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Which student reserved (FK → student_codes.id). Null when reserved
  // without a code, at the regular price.
  @Column('uuid', { name: 'code_id', nullable: true })
  codeId: string | null;

  @Column('text', { name: 'student_name', nullable: true })
  studentName: string | null;

  @Column('text', { name: 'student_contact' })
  studentContact: string;

  // Reference (FK → products.id) — may later change or be deleted.
  @Column('uuid', { name: 'product_id', nullable: true })
  productId: string | null;

  // Snapshot of the product name at reservation time.
  @Column('text', { name: 'product_name' })
  productName: string;

  // Snapshot of the chosen colour / configuration, e.g. "Серебристый · 16/512".
  // Null for products without options.
  @Column('text', { nullable: true })
  variant: string | null;

  // The picked colour / configuration on their own, so completing the
  // reservation can take the right colour's stock.
  @Column('text', { nullable: true })
  color: string | null;

  @Column('text', { nullable: true })
  config: string | null;

  // Snapshot of the member price paid (whole-unit integer).
  @Column('integer', { name: 'unit_price' })
  unitPrice: number;

  // The dollar rate (somoni per $1 ×100) when the reservation was made, so a
  // later rate change never rewrites what the student was quoted. Null on
  // reservations made before prices moved to dollars.
  @Column('integer', { name: 'usd_rate_x100', nullable: true })
  usdRateX100: number | null;

  @Column('integer', { default: 1 })
  quantity: number;

  @Column('text', { default: 'new' })
  status: ReservationStatus;

  @Column('text', { nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
