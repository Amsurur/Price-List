"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { formatDay } from "@/lib/format";
import { formatUsd } from "@/lib/usd";
import type { InventoryItem, StockBatch } from "@/lib/types";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const th = "px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap text-ink-soft";
const td = "border-t border-line px-3 py-2.5 align-top";
// Pinned name column (needs its own background so scrolled cells pass under).
const stickyName = "sticky left-0 z-10 min-w-44 max-w-56 shadow-[1px_0_0_var(--color-line)]";

// '2027-01-01' → '01.01.27' — short enough for a table cell.
function shortDay(day: string): string {
  const [y, m, d] = day.split("-");
  return `${d}.${m}.${y.slice(2)}`;
}

// (No opacity on rows for hidden products: it would give each <tr> its own
// stacking context and later rows would paint over the pinned name cell.)
//
// The Excel view of own stock: one row per batch still on the shelf, the
// markup ladder spread across columns (price + the day each step starts),
// and a total at the bottom. Prices come from the API — nothing is
// recomputed here.
export function StockTable({
  items,
  onSell,
  onDrop,
}: {
  items: InventoryItem[];
  onSell: (item: InventoryItem) => void;
  onDrop: (item: InventoryItem) => Promise<void>;
}) {
  // Like the Excel sheet: in order of arrival (oldest batch on the shelf
  // first); products with nothing left go last.
  const rows = items
    .map((item) => ({ item, batches: item.batches.filter((b) => b.qtyLeft > 0) }))
    .sort((a, b) => {
      const da = a.batches[0]?.receivedAt ?? "9999";
      const db = b.batches[0]?.receivedAt ?? "9999";
      return da.localeCompare(db) || a.item.name.localeCompare(b.item.name, "ru");
    });
  const stepColumns = Math.min(
    6,
    Math.max(4, ...rows.flatMap((r) => r.batches.map((b) => b.ladder.length))),
  );
  const totalUnits = items.reduce((n, i) => n + i.stock, 0);
  const totalValue = items.reduce((n, i) => n + i.stockValueUsdCents, 0);
  // № + Категория + Наименование + Дата + Кол-во + Закупка + steps + В товаре + На витрине + actions
  const columnCount = 6 + stepColumns + 3;

  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[1080px] border-collapse text-sm tabular">
        <caption className="sr-only">
          Склад: партии своих товаров, наценка по месяцам и предложенные цены
        </caption>
        <thead className="bg-sunken">
          <tr>
            <th scope="col" className={th}>№</th>
            <th scope="col" className={th}>Категория</th>
            <th scope="col" className={`${th} ${stickyName} bg-sunken`}>Наименование</th>
            <th scope="col" className={th}>Дата</th>
            <th scope="col" className={`${th} text-right`}>Кол-во</th>
            <th scope="col" className={`${th} text-right`}>Закупка</th>
            {Array.from({ length: stepColumns }, (_, i) => (
              <th key={i} scope="col" className={th}>
                {i + 1}-й месяц
              </th>
            ))}
            <th scope="col" className={`${th} text-right`}>В товаре</th>
            <th scope="col" className={th}>На витрине</th>
            <th scope="col" className={th}>
              <span className="sr-only">Действия</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, batches }, n) => {
            const span = Math.max(1, batches.length);
            const shared = (
              <ProductCells
                item={item}
                index={n + 1}
                span={span}
              />
            );
            const tail = <PriceCells item={item} span={span} onSell={onSell} onDrop={onDrop} />;
            if (batches.length === 0) {
              return (
                <tr key={item.id}>
                  {shared}
                  <td className={`${td} text-muted`} colSpan={4 + stepColumns}>
                    Нет на складе — добавьте поступление в карточке товара
                  </td>
                  <td className={`${td} text-right text-muted`}>—</td>
                  {tail}
                </tr>
              );
            }
            return (
              <Fragment key={item.id}>
                {batches.map((batch, b) => (
                  <tr key={batch.id}>
                    {b === 0 && shared}
                    <BatchCells
                      batch={batch}
                      isCurrent={item.current?.id === batch.id}
                      stepColumns={stepColumns}
                    />
                    {b === 0 && tail}
                  </tr>
                ))}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot className="bg-sunken font-semibold text-ink">
          <tr>
            <td className={`${td} text-right`} colSpan={4}>
              Итого
            </td>
            <td className={`${td} text-right`}>{totalUnits} шт.</td>
            <td className={td} colSpan={1 + stepColumns} />
            <td className={`${td} text-right`}>{formatUsd(totalValue)}</td>
            <td className={td} colSpan={columnCount - (6 + stepColumns + 1)} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// №, Категория, Наименование — once per product. The name stays pinned on
// the left while the ladder columns scroll sideways.
function ProductCells({ item, index, span }: { item: InventoryItem; index: number; span: number }) {
  return (
    <>
      <td className={`${td} text-muted`} rowSpan={span}>
        {index}
      </td>
      <td className={`${td} text-ink-soft`} rowSpan={span}>
        {item.category ?? "—"}
      </td>
      <th scope="row" className={`${td} ${stickyName} bg-surface text-left font-medium`} rowSpan={span}>
        <Link
          href={`/admin/products/${item.id}/edit#batches`}
          className={`text-ink hover:text-brand-strong hover:underline ${focusRing}`}
        >
          {item.name}
        </Link>
        {!item.active && <span className="block text-xs font-normal text-muted">скрыт в магазине</span>}
      </th>
    </>
  );
}

// One batch: arrival day, quantity, cost, the ladder across months, and its
// stock value.
function BatchCells({
  batch,
  isCurrent,
  stepColumns,
}: {
  batch: StockBatch;
  isCurrent: boolean;
  stepColumns: number;
}) {
  return (
    <>
      <td className={`${td} whitespace-nowrap text-ink-soft`}>{formatDay(batch.receivedAt)}</td>
      <td className={`${td} text-right whitespace-nowrap`}>
        {batch.qtyLeft}
        {batch.qtyLeft !== batch.qtyIn && <span className="text-muted"> из {batch.qtyIn}</span>}
      </td>
      <td className={`${td} text-right font-medium text-ink`}>{formatUsd(batch.costUsdCents)}</td>
      {Array.from({ length: stepColumns }, (_, i) => {
        const step = batch.ladder[i];
        if (!step) return <td key={i} className={td} />;
        const now = step.index === batch.step.index;
        const past = step.index < batch.step.index;
        return (
          <td
            key={i}
            className={`${td} whitespace-nowrap ${
              now ? (isCurrent ? "bg-brand-tint" : "bg-brand-tint/40") : ""
            } ${past ? "text-muted" : "text-ink"}`}
          >
            <span className={`block text-xs ${now ? "font-semibold text-brand-strong" : "text-muted"}`}>
              +{step.percent}%{now && " · сейчас"}
            </span>
            <span className={`font-medium ${past ? "line-through decoration-muted/60" : ""}`}>
              {formatUsd(step.suggestedUsdCents)}
            </span>
            <span className="block text-xs text-muted">с {shortDay(step.startsOn)}</span>
          </td>
        );
      })}
      <td className={`${td} text-right font-medium text-ink`}>
        {formatUsd(batch.qtyLeft * batch.costUsdCents)}
      </td>
    </>
  );
}

// Storefront price and the two actions — once per product.
function PriceCells({
  item,
  span,
  onSell,
  onDrop,
}: {
  item: InventoryItem;
  span: number;
  onSell: (item: InventoryItem) => void;
  onDrop: (item: InventoryItem) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <td className={`${td} whitespace-nowrap ${item.needsDrop ? "bg-warn-tint" : ""}`} rowSpan={span}>
        <span className="font-semibold text-ink">{formatUsd(item.priceUsdCents)}</span>
        {item.needsDrop && <span className="block text-xs font-semibold text-ink">пора снизить</span>}
      </td>
      <td className={td} rowSpan={span}>
        <div className="flex flex-col gap-1.5">
          {item.needsDrop && item.current && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onDrop(item);
                } finally {
                  setBusy(false);
                }
              }}
              className={`rounded-full border border-warn/60 bg-warn-tint px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-ink hover:border-warn disabled:opacity-60 ${focusRing}`}
            >
              {busy ? "…" : `Снизить до ${formatUsd(item.current.suggestedUsdCents)}`}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSell(item)}
            disabled={item.stock === 0}
            className={`rounded-full bg-save px-3 py-1.5 text-xs font-semibold text-white hover:bg-save-strong disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
          >
            Продал
          </button>
        </div>
      </td>
    </>
  );
}
