import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import {
  Product,
  ProductColor,
  ProductConfig,
} from '../entities/product.entity';
import { ProductImage } from '../entities/product-image.entity';
import {
  PricingCode,
  stockLabel,
  toSomoni,
  VariantPrice,
  variantPrice,
  variantPrices,
} from '../common/pricing';
import { SettingsService } from '../settings/settings.service';
import { StudentCodesService } from '../student-codes/student-codes.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

// Pulls the DB image id out of a stored `/api/products/images/<id>` URL —
// used to clean up ProductImage rows once nothing on the product points at
// them anymore, so deleting/replacing a photo doesn't leak blobs forever.
const IMAGE_URL_ID = /\/products\/images\/([0-9a-f-]{36})$/i;

// What the API returns: the stored product plus the computed pricing/stock
// fields, so the web never re-implements the discount maths.
// The markup ladder is the shop's internal pricing policy, so it never goes
// out on the public product endpoints (admin reads it from /inventory).
export interface ProductView extends Omit<Product, 'markupSteps'> {
  // Each option's extra converted to somoni, for the storefront's "+120c".
  colors: (ProductColor & { extraSomoni: number })[];
  configs: (ProductConfig & { extraSomoni: number })[];
  // Regular somoni price of the default pick (first colour + first config).
  listPrice: number;
  memberPrice: number;
  saving: number;
  stockLabel: string | null;
  // Units reserved (not cancelled) in the last 90 days.
  popularity: number;
  // The price of every colour × configuration pick (one row when the product
  // has no options). listPrice/memberPrice/saving above match the first row.
  variants: VariantPrice[];
}

// One row's outcome from a bulk upload — created rows carry the saved
// product, error rows carry a reason so the admin can fix and retry just
// that row without re-submitting the whole batch.
export interface BulkCreateResultItem {
  index: number;
  status: 'created' | 'error';
  product?: ProductView;
  error?: string;
}

