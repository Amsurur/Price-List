"use client";

import { useEffect, useState } from "react";
import { deleteSale, getMoneySummary, listSales, setCash } from "@/lib/api";
import { formatDay, todayDay } from "@/lib/format";
import { formatUsd } from "@/lib/usd";
import type { MoneySummary, Sale } from "@/lib/types";
import { UsdInput } from "@/components/admin/usd-input";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/ui/icons";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; summary: MoneySummary; sales: Sale[] };

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const inputClass =
  "w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[15px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";

// 'YYYY-MM' ± n months.
function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

// '2026-12' → 'Декабрь 2026'.
function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const name = new Date(y, m - 1, 1).toLocaleString("ru", { month: "long" });
  return `${name[0].toUpperCase()}${name.slice(1)} ${y}`;
}

async function fetchState(month: string): Promise<State> {
  try {
    const [summary, sales] = await Promise.all([getMoneySummary(month), listSales(month)]);
    return { kind: "ready", summary, sales };
  } catch (err) {
    return { kind: "error", message: err instanceof Error ? err.message : "Не удалось загрузить данные" };
  }
}

// What the Excel side columns and the "Реализ" sheet did: money in stock,
// cash, capital, and the month's sales with their profit.
export default function MoneyPage() {
  const thisMonth = todayDay().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    void fetchState(month).then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [month]);

  function goTo(next: string) {
    setState({ kind: "loading" });
    setMonth(next);
  }

  function reload() {
    void fetchState(month).then(setState);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Деньги</h1>
          <p className="mt-1 text-sm text-muted">
            Сколько денег в товаре и в кассе, и что продали за месяц. Суммы в долларах.
          </p>
        </div>
        <MonthPicker month={month} max={thisMonth} onChange={goTo} />
      </div>

      {state.kind === "loading" && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Загрузка">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-line bg-surface" />
          ))}
        </div>
      )}

      {state.kind === "error" && (
        <div className="mt-6 rounded-xl border border-danger/30 bg-danger/5 px-4 py-6 text-center">
          <p className="text-sm text-danger">{state.message}</p>
          <button
            type="button"
            onClick={() => {
              setState({ kind: "loading" });
              reload();
            }}
            className={`mt-3 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-bg ${focusRing}`}
          >
            Повторить
          </button>
        </div>
      )}

      {state.kind === "ready" && (
        <>
          <section aria-label="Капитал" className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Tile label="В товаре" value={formatUsd(state.summary.stockValueUsdCents)} hint="Остаток × закупка, сейчас" />
            <CashTile
              cents={state.summary.cashUsdCents}
              onSaved={(summary) => setState({ ...state, summary: { ...state.summary, ...pickCapital(summary) } })}
            />
            <Tile label="Капитал" value={formatUsd(state.summary.capitalUsdCents)} hint="Товар + наличные" strong wide />
          </section>

          <section aria-label={`Продажи за ${monthLabel(month)}`} className="mt-3 grid grid-cols-3 gap-3">
            <Tile label="Выручка" value={formatUsd(state.summary.revenueUsdCents)} small />
            <Tile
              label="Прибыль"
              value={formatUsd(state.summary.profitUsdCents)}
              tone={state.summary.profitUsdCents < 0 ? "danger" : "save"}
              small
            />
            <Tile label="Продано" value={`${state.summary.unitsSold} шт.`} small />
          </section>

          <SalesJournal month={month} sales={state.sales} onUndone={reload} />
        </>
      )}
    </div>
  );
}

// The capital fields don't depend on the month, so a cash save keeps the
// month's sales figures as they are.
function pickCapital(s: MoneySummary): Pick<MoneySummary, "cashUsdCents" | "capitalUsdCents" | "stockValueUsdCents"> {
  return { cashUsdCents: s.cashUsdCents, capitalUsdCents: s.capitalUsdCents, stockValueUsdCents: s.stockValueUsdCents };
}

