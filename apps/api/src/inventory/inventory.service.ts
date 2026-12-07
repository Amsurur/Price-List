import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  allocateFifo,
  currentStep,
  fifoOrder,
  ladderSteps,
  LadderStep,
  nextDeadline,
  normalizeSteps,
  Step,
  suggestedPriceUsdCents,
  today,
  addMonths,
} from '../common/markup';
import { toUsdCents } from '../common/pricing';
import { Product } from '../entities/product.entity';
import { Reservation } from '../entities/reservation.entity';
import { Sale } from '../entities/sale.entity';
import { StockBatch } from '../entities/stock-batch.entity';
import { SettingsService } from '../settings/settings.service';
import {
  CreateBatchDto,
  ReceiveItemDto,
  SellDto,
  UpdateBatchDto,
} from './dto/inventory.dto';

export interface BatchView {
  id: string;
  receivedAt: string;
  qtyIn: number;
  qtyLeft: number;
  costUsdCents: number;
  markupSteps: number[];
  step: Step;
  // Day the next (lower) step starts; null on the last step.
  nextDeadline: string | null;
  // Cost × (1 + step) × (1 + student discount).
  suggestedUsdCents: number;
  // Whether any sale was recorded from this batch (then it can't be deleted).
  hasSales: boolean;
  // Every step with its start day and suggested price (the Excel row).
  ladder: LadderStep[];
}

export interface InventoryItem {
  id: string;
  name: string;
  category: string | null;
  image: string | null;
  active: boolean;
  kind: Product['kind'];
  markupSteps: number[];
  // The storefront price, US cents.
  priceUsdCents: number;
  stock: number;
  // Oldest to newest.
  batches: BatchView[];
  // The oldest batch still in stock — the one that sells next and drives the
  // suggested storefront price. Null when nothing is left.
  current: BatchView | null;
  // The storefront price is above what the current batch's step suggests.
  needsDrop: boolean;
  // Money tied up in this product: Σ qty_left × cost.
  stockValueUsdCents: number;
}

export interface SaleView extends Sale {
  profitUsdCents: number;
}

// One line's outcome from a purchase-sheet upload.
export interface ReceiveResult {
  index: number;
  status: 'created' | 'added' | 'error';
  productId?: string;
  error?: string;
}

export interface ReservationSale {
  saleRecorded: boolean;
  saleDraft: { qty: number; unitPriceUsdCents: number } | null;
}

