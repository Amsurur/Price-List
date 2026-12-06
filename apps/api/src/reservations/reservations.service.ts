import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Reservation, ReservationStatus } from '../entities/reservation.entity';
import { StudentCode } from '../entities/student-code.entity';
import { variantPrice } from '../common/pricing';
import {
  InventoryService,
  ReservationSale,
} from '../inventory/inventory.service';
import { ProductsService } from '../products/products.service';
import { StudentCodesService } from '../student-codes/student-codes.service';
import { TelegramService } from '../telegram/telegram.service';
import {
  newReservationMessage,
  reservationStatusMessage,
} from '../telegram/telegram-messages';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { UpdateReservationStatusDto } from './dto/update-reservation-status.dto';

// The human-readable code string, joined in for display — never the FK alone.
// For a picked-up reservation of an "own" product, also whether its sale was
// recorded yet and what to pre-fill (see InventoryService.reservationSales).
export interface ReservationView extends Reservation {
  code: string;
  saleRecorded: boolean;
  saleDraft: ReservationSale['saleDraft'];
}

export interface FindReservationsQuery {
  status?: ReservationStatus;
  search?: string;
}

// The only legal moves. 'completed'/'cancelled' are terminal — this is also
// the idempotency guard for the stock decrement: a second "complete" request
// on an already-completed row has no allowed transition, so it's rejected
// rather than silently re-decrementing stock.
const ALLOWED_TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  new: ['contacted', 'cancelled'],
  // "ready" (packed and waiting at the counter) is optional: a reservation
  // can go straight from contacted to completed.
  contacted: ['ready', 'completed', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

@Injectable()
export class ReservationsService {
  constructor(
    @InjectRepository(Reservation)
    private readonly reservations: Repository<Reservation>,
    private readonly studentCodes: StudentCodesService,
    private readonly products: ProductsService,
    private readonly telegram: TelegramService,
    private readonly inventory: InventoryService,
  ) {}

  private codeLabel(
    codeId: string | null,
    codes: Record<string, string>,
  ): string {
    if (!codeId) return 'Без кода';
    return codes[codeId] ?? '—';
  }

  private async toView(reservation: Reservation): Promise<ReservationView> {
    const [view] = await this.toViews([reservation]);
    return view;
  }

  private async toViews(
    reservations: Reservation[],
  ): Promise<ReservationView[]> {
    const ids = [
      ...new Set(
        reservations
          .map((r) => r.codeId)
          .filter((id): id is string => id != null),
      ),
    ];
    const [codes, sales] = await Promise.all([
      this.studentCodes.findCodeStrings(ids),
      this.inventory.reservationSales(reservations),
    ]);
    return reservations.map((r) => ({
      ...r,
      code: this.codeLabel(r.codeId, codes),
      saleRecorded: sales.get(r.id)?.saleRecorded ?? false,
      saleDraft: sales.get(r.id)?.saleDraft ?? null,
    }));
  }

  private pickOption(
    offered: string[],
    picked: string | undefined,
    error: string,
  ): string | null {
    if (offered.length === 0) return null;
    const value = picked?.trim();
    if (!value) return offered[0];
    if (!offered.includes(value)) throw new BadRequestException(error);
    return value;
  }

  async findAll(query: FindReservationsQuery = {}): Promise<ReservationView[]> {
    const qb = this.reservations
      .createQueryBuilder('r')
      .orderBy('r.created_at', 'DESC');

    if (query.status) {
      qb.andWhere('r.status = :status', { status: query.status });
    }

    if (query.search) {
      const term = `%${query.search.toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(r.student_name) LIKE :term OR LOWER(r.student_contact) LIKE :term OR LOWER(r.product_name) LIKE :term)',
        { term },
      );
    }

    return this.toViews(await qb.getMany());
  }

  // The storefront's create step. A code is optional — when present, the
  // student discount replaces the product's sale if it is bigger (same
  // maths as ProductsService.toView). Either way requires an in-stock
  // product; snapshots the product name + price so later edits never
  // rewrite this reservation's history.
  async create(dto: CreateReservationDto): Promise<ReservationView> {
    const trimmedCode = dto.code?.trim();
    let code: StudentCode | null = null;
    if (trimmedCode) {
      code = await this.studentCodes.findActiveByCode(trimmedCode);
      if (!code) {
        throw new BadRequestException('Код недействителен.');
      }
    }

    const product = await this.products.findOne(dto.productId);
    if (product.stock <= 0) {
      throw new BadRequestException('Этого товара нет в наличии.');
    }

    // Options: must be one the product actually offers. A product with
    // options but no pick (e.g. an older storefront tab) gets the default —
    // the first of each, which is also what the storefront preselects.
    const color = this.pickOption(
      product.colors.map((c) => c.name),
      dto.color,
      'Такого цвета нет у этого товара.',
    );
    const config = this.pickOption(
      product.configs.map((c) => c.label),
      dto.config,
      'Такой конфигурации нет у этого товара.',
    );
    const variant = [color, config].filter(Boolean).join(' · ') || null;

    const colorStock = product.colors.find((c) => c.name === color)?.stock;
    if (colorStock !== undefined && colorStock !== null && colorStock <= 0) {
      throw new BadRequestException('Этот цвет закончился. Выберите другой.');
    }

    // Priced in somoni at today's rate; the rate is kept with the snapshot.
    const rateX100 = await this.products.rateX100();
    const priced = variantPrice(
      product,
      color,
      config,
      code ? await this.products.studentPricing() : null,
      rateX100,
    );

    const entity = this.reservations.create({
      codeId: code?.id ?? null,
      studentName: dto.studentName?.trim() || code?.studentName || null,
      studentContact: dto.studentContact.trim(),
      productId: product.id,
      productName: product.name,
      variant,
      color,
      config,
      unitPrice: priced.memberPrice,
      usdRateX100: rateX100,
      quantity: dto.quantity ?? 1,
      status: 'new',
      note: dto.note?.trim() || null,
    });
    const saved = await this.reservations.save(entity);

    // A reservation counts as a "use" of the code, same as validate().
    if (code) {
      await this.studentCodes.recordUse(code.id);
    }

    const view = await this.toView(saved);
    await this.telegram.notify(
      newReservationMessage({
        productName: view.variant
          ? `${view.productName} (${view.variant})`
          : view.productName,
        quantity: view.quantity,
        unitPrice: view.unitPrice,
        studentName: view.studentName,
        code: view.code,
        studentContact: view.studentContact,
        note: view.note,
        usdRateX100: view.usdRateX100,
      }),
    );
    return view;
  }

  // The admin status pipeline: new → contacted → (ready) → completed, cancelled from
  // any non-completed state. Never touches the snapshot fields.
  async updateStatus(
    id: string,
    dto: UpdateReservationStatusDto,
  ): Promise<ReservationView> {
    const reservation = await this.reservations.findOne({ where: { id } });
    if (!reservation) {
      throw new NotFoundException('Бронь не найдена');
    }

    const allowed = ALLOWED_TRANSITIONS[reservation.status];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Нельзя изменить бронь со статусом «${reservation.status}».`,
      );
    }

    const previousStatus = reservation.status;

    if (dto.status === 'completed' && reservation.productId) {
      await this.products.decrementStock(
        reservation.productId,
        reservation.quantity,
        reservation.color,
      );
    }

    reservation.status = dto.status;
    const saved = await this.reservations.save(reservation);
    await this.telegram.notify(
      reservationStatusMessage({
        id: saved.id,
        productName: saved.productName,
        from: previousStatus,
        to: saved.status,
      }),
    );
    return this.toView(saved);
  }
}
