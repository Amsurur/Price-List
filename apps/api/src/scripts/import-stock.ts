import { readFileSync } from 'fs';
import { EntityManager } from 'typeorm';
import { dataSource } from '../data-source';
import {
  currentStep,
  fifoOrder,
  normalizeSteps,
  suggestedPriceUsdCents,
  today,
} from '../common/markup';
import { Product } from '../entities/product.entity';
import { ShopSettings } from '../entities/shop-settings.entity';
import { StockBatch } from '../entities/stock-batch.entity';

// One-off: load own stock (deliveries) from a JSON file — e.g. the rows of the
// owner's Excel purchase sheet — as "own" products with batches
// (documents/13-inventory-markup.md).
//
//   npm run db:import-stock -- stock.json            # dry run: prints the plan
//   npm run db:import-stock -- stock.json --apply    # writes it
//   (production image: node dist/scripts/import-stock.js stock.json --apply)
//
// File: [{ "receivedAt": "2026-12-01", "category": "Ноутбук Б/у",
//          "name": "DELL 7320 …", "qty": 2, "costUsd": 215,
//          "markupSteps": [50, 30, 20, 10] }, …]   (markupSteps optional)
//
// Rows with the same name become one product with several batches.
// - New product → created as "own", HIDDEN (no photos yet), storefront price
//   set to the oldest batch's suggested price. Turn it on in the admin.
// - Existing "own" product → only batches it doesn't already have are added
//   (same day + qty + cost = already there), so re-running is safe. Its price
//   is left alone.
// - Existing "market" product with that name → skipped; switch it to "Свой"
//   in the admin first if it's the same item.