export interface MoneySummary {
  month: string;
  stockValueUsdCents: number;
  cashUsdCents: number;
  capitalUsdCents: number;
  revenueUsdCents: number;
  costUsdCents: number;
  profitUsdCents: number;
  unitsSold: number;
}

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(StockBatch)
    private readonly batches: Repository<StockBatch>,
    @InjectRepository(Sale)
    private readonly sales: Repository<Sale>,
    @InjectRepository(Reservation)
    private readonly reservations: Repository<Reservation>,
    private readonly settings: SettingsService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // ---- reading ----

  private toBatchView(
    batch: StockBatch,
    on: string,
    studentDiscount: number,
    withSales: Set<string>,
  ): BatchView {
    const step = currentStep(batch, on);
    return {
      id: batch.id,
      receivedAt: batch.receivedAt,
      qtyIn: batch.qtyIn,
      qtyLeft: batch.qtyLeft,
      costUsdCents: batch.costUsdCents,
      markupSteps: batch.markupSteps,
      step,
      nextDeadline: nextDeadline(batch, on),
      suggestedUsdCents: suggestedPriceUsdCents(
        batch.costUsdCents,
        step.percent,
        studentDiscount,
      ),
      hasSales: withSales.has(batch.id),
      ladder: ladderSteps(batch, studentDiscount),
    };
  }

  private async toItems(products: Product[]): Promise<InventoryItem[]> {
    if (products.length === 0) return [];
    const ids = products.map((p) => p.id);
    const [allBatches, soldFrom, { studentDiscount }] = await Promise.all([
      this.batches
        .createQueryBuilder('b')
        .where('b.product_id IN (:...ids)', { ids })
        .getMany(),
      this.sales
        .createQueryBuilder('s')
        .select('DISTINCT s.batch_id', 'batch_id')
        .where('s.product_id IN (:...ids)', { ids })
        .getRawMany<{ batch_id: string | null }>(),
      this.settings.get(),
    ]);
    const withSales = new Set(
      soldFrom.map((r) => r.batch_id).filter((id): id is string => !!id),
    );
    const on = today();
    return products.map((p) => {
      const batches = fifoOrder(
        allBatches.filter((b) => b.productId === p.id),
      ).map((b) => this.toBatchView(b, on, studentDiscount, withSales));
      const current = batches.find((b) => b.qtyLeft > 0) ?? null;
      return {
        id: p.id,
        name: p.name,
        category: p.category,
        image: p.images[0] ?? p.imageUrl ?? null,
        active: p.active,
        kind: p.kind,
        markupSteps: p.markupSteps,
        priceUsdCents: p.priceUsdCents,
        stock: p.stock,
        batches,
        current,
        needsDrop: current
          ? p.priceUsdCents > current.suggestedUsdCents
          : false,
        stockValueUsdCents: batches.reduce(
          (sum, b) => sum + b.qtyLeft * b.costUsdCents,
          0,
        ),
      };
    });
  }

  // Every "own" product: "пора снизить" first, then by name.
  async list(): Promise<InventoryItem[]> {
    const rows = await this.products.find({ where: { kind: 'own' } });
    const items = await this.toItems(rows);
    return items.sort(
      (a, b) =>
        Number(b.needsDrop) - Number(a.needsDrop) ||
        a.name.localeCompare(b.name, 'ru'),
    );
  }

  // One product of either kind (the product form reads its ladder here).
  async item(productId: string): Promise<InventoryItem> {
    const [item] = await this.toItems([await this.product(productId)]);
    return item;
  }

  private async product(id: string): Promise<Product> {
    const product = await this.products.findOne({ where: { id } });
    if (!product) throw new NotFoundException('Товар не найден');
    return product;
  }

  private async ownProduct(id: string): Promise<Product> {
    const product = await this.product(id);
    if (product.kind !== 'own') {
      throw new BadRequestException(
        'Партии и продажи — только у своего товара. Отметьте товар как «Свой».',
      );
    }
    return product;
  }

  // ---- batches ----

  // An own product's stock is always the total left in its batches.
  private async syncStock(
    manager: EntityManager,
    productId: string,
  ): Promise<void> {
    await manager.query(
      `UPDATE products SET stock = (
         SELECT COALESCE(SUM(qty_left), 0) FROM stock_batches WHERE product_id = $1
       ) WHERE id = $1 AND kind = 'own'`,
      [productId],
    );
  }

  async addBatch(
    productId: string,
    dto: CreateBatchDto,
  ): Promise<InventoryItem> {
    const product = await this.ownProduct(productId);
    await this.dataSource.transaction(async (manager) => {
      await manager.save(
        manager.create(StockBatch, {
          productId,
          receivedAt: dto.receivedAt,
          qtyIn: dto.qty,
          qtyLeft: dto.qty,
          costUsdCents: dto.costUsdCents,
          markupSteps: normalizeSteps(dto.markupSteps ?? product.markupSteps),
        }),
      );
      await this.syncStock(manager, productId);
    });
    return this.item(productId);
  }

  async updateBatch(id: string, dto: UpdateBatchDto): Promise<InventoryItem> {
    const productId = await this.dataSource.transaction(async (manager) => {
      const batch = await manager.findOne(StockBatch, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!batch) throw new NotFoundException('Партия не найдена');
      if (dto.qtyIn !== undefined) {
        const sold = batch.qtyIn - batch.qtyLeft;
        if (dto.qtyIn < sold) {
          throw new BadRequestException(
            `Из этой партии уже продано ${sold} шт. — меньше поставить нельзя.`,
          );
        }
        batch.qtyLeft = dto.qtyIn - sold;
        batch.qtyIn = dto.qtyIn;
      }
      if (dto.receivedAt !== undefined) batch.receivedAt = dto.receivedAt;
      if (dto.costUsdCents !== undefined) batch.costUsdCents = dto.costUsdCents;
      if (dto.markupSteps !== undefined) {
        batch.markupSteps = normalizeSteps(dto.markupSteps);
      }
      await manager.save(batch);
      await this.syncStock(manager, batch.productId);
      return batch.productId;
    });
    return this.item(productId);
  }

  // Only a batch nothing was sold from — otherwise the sales history would
  // lose its purchase cost. Undo those sales first.
  async removeBatch(id: string): Promise<InventoryItem> {
    const productId = await this.dataSource.transaction(async (manager) => {
      const batch = await manager.findOne(StockBatch, { where: { id } });
      if (!batch) throw new NotFoundException('Партия не найдена');
      const sold = await manager.count(Sale, { where: { batchId: id } });
      if (sold > 0) {
        throw new BadRequestException(
          'Из этой партии уже были продажи — её нельзя удалить. Исправьте количество.',
        );
      }
      await manager.delete(StockBatch, id);
      await this.syncStock(manager, batch.productId);
      return batch.productId;
    });
    return this.item(productId);
  }

  // A purchase sheet: each line is saved on its own (one bad line doesn't
  // block the rest) and reports what happened. Matching is by name, any case.
  async receive(items: ReceiveItemDto[]): Promise<ReceiveResult[]> {
    const results: ReceiveResult[] = [];
    for (const [index, item] of items.entries()) {
      try {
        results.push({ index, ...(await this.receiveOne(item)) });
      } catch (err) {
        results.push({
          index,
          status: 'error',
          error:
            err instanceof BadRequestException
              ? err.message
              : 'Не удалось сохранить строку',
        });
      }
    }
    return results;
  }

  private async receiveOne(
    item: ReceiveItemDto,
  ): Promise<Omit<ReceiveResult, 'index'>> {
    const name = item.name.trim();
    if (!name) throw new BadRequestException('Укажите название.');
    return this.dataSource.transaction(async (manager) => {
      const existing = await manager
        .createQueryBuilder(Product, 'p')
        .where('LOWER(p.name) = LOWER(:name)', { name })
        .getOne();
      if (existing && existing.kind !== 'own') {
        throw new BadRequestException(
          'Есть товар «с рынка» с таким названием. Отметьте его «Свой товар» в карточке и загрузите строку снова.',
        );
      }
      let product = existing;
      if (!product) {
        const max = await manager
          .createQueryBuilder(Product, 'p')
          .select('MAX(p.sort_order)', 'max')
          .getRawOne<{ max: string | null }>();
        product = await manager.save(
          manager.create(Product, {
            name,
            category: item.category?.trim() || null,
            brand: item.brand?.trim() || null,
            description: item.description?.trim() || null,
            images: item.images ?? [],
            active: item.active ?? false,
            kind: 'own',
            priceUsdCents: item.priceUsdCents,
            salePercent: 0,
            stock: 0,
            sortOrder: (max?.max == null ? -1 : Number(max.max)) + 1,
          }),
        );
      }
      await manager.save(
        manager.create(StockBatch, {
          productId: product.id,
          receivedAt: item.receivedAt,
          qtyIn: item.qty,
          qtyLeft: item.qty,
          costUsdCents: item.costUsdCents,
          markupSteps: normalizeSteps(product.markupSteps),
        }),
      );
      await this.syncStock(manager, product.id);
      return {
        status: existing ? ('added' as const) : ('created' as const),
        productId: product.id,
      };
    });
  }

  // ---- sales ----

  // Takes the oldest batches first; a sale spanning two batches becomes two
  // rows so each keeps its own purchase cost. Batches are locked for the
  // duration, so two sales at once can't sell the same unit.
  async sell(productId: string, dto: SellDto): Promise<SaleView[]> {
    const product = await this.ownProduct(productId);
    if (dto.reservationId)
      await this.checkReservation(dto.reservationId, productId);
    const saved = await this.dataSource.transaction(async (manager) => {
      const batches = await manager.find(StockBatch, {
        where: { productId },
        lock: { mode: 'pessimistic_write' },
      });
      const takes = allocateFifo(batches, dto.qty);
      if (!takes) {
        const left = batches.reduce((n, b) => n + b.qtyLeft, 0);
        throw new BadRequestException(
          `На складе только ${left} шт. Добавьте поступление или уменьшите количество.`,
        );
      }
      const rows: Sale[] = [];
      for (const take of takes) {
        const batch = batches.find((b) => b.id === take.batchId)!;
        batch.qtyLeft -= take.qty;
        await manager.save(batch);
        rows.push(
          manager.create(Sale, {
            productId,
            batchId: batch.id,
            reservationId: dto.reservationId ?? null,
            productName: product.name,
            qty: take.qty,
            unitPriceUsdCents: dto.unitPriceUsdCents,
            costUsdCents: batch.costUsdCents,
            soldAt: dto.soldAt ?? today(),
            note: dto.note?.trim() || null,
          }),
        );
      }
      const result = await manager.save(rows);
      await this.syncStock(manager, productId);
      return result;
    });
    return saved.map((s) => this.toSaleView(s));
  }

  private async checkReservation(
    reservationId: string,
    productId: string,
  ): Promise<void> {
    const reservation = await this.reservations.findOne({
      where: { id: reservationId },
    });
    if (!reservation || reservation.productId !== productId) {
      throw new BadRequestException('Бронь не относится к этому товару.');
    }
    if (reservation.status !== 'completed') {
      throw new BadRequestException('Сначала отметьте бронь как выданную.');
    }
    const already = await this.sales.count({ where: { reservationId } });
    if (already > 0) {
      throw new BadRequestException('Продажа по этой брони уже записана.');
    }
  }

  // Undo a mistaken sale: the units go back to the batch they came from.
  async removeSale(id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const sale = await manager.findOne(Sale, { where: { id } });
      if (!sale) throw new NotFoundException('Продажа не найдена');
      if (sale.batchId) {
        await manager.query(
          `UPDATE stock_batches SET qty_left = LEAST(qty_left + $2, qty_in) WHERE id = $1`,
          [sale.batchId, sale.qty],
        );
      }
      await manager.delete(Sale, id);
      if (sale.productId) await this.syncStock(manager, sale.productId);
    });
  }

  private toSaleView(sale: Sale): SaleView {
    return {
      ...sale,
      profitUsdCents: sale.qty * (sale.unitPriceUsdCents - sale.costUsdCents),
    };
  }

  private monthRange(month?: string): {
    month: string;
    from: string;
    to: string;
  } {
    const m = month ?? today().slice(0, 7);
    const from = `${m}-01`;
    return { month: m, from, to: addMonths(from, 1) };
  }

  async listSales(month?: string): Promise<SaleView[]> {
    const { from, to } = this.monthRange(month);
    const rows = await this.sales
      .createQueryBuilder('s')
      .where('s.sold_at >= :from AND s.sold_at < :to', { from, to })
      .orderBy('s.sold_at', 'DESC')
      .addOrderBy('s.created_at', 'DESC')
      .getMany();
    return rows.map((s) => this.toSaleView(s));
  }

  // ---- price ----

  // Put the current batch's suggested price on the storefront.
  async applySuggested(productId: string): Promise<InventoryItem> {
    await this.ownProduct(productId);
    const item = await this.item(productId);
    if (!item.current) {
      throw new BadRequestException(
        'Товара нет на складе — цену не от чего считать.',
      );
    }
    await this.products.update(productId, {
      priceUsdCents: item.current.suggestedUsdCents,
    });
    return this.item(productId);
  }

  // ---- money ----

  async summary(month?: string): Promise<MoneySummary> {
    const range = this.monthRange(month);
    const [stock] = await this.dataSource.query<{ v: string }[]>(
      `SELECT COALESCE(SUM(b.qty_left * b.cost_usd_cents), 0) AS v
       FROM stock_batches b JOIN products p ON p.id = b.product_id
       WHERE p.kind = 'own'`,
    );
    const [sold] = await this.dataSource.query<
      { revenue: string; cost: string; units: string }[]
    >(
      `SELECT COALESCE(SUM(qty * unit_price_usd_cents), 0) AS revenue,
              COALESCE(SUM(qty * cost_usd_cents), 0) AS cost,
              COALESCE(SUM(qty), 0) AS units
       FROM sales WHERE sold_at >= $1 AND sold_at < $2`,
      [range.from, range.to],
    );
    const { cashUsdCents } = await this.settings.get();
    const stockValue = Number(stock.v);
    const revenue = Number(sold.revenue);
    const cost = Number(sold.cost);
    return {
      month: range.month,
      stockValueUsdCents: stockValue,
      cashUsdCents,
      capitalUsdCents: stockValue + cashUsdCents,
      revenueUsdCents: revenue,
      costUsdCents: cost,
      profitUsdCents: revenue - cost,
      unitsSold: Number(sold.units),
    };
  }

  async setCash(cashUsdCents: number): Promise<MoneySummary> {
    await this.settings.setCash(cashUsdCents);
    return this.summary();
  }

  // For the reservations list: was a sale recorded for each picked-up
  // reservation of an own product, and if not, what to pre-fill — its
  // quantity and its quoted price back in dollars.
  async reservationSales(
    reservations: Reservation[],
  ): Promise<Map<string, ReservationSale>> {
    const result = new Map<string, ReservationSale>();
    const done = reservations.filter(
      (r) => r.status === 'completed' && r.productId,
    );
    if (done.length === 0) return result;
    const productIds = [...new Set(done.map((r) => r.productId as string))];
    const [own, recorded] = await Promise.all([
      this.products
        .createQueryBuilder('p')
        .select('p.id', 'id')
        .where('p.id IN (:...productIds)', { productIds })
        .andWhere("p.kind = 'own'")
        .getRawMany<{ id: string }>(),
      this.sales
        .createQueryBuilder('s')
        .select('DISTINCT s.reservation_id', 'id')
        .where('s.reservation_id IN (:...ids)', { ids: done.map((r) => r.id) })
        .getRawMany<{ id: string }>(),
    ]);
    const ownIds = new Set(own.map((r) => r.id));
    const recordedIds = new Set(recorded.map((r) => r.id));
    for (const r of done) {
      if (!ownIds.has(r.productId as string)) continue;
      const saleRecorded = recordedIds.has(r.id);
      result.set(r.id, {
        saleRecorded,
        saleDraft: saleRecorded
          ? null
          : {
              qty: r.quantity,
              unitPriceUsdCents: toUsdCents(r.unitPrice, r.usdRateX100 ?? 1000),
            },
      });
    }
    return result;
  }
}
