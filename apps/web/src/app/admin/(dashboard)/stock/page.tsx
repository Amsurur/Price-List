"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { applySuggestedPrice, imageSrc, listInventory } from "@/lib/api";
import { formatDay } from "@/lib/format";
import { formatUsd } from "@/lib/usd";
import type { InventoryItem } from "@/lib/types";
import { RecordSaleDialog } from "@/components/admin/record-sale-dialog";
import { StockTable } from "@/components/admin/stock-table";
import { BoxIcon, GridIcon, ListIcon } from "@/components/ui/icons";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; items: InventoryItem[] };

type Filter = "all" | "drop" | "empty";
type View = "cards" | "table";

// The chosen view is a per-browser convenience; storage may be unavailable.
const VIEW_KEY = "admin-stock-view";
function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "table" ? "table" : "cards";
  } catch {
    return "cards";
  }
}

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "drop", label: "Пора снизить" },
  { value: "empty", label: "Нет на складе" },
];

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

// Own stock at a glance — what the Excel sheet did: batches, purchase cost,
// the current markup step and when it drops, the suggested storefront price.
export default function StockPage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [selling, setSelling] = useState<InventoryItem | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);
  // Admin pages render only after the client-side session check, so reading
  // storage here never mismatches a server render.
  const [view, setViewState] = useState<View>(readView);
  function setView(next: View) {
    setViewState(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // not saved — fine
    }
  }

  // Returns the next state rather than setting it, so the effect below can
  // apply it asynchronously.
  async function fetchState(): Promise<State> {
    try {
      return { kind: "ready", items: await listInventory() };
    } catch (err) {
      return { kind: "error", message: err instanceof Error ? err.message : "Не удалось загрузить склад" };
    }
  }
  function load() {
    void fetchState().then(setState);
  }

  useEffect(() => {
    void fetchState().then(setState);
  }, []);

  const items = useMemo(() => (state.kind === "ready" ? state.items : []), [state]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter(
      (i) =>
        (filter === "all" || (filter === "drop" ? i.needsDrop : i.stock === 0)) &&
        (!term || i.name.toLowerCase().includes(term) || (i.category ?? "").toLowerCase().includes(term)),
    );
  }, [items, filter, search]);

  const totals = useMemo(
    () => ({
      units: items.reduce((n, i) => n + i.stock, 0),
      value: items.reduce((n, i) => n + i.stockValueUsdCents, 0),
      drop: items.filter((i) => i.needsDrop).length,
    }),
    [items],
  );

  function replace(updated: InventoryItem) {
    setState((s) =>
      s.kind === "ready" ? { kind: "ready", items: s.items.map((i) => (i.id === updated.id ? updated : i)) } : s,
    );
  }

  const closeSale = useCallback(() => setSelling(null), []);

  async function dropPrice(item: InventoryItem) {
    setDropError(null);
    try {
      replace(await applySuggestedPrice(item.id));
    } catch (err) {
      setDropError(err instanceof Error ? err.message : "Не удалось изменить цену");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Склад</h1>
          <p className="mt-1 text-sm text-muted">
            Свои товары: партии, закупка, наценка по месяцам. Цену снижаете вы — подсказка рядом.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div role="group" aria-label="Вид" className="flex rounded-full border border-line bg-surface p-1">
            <ViewButton active={view === "cards"} onClick={() => setView("cards")} label="Карточки">
              <GridIcon className="h-4 w-4" />
            </ViewButton>
            <ViewButton active={view === "table"} onClick={() => setView("table")} label="Таблица">
              <ListIcon className="h-4 w-4" />
            </ViewButton>
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Товар или категория"
            aria-label="Поиск по складу"
            className="h-11 w-full rounded-full border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-brand sm:w-72"
          />
        </div>
      </div>

      {flash && (
        <p role="status" className="mt-4 rounded-[10px] border border-save/30 bg-save-tint px-3 py-2 text-sm text-save-strong">
          {flash}
        </p>
      )}

      {dropError && (
        <p role="alert" className="mt-4 rounded-[10px] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {dropError}
        </p>
      )}

      {state.kind === "ready" && items.length > 0 && (
        <div className="mt-5 grid grid-cols-3 gap-3">
          <Stat label="На складе" value={`${totals.units} шт.`} />
          <Stat label="Деньги в товаре" value={formatUsd(totals.value)} />
          <Stat label="Пора снизить" value={String(totals.drop)} tone={totals.drop > 0 ? "warn" : undefined} />
        </div>
      )}

      {state.kind === "ready" && items.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              aria-pressed={filter === f.value}
              className={`h-9 rounded-full border px-4 text-sm font-medium transition-colors ${focusRing} ${
                filter === f.value ? "border-ink bg-ink text-surface" : "border-line bg-surface text-ink-soft hover:text-ink"
              }`}
            >
              {f.label}
              {f.value === "drop" && totals.drop > 0 ? ` · ${totals.drop}` : ""}
            </button>
          ))}
        </div>
      )}

      <div className="mt-5">
        {state.kind === "loading" && (
          <ul className="flex flex-col gap-3" aria-label="Загрузка склада">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-24 animate-pulse rounded-2xl border border-line bg-surface" />
            ))}
          </ul>
        )}

        {state.kind === "error" && (
          <div className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-6 text-center">
            <p className="text-sm text-danger">{state.message}</p>
            <button
              type="button"
              onClick={() => {
                setState({ kind: "loading" });
                load();
              }}
              className={`mt-3 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-bg ${focusRing}`}
            >
              Повторить
            </button>
          </div>
        )}

        {state.kind === "ready" && items.length === 0 && (
          <div className="rounded-3xl border border-line bg-surface px-4 py-12 text-center">
            <BoxIcon className="mx-auto h-8 w-8 text-muted" />
            <p className="mt-3 text-sm text-ink">Своих товаров пока нет.</p>
            <p className="mt-1 text-sm text-muted">
              Откройте товар, выберите «Свой товар» и добавьте поступление.
            </p>
            <Link
              href="/admin/products"
              className={`mt-4 inline-block rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-strong ${focusRing}`}
            >
              К товарам
            </Link>
          </div>
        )}

        {state.kind === "ready" && items.length > 0 && visible.length === 0 && (
          <p className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-muted">
            Ничего не найдено по заданным фильтрам.
          </p>
        )}

        {visible.length > 0 && view === "table" && (
          <StockTable
            items={visible}
            onDrop={dropPrice}
            onSell={(item) => {
              setFlash(null);
              setSelling(item);
            }}
          />
        )}

        {visible.length > 0 && view === "cards" && (
          <ul className="flex flex-col gap-3">
            {visible.map((item) => (
              <StockRow
                key={item.id}
                item={item}
                onChanged={replace}
                onSell={() => {
                  setFlash(null);
                  setSelling(item);
                }}
              />
            ))}
          </ul>
        )}
      </div>

      {selling && (
        <RecordSaleDialog
          productId={selling.id}
          productName={selling.name}
          onClose={closeSale}
          onDone={(sales) => {
            const units = sales.reduce((n, s) => n + s.qty, 0);
            const profit = sales.reduce((n, s) => n + s.profitUsdCents, 0);
            setFlash(`Продажа записана: ${selling.name}, ${units} шт., прибыль ${formatUsd(profit)}.`);
            setSelling(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <div className={`rounded-2xl border p-3 ${tone === "warn" ? "border-warn/40 bg-warn-tint" : "border-line bg-surface"}`}>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 font-display text-lg font-bold text-ink tabular sm:text-xl">{value}</p>
    </div>
  );
}

// One own product: storefront price vs the current batch's suggestion, and
// the two actions the owner takes most — drop the price, record a sale.
function StockRow({
  item,
  onChanged,
  onSell,
}: {
  item: InventoryItem;
  onChanged: (item: InventoryItem) => void;
  onSell: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = item.current;
  const cover = imageSrc(item.image);
  const batchesLeft = item.batches.filter((b) => b.qtyLeft > 0);

  async function dropPrice() {
    setBusy(true);
    setError(null);
    try {
      onChanged(await applySuggestedPrice(item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось изменить цену");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li
      className={`rounded-2xl border bg-surface p-4 ${item.needsDrop ? "border-warn/50" : "border-line"} ${
        item.active ? "" : "opacity-70"
      }`}
    >
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-tint">
            {cover ? (
              <Image src={cover} alt="" width={56} height={56} unoptimized className="h-full w-full object-cover" />
            ) : (
              <BoxIcon className="h-6 w-6 text-brand-strong" />
            )}
          </div>
          <div className="min-w-0">
            <Link
              href={`/admin/products/${item.id}/edit#batches`}
              className={`line-clamp-2 font-semibold text-ink hover:text-brand-strong hover:underline ${focusRing}`}
            >
              {item.name}
            </Link>
            <p className="text-xs text-muted">
              {item.category ?? "Без категории"}
              {!item.active && " · скрыт в магазине"}
            </p>
            <p className="mt-1 text-sm text-ink-soft tabular">
              {item.stock > 0 ? (
                <>
                  {item.stock} шт. · партий: {batchesLeft.length}
                  {batchesLeft.length > 0 && ` · старая от ${formatDay(batchesLeft[0].receivedAt)}`}
                </>
              ) : (
                <span className="text-danger">Нет на складе</span>
              )}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-3 text-sm xl:w-[380px] xl:shrink-0">
          <div>
            <dt className="text-xs text-muted">Закупка</dt>
            <dd className="font-medium text-ink tabular">{current ? formatUsd(current.costUsdCents) : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Ступень</dt>
            <dd className="font-medium text-ink tabular">
              {current ? `+${current.step.percent}%` : "—"}
              {current?.nextDeadline && (
                <span className="block text-xs font-normal text-muted">до {formatDay(current.nextDeadline)}</span>
              )}
              {current && !current.nextDeadline && (
                <span className="block text-xs font-normal text-muted">последняя</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">На витрине</dt>
            <dd className="font-medium text-ink tabular">
              {formatUsd(item.priceUsdCents)}
              {current && (
                <span className={`block text-xs ${item.needsDrop ? "font-semibold text-ink" : "font-normal text-muted"}`}>
                  предложено {formatUsd(current.suggestedUsdCents)}
                </span>
              )}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-2 xl:w-[210px] xl:shrink-0 xl:justify-end">
          {item.needsDrop && current && (
            <button
              type="button"
              onClick={dropPrice}
              disabled={busy}
              className={`min-h-10 flex-1 rounded-full border border-warn/60 py-2 leading-tight bg-warn-tint px-3 text-sm font-semibold text-ink hover:border-warn disabled:opacity-60 sm:flex-none ${focusRing}`}
            >
              {busy ? "…" : `Снизить до ${formatUsd(current.suggestedUsdCents)}`}
            </button>
          )}
          <button
            type="button"
            onClick={onSell}
            disabled={item.stock === 0}
            className={`h-10 flex-1 rounded-full bg-save px-4 text-sm font-semibold text-white hover:bg-save-strong disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none ${focusRing}`}
          >
            Продал
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

function ViewButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors ${focusRing} ${
        active ? "bg-ink text-surface" : "text-ink-soft hover:text-ink"
      }`}
    >
      {children}
      {label}
    </button>
  );
}