function MonthPicker({ month, max, onChange }: { month: string; max: string; onChange: (m: string) => void }) {
  const button = `flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-bg hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 ${focusRing}`;
  return (
    <div className="flex items-center gap-1 rounded-full border border-line bg-surface p-1">
      <button type="button" className={button} onClick={() => onChange(shiftMonth(month, -1))} aria-label="Предыдущий месяц">
        <ArrowLeftIcon className="h-4 w-4" />
      </button>
      <span className="min-w-36 text-center text-sm font-semibold text-ink" aria-live="polite">
        {monthLabel(month)}
      </span>
      <button
        type="button"
        className={button}
        onClick={() => onChange(shiftMonth(month, 1))}
        disabled={month >= max}
        aria-label="Следующий месяц"
      >
        <ArrowRightIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
  strong,
  small,
  tone,
  wide,
}: {
  label: string;
  value: string;
  hint?: string;
  strong?: boolean;
  small?: boolean;
  // Full row on phones (the capital tile under stock + cash).
  wide?: boolean;
  tone?: "save" | "danger";
}) {
  const color = tone === "save" ? "text-save-strong" : tone === "danger" ? "text-danger" : "text-ink";
  return (
    <div
      className={`min-w-0 rounded-2xl border p-4 ${wide ? "col-span-2 sm:col-span-1" : ""} ${
        strong ? "border-brand/40 bg-brand-tint/50" : "border-line bg-surface"
      }`}
    >
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 font-display font-bold tabular ${color} ${small ? "text-lg sm:text-xl" : "text-xl sm:text-2xl"}`}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

// Cash on hand, typed in by the owner (like the "Cash" cell in Excel).
function CashTile({ cents, onSaved }: { cents: number; onSaved: (s: MoneySummary) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<number | null>(cents);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (value === null) return setError("Укажите сумму.");
    setSaving(true);
    setError(null);
    try {
      onSaved(await setCash(value));
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="min-w-0 rounded-2xl border border-line bg-surface p-4">
        <p className="text-xs text-muted">Наличные</p>
        <p className="mt-1 font-display text-xl font-bold text-ink tabular sm:text-2xl">{formatUsd(cents)}</p>
        <button
          type="button"
          onClick={() => {
            setValue(cents);
            setEditing(true);
          }}
          className={`mt-0.5 text-xs font-semibold text-brand-strong hover:underline ${focusRing}`}
        >
          Изменить
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="col-span-2 rounded-2xl border border-brand/40 bg-surface p-4 sm:col-span-1">
      <label htmlFor="cash" className="text-xs text-muted">
        Наличные, $
      </label>
      <div className="mt-1">
        <UsdInput id="cash" cents={value} onChange={setValue} className={`tabular ${inputClass}`} />
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className={`rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-strong disabled:opacity-60 ${focusRing}`}
        >
          {saving ? "Сохранение…" : "Сохранить"}
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className={`rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:bg-bg ${focusRing}`}
        >
          Отмена
        </button>
      </div>
    </form>
  );
}

// The month's sales, newest first. A wrongly recorded sale can be undone:
// its units go back to the batch they came from.
function SalesJournal({ month, sales, onUndone }: { month: string; sales: Sale[]; onUndone: () => void }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function undo(sale: Sale) {
    if (!window.confirm(`Отменить продажу «${sale.productName}», ${sale.qty} шт.? Товар вернётся на склад.`)) return;
    setBusyId(sale.id);
    setError(null);
    try {
      await deleteSale(sale.id);
      onUndone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отменить продажу");
      setBusyId(null);
    }
  }

  return (
    <section className="mt-8" aria-labelledby="sales-title">
      <h2 id="sales-title" className="font-display text-xl font-bold text-ink">
        Продажи за {monthLabel(month).toLowerCase()}
      </h2>
      {error && (
        <p role="alert" className="mt-3 rounded-[10px] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {sales.length === 0 ? (
        <p className="mt-3 rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-muted">
          В этом месяце продаж нет. Отмечайте их кнопкой «Продал» на складе.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {sales.map((sale) => (
            <li key={sale.id} className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{sale.productName}</p>
                  <p className="text-xs text-muted">
                    {formatDay(sale.soldAt)}
                    {sale.reservationId && " · по брони"}
                    {sale.note && ` · «${sale.note}»`}
                  </p>
                </div>
                <dl className="grid grid-cols-4 gap-2 text-sm tabular xl:w-[420px] xl:shrink-0">
                  <div>
                    <dt className="text-xs text-muted">Кол-во</dt>
                    <dd className="text-ink">{sale.qty} шт.</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Цена</dt>
                    <dd className="text-ink">{formatUsd(sale.unitPriceUsdCents)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Закупка</dt>
                    <dd className="text-ink">{formatUsd(sale.costUsdCents)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Прибыль</dt>
                    <dd className={`font-semibold ${sale.profitUsdCents < 0 ? "text-danger" : "text-save-strong"}`}>
                      {sale.profitUsdCents < 0 ? "−" : ""}
                      {formatUsd(Math.abs(sale.profitUsdCents))}
                    </dd>
                  </div>
                </dl>
                <button
                  type="button"
                  onClick={() => undo(sale)}
                  disabled={busyId !== null}
                  className={`w-fit rounded-full border border-line px-3 py-1.5 text-xs font-medium text-ink-soft hover:border-danger/40 hover:text-danger disabled:opacity-50 xl:shrink-0 ${focusRing}`}
                >
                  {busyId === sale.id ? "…" : "Отменить"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