interface Row {
  receivedAt: string;
  category: string | null;
  name: string;
  qty: number;
  costUsdCents: number;
  markupSteps: number[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function parseRows(raw: unknown): Row[] {
  if (!Array.isArray(raw)) {
    throw new Error('Файл должен содержать массив строк.');
  }
  return raw.map((item: unknown, i) => {
    const r = (item ?? {}) as Record<string, unknown>;
    const where = `строка ${i + 1}`;
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    const receivedAt = typeof r.receivedAt === 'string' ? r.receivedAt : '';
    const qty = Number(r.qty);
    const cost = Number(r.costUsd);
    if (!name) throw new Error(`${where}: нет названия.`);
    if (!DAY.test(receivedAt)) {
      throw new Error(`${where}: дата не в формате ГГГГ-ММ-ДД.`);
    }
    if (!Number.isInteger(qty) || qty < 1) {
      throw new Error(`${where}: количество должно быть целым от 1.`);
    }
    if (!Number.isFinite(cost) || cost < 0) {
      throw new Error(`${where}: неверная закупка.`);
    }
    const steps = Array.isArray(r.markupSteps)
      ? r.markupSteps.map((s) => Number(s))
      : [];
    return {
      receivedAt,
      category:
        typeof r.category === 'string' && r.category.trim()
          ? r.category.trim()
          : null,
      name,
      qty,
      costUsdCents: Math.round(cost * 100),
      markupSteps: normalizeSteps(steps),
    };
  });
}

function usd(cents: number): string {
  return `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
}

async function syncStock(
  manager: EntityManager,
  productId: string,
): Promise<void> {
  await manager.query(
    `UPDATE products SET stock = (
       SELECT COALESCE(SUM(qty_left), 0) FROM stock_batches WHERE product_id = $1
     ) WHERE id = $1`,
    [productId],
  );
}

async function importGroup(
  manager: EntityManager,
  rows: Row[],
  studentDiscount: number,
  apply: boolean,
): Promise<string> {
  const name = rows[0].name;
  const existing = await manager
    .createQueryBuilder(Product, 'p')
    .where('LOWER(p.name) = LOWER(:name)', { name })
    .getOne();

  if (existing && existing.kind !== 'own') {
    return `ПРОПУСК   ${name} — есть товар «с рынка» с таким названием. Сделайте его «Свой» в админке и запустите снова.`;
  }

  let toAdd = rows;
  if (existing) {
    const have = await manager.find(StockBatch, {
      where: { productId: existing.id },
    });
    toAdd = rows.filter(
      (r) =>
        !have.some(
          (b) =>
            b.receivedAt === r.receivedAt &&
            b.qtyIn === r.qty &&
            b.costUsdCents === r.costUsdCents,
        ),
    );
    if (toAdd.length === 0) {
      return `ЕСТЬ      ${name} — все партии уже загружены.`;
    }
  }

  const batchText = toAdd
    .map((r) => `${r.receivedAt} ${r.qty} шт. по ${usd(r.costUsdCents)}`)
    .join('; ');
  if (!apply) {
    return `${existing ? 'ДОБАВИТЬ ' : 'СОЗДАТЬ  '} ${name} — ${batchText}`;
  }

  let product = existing;
  if (!product) {
    const max = await manager
      .createQueryBuilder(Product, 'p')
      .select('MAX(p.sort_order)', 'max')
      .getRawOne<{ max: string | null }>();
    const maxOrder = max?.max == null ? -1 : Number(max.max);
    product = await manager.save(
      manager.create(Product, {
        name,
        category: rows[0].category,
        kind: 'own',
        markupSteps: rows[0].markupSteps,
        priceUsdCents: 0,
        salePercent: 0,
        stock: 0,
        active: false,
        sortOrder: maxOrder + 1,
      }),
    );
  }
  for (const r of toAdd) {
    await manager.save(
      manager.create(StockBatch, {
        productId: product.id,
        receivedAt: r.receivedAt,
        qtyIn: r.qty,
        qtyLeft: r.qty,
        costUsdCents: r.costUsdCents,
        markupSteps: r.markupSteps,
      }),
    );
  }
  await syncStock(manager, product.id);

  if (existing) return `ДОБАВЛЕНО ${name} — ${batchText}`;

  // A new product starts at the price its oldest batch suggests today.
  const batches = await manager.find(StockBatch, {
    where: { productId: product.id },
  });
  const oldest = fifoOrder(batches).find((b) => b.qtyLeft > 0);
  if (!oldest) return `СОЗДАН    ${name} — ${batchText}`;
  const step = currentStep(oldest, today());
  const price = suggestedPriceUsdCents(
    oldest.costUsdCents,
    step.percent,
    studentDiscount,
  );
  await manager.update(Product, product.id, { priceUsdCents: price });
  return `СОЗДАН    ${name} — ${batchText} → на витрине ${usd(price)} (скрыт)`;
}

async function run() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  const apply = args.includes('--apply');
  if (!file) {
    console.error(
      'Укажите файл: npm run db:import-stock -- stock.json [--apply]',
    );
    process.exit(1);
  }
  const rows = parseRows(JSON.parse(readFileSync(file, 'utf8')) as unknown);

  // Same name (any case) → one product, batches in file order.
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = r.name.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  await dataSource.initialize();
  try {
    const settings = await dataSource
      .getRepository(ShopSettings)
      .findOne({ where: { id: 1 } });
    const studentDiscount = settings?.studentDiscount ?? 10;
    console.log(
      `${apply ? 'Загрузка' : 'Проверка (ничего не пишется — добавьте --apply)'}: ` +
        `${rows.length} строк, ${groups.size} товаров. Студ. скидка ${studentDiscount}%.\n`,
    );
    // One transaction: either the whole file goes in or nothing does.
    const lines = await dataSource.transaction(async (manager) => {
      const out: string[] = [];
      for (const group of groups.values()) {
        out.push(await importGroup(manager, group, studentDiscount, apply));
      }
      return out;
    });
    lines.forEach((l) => console.log(l));
    if (apply) {
      console.log(
        '\nГотово. Новые товары скрыты — добавьте фото и включите «Активен» в админке.',
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

run().catch((err: unknown) => {
  console.error('Импорт не удался:', err instanceof Error ? err.message : err);
  process.exit(1);
});