export interface FindProductsQuery {
  search?: string;
  tag?: string;
  active?: boolean;
  // A validated student code, to price the listing with that student's
  // extra discount stacked on top of each product's own discount.
  code?: string;
}

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(ProductImage)
    private readonly productImages: Repository<ProductImage>,
    private readonly studentCodes: StudentCodesService,
    private readonly settings: SettingsService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // New rows land after the current last item instead of colliding at 0.
  private async nextSortOrder(): Promise<number> {
    const row = await this.products
      .createQueryBuilder('p')
      .select('MAX(p.sort_order)', 'max')
      .getRawOne<{ max: string | null }>();
    const max = row?.max;
    return (max === null || max === undefined ? -1 : Number(max)) + 1;
  }

  private imageIdsOf(product: Product): string[] {
    const urls = [
      ...product.images,
      ...(product.imageUrl ? [product.imageUrl] : []),
    ];
    return urls
      .map((url) => IMAGE_URL_ID.exec(url)?.[1])
      .filter((id): id is string => Boolean(id));
  }

  // With no code, this reflects each product's sale for everyone. A valid
  // code swaps in the shop-wide student discount when it is bigger (see
  // pricing.ts) — never both added together.
  private toView(
    product: Product,
    rateX100: number,
    code: PricingCode | null = null,
    popularity = 0,
  ): ProductView {
    const variants = variantPrices(product, code, rateX100);
    const fallback = variantPrice(product, null, null, code, rateX100);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { markupSteps, ...publicFields } = product;
    return {
      ...publicFields,
      colors: product.colors.map((c) => ({
        ...c,
        extraSomoni: toSomoni(c.extraPrice, rateX100),
      })),
      configs: product.configs.map((c) => ({
        ...c,
        extraSomoni: toSomoni(c.extraPrice, rateX100),
      })),
      // Derived live so correctness never depends on the backfill script's
      // timing: falls back to the legacy single imageUrl until images is
      // populated (see backfill-product-images.ts).
      images:
        product.images.length > 0
          ? product.images
          : product.imageUrl
            ? [product.imageUrl]
            : [],
      // The headline price is the default pick: first colour + first config.
      listPrice: (variants[0] ?? fallback).price,
      memberPrice: (variants[0] ?? fallback).memberPrice,
      saving: (variants[0] ?? fallback).saving,
      stockLabel: stockLabel(product.stock),
      popularity,
      variants,
    };
  }

  async findAll(query: FindProductsQuery = {}): Promise<ProductView[]> {
    const qb = this.products
      .createQueryBuilder('p')
      .orderBy('p.sort_order', 'ASC')
      .addOrderBy('p.created_at', 'DESC');

    if (query.search) {
      const term = `%${query.search.toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(p.name) LIKE :term OR LOWER(p.description) LIKE :term OR LOWER(p.category) LIKE :term OR LOWER(p.brand) LIKE :term OR EXISTS (SELECT 1 FROM unnest(p.tags) AS t WHERE t LIKE :term))',
        { term },
      );
    }

    if (query.tag) {
      qb.andWhere(':tag = ANY(p.tags)', { tag: query.tag.toLowerCase() });
    }

    if (query.active !== undefined) {
      qb.andWhere('p.active = :active', { active: query.active });
    }

    const rows = await qb.getMany();
    const code = query.code
      ? await this.studentCodes.findActiveByCode(query.code)
      : null;
    const pricingCode = code ? await this.studentPricing() : null;
    const popular = await this.popularity();
    const rate = await this.rateX100();
    return rows.map((p) =>
      this.toView(p, rate, pricingCode, popular.get(p.id) ?? 0),
    );
  }

  // The pricing input for a verified student: the student discount from
  // Настройки. Shared with reservations so both price a code the same way.
  async studentPricing(): Promise<PricingCode> {
    const { studentDiscount } = await this.settings.get();
    return { studentDiscount };
  }

  // Somoni per dollar ×100, from Настройки.
  async rateX100(): Promise<number> {
    return (await this.settings.get()).usdRateX100;
  }

  async findOne(id: string): Promise<ProductView> {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Товар не найден');
    }
    return this.toView(product, await this.rateX100());
  }

  // An "own" product has no per-product sale (only the student discount) and
  // its stock is the total left in its batches — never typed in by hand.
  private async applyOwnRules(product: Product): Promise<void> {
    if (product.kind !== 'own') return;
    product.salePercent = 0;
    product.stock = product.id ? await this.batchStock(product.id) : 0;
  }

  private async batchStock(productId: string): Promise<number> {
    const rows = await this.dataSource.query<{ n: string }[]>(
      `SELECT COALESCE(SUM(qty_left), 0) AS n FROM stock_batches WHERE product_id = $1`,
      [productId],
    );
    return Number(rows[0]?.n ?? 0);
  }

  async create(dto: CreateProductDto): Promise<ProductView> {
    const sortOrder = await this.nextSortOrder();
    const product = this.products.create({ ...dto, sortOrder });
    await this.applyOwnRules(product);
    const saved = await this.products.save(product);
    return this.toView(saved, await this.rateX100());
  }

  // Bulk upload from the admin's spreadsheet/JSON review screen. Each row is
  // validated and saved independently — one bad row (bad price, missing
  // name) shouldn't block the rest of a 50-row batch, so this doesn't run
  // inside a transaction and never throws for a row-level problem.
  async bulkCreate(
    items: Record<string, unknown>[],
  ): Promise<BulkCreateResultItem[]> {
    const results: BulkCreateResultItem[] = [];
    for (const [index, raw] of items.entries()) {
      const dto = plainToInstance(CreateProductDto, raw);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        const reason = errors
          .flatMap((e) => Object.values(e.constraints ?? {}))
          .join('; ');
        results.push({
          index,
          status: 'error',
          error: reason || 'Неверные данные',
        });
        continue;
      }
      try {
        const product = await this.create(dto);
        results.push({ index, status: 'created', product });
      } catch {
        results.push({
          index,
          status: 'error',
          error: 'Не удалось сохранить товар',
        });
      }
    }
    return results;
  }

  // Admin drag-and-drop reorder. `ids` must be every product id, in the new
  // display order — unlike bulkCreate, a partial reorder would leave the
  // table in an inconsistent order, so this runs as one transaction and
  // rejects outright if the list doesn't match what's actually in the DB
  // (e.g. a second admin tab added a product mid-drag).
  async reorder(ids: string[]): Promise<void> {
    const total = await this.products.count();
    if (ids.length !== total) {
      throw new BadRequestException(
        'Список товаров устарел — обновите страницу',
      );
    }
    await this.dataSource.transaction(async (manager) => {
      const found = await manager
        .createQueryBuilder(Product, 'p')
        .where('p.id IN (:...ids)', { ids })
        .getCount();
      if (found !== ids.length) {
        throw new BadRequestException(
          'Список товаров устарел — обновите страницу',
        );
      }
      await Promise.all(
        ids.map((id, index) =>
          manager
            .createQueryBuilder()
            .update(Product)
            .set({ sortOrder: index })
            .where('id = :id', { id })
            .execute(),
        ),
      );
    });
  }

  async update(id: string, dto: UpdateProductDto): Promise<ProductView> {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Товар не найден');
    }
    const beforeIds = this.imageIdsOf(product);
    Object.assign(product, dto);
    await this.applyOwnRules(product);
    const saved = await this.products.save(product);
    const afterIds = new Set(this.imageIdsOf(saved));
    const removedIds = beforeIds.filter((imageId) => !afterIds.has(imageId));
    if (removedIds.length > 0) {
      await this.productImages.delete(removedIds);
    }
    return this.toView(saved, await this.rateX100());
  }

  async remove(id: string): Promise<void> {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Товар не найден');
    }
    const imageIds = this.imageIdsOf(product);
    await this.products.delete(id);
    if (imageIds.length > 0) {
      await this.productImages.delete(imageIds);
    }
  }

  // Atomic, floor-at-0 decrement on a reservation's contacted → completed
  // transition. A single UPDATE avoids a read-then-write race between two
  // reservations completing close together. "Own" products are skipped: their
  // stock moves only when a sale is recorded against their batches
  // (inventory module). Colour stock still moves here for both kinds.
  async decrementStock(
    id: string,
    qty: number,
    color: string | null = null,
  ): Promise<void> {
    if (color) await this.decrementColorStock(id, qty, color);
    await this.products
      .createQueryBuilder()
      .update(Product)
      .set({ stock: () => 'GREATEST(stock - :qty, 0)' })
      .where('id = :id', { id })
      .andWhere("kind <> 'own'")
      .setParameter('qty', qty)
      .execute();
  }

  // A colour with its own stock count loses `qty` too (floor 0). Colours
  // without a count share the product's stock and are left alone. One UPDATE
  // rewrites the jsonb array in place, so concurrent completions can't race.
  private async decrementColorStock(
    id: string,
    qty: number,
    color: string,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE products SET colors = (
         SELECT COALESCE(jsonb_agg(
           CASE
             WHEN c->>'name' = $2 AND jsonb_typeof(c->'stock') = 'number'
               THEN jsonb_set(c, '{stock}', to_jsonb(GREATEST((c->>'stock')::int - $3, 0)))
             ELSE c
           END
           ORDER BY ord), '[]'::jsonb)
         FROM jsonb_array_elements(colors) WITH ORDINALITY AS t(c, ord)
       ) WHERE id = $1`,
      [id, color, qty],
    );
  }

  // Reservations (not cancelled) per product over the last 90 days — drives
  // the storefront's "Хиты продаж" row.
  private async popularity(): Promise<Map<string, number>> {
    const rows = await this.dataSource.query<
      { product_id: string; n: string }[]
    >(
      `SELECT product_id, SUM(quantity) AS n FROM reservations
       WHERE product_id IS NOT NULL AND status <> 'cancelled'
         AND created_at > now() - interval '90 days'
       GROUP BY product_id`,
    );
    return new Map(rows.map((r) => [r.product_id, Number(r.n)]));
  }
}
