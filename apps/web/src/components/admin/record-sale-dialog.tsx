"use client";

import { useEffect, useState } from "react";
import { getInventoryItem, recordSale } from "@/lib/api";
import { formatDay, todayDay } from "@/lib/format";
import { formatUsd } from "@/lib/usd";
import type { InventoryItem, Sale, StockBatch } from "@/lib/types";
import { Overlay } from "@/components/ui/overlay";
import { CloseIcon } from "@/components/ui/icons";
import { UsdInput } from "./usd-input";

const inputClass =
  "w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[15px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
const labelClass = "block text-sm font-medium text-ink";
const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

interface Take {
  batch: StockBatch;
  qty: number;
}

// Display-only preview of which batches a sale will take from, oldest first
// (the API's batches already come in that order). The API does the real
// allocation inside a locked transaction (apps/api/src/common/markup.ts).
function previewTakes(batches: StockBatch[], qty: number): Take[] | null {
  const takes: Take[] = [];
  let left = qty;
  for (const batch of batches) {
    if (left <= 0) break;
    if (batch.qtyLeft <= 0) continue;
    const n = Math.min(batch.qtyLeft, left);
    takes.push({ batch, qty: n });
    left -= n;
  }
  return left === 0 ? takes : null;
}

// "Продал": record a sale of an own product by hand, or from a picked-up
// reservation (reservationId + its pre-filled quantity and price).
export function RecordSaleDialog({
  productId,
  productName,
  defaultQty = 1,
  defaultPriceCents,
  reservationId,
  onClose,
  onDone,
}: {
  productId: string;
  productName: string;
  defaultQty?: number;
  // Defaults to the storefront price once the product loads.
  defaultPriceCents?: number;
  reservationId?: string;
  onClose: () => void;
  onDone: (sales: Sale[]) => void;
}) {
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [qty, setQty] = useState(String(defaultQty));
  const [priceCents, setPriceCents] = useState<number | null>(defaultPriceCents ?? null);
  const [soldAt, setSoldAt] = useState(todayDay());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getInventoryItem(productId)
      .then((loaded) => {
        if (cancelled) return;
        setItem(loaded);
        setPriceCents((p) => p ?? loaded.priceUsdCents);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Не удалось загрузить склад");
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const count = Number(qty);
  const validQty = Number.isInteger(count) && count >= 1;
  const takes = item && validQty ? previewTakes(item.batches, count) : null;
  const profit =
    takes && priceCents !== null
      ? takes.reduce((sum, t) => sum + t.qty * (priceCents - t.batch.costUsdCents), 0)
      : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!validQty) return setError("Количество — целое число от 1.");
    if (priceCents === null) return setError("Укажите цену продажи.");
    if (!soldAt) return setError("Укажите дату продажи.");
    setSaving(true);
    try {
      onDone(
        await recordSale(productId, {
          qty: count,
          unitPriceUsdCents: priceCents,
          soldAt,
          note: note.trim() || undefined,
          reservationId,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось записать продажу");
      setSaving(false);
    }
  }

  return (
    <Overlay
      onClose={onClose}
      labelledBy="record-sale-title"
      align="center"
      contentClassName="admin-light w-full max-w-md"
    >
      <form onSubmit={submit} className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-surface p-5 text-ink shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="record-sale-title" className="font-display text-xl font-bold text-ink">
              Записать продажу
            </h2>
            <p className="mt-0.5 truncate text-sm text-muted">{productName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-bg hover:text-ink ${focusRing}`}
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        {loadError && (
          <p role="alert" className="mt-4 rounded-[10px] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
            {loadError}
          </p>
        )}
        {!item && !loadError && <p className="mt-4 text-sm text-muted">Загрузка склада…</p>}

        {item && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sale-qty" className={labelClass}>
                  Сколько, шт.
                </label>
                <input
                  id="sale-qty"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={item.stock || undefined}
                  className={`mt-1 tabular ${inputClass}`}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
                <p className="mt-1 text-xs text-muted">На складе {item.stock} шт.</p>
              </div>
              <div>
                <label htmlFor="sale-price" className={labelClass}>
                  Цена за 1 шт., $
                </label>
                <div className="mt-1">
                  <UsdInput
                    id="sale-price"
                    cents={priceCents}
                    onChange={setPriceCents}
                    className={`tabular ${inputClass}`}
                  />
                </div>
                <p className="mt-1 text-xs text-muted">
                  {reservationId ? "Цена из брони" : `На витрине ${formatUsd(item.priceUsdCents)}`}
                </p>
              </div>
              <div>
                <label htmlFor="sale-date" className={labelClass}>
                  Дата
                </label>
                <input
                  id="sale-date"
                  type="date"
                  className={`mt-1 ${inputClass}`}
                  value={soldAt}
                  onChange={(e) => setSoldAt(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="sale-note" className={labelClass}>
                  Заметка
                </label>
                <input
                  id="sale-note"
                  className={`mt-1 ${inputClass}`}
                  value={note}
                  maxLength={300}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="необязательно"
                />
              </div>
            </div>

            <div className="mt-4 rounded-2xl bg-bg p-3 text-sm" aria-live="polite">
              {!validQty ? (
                <p className="text-muted">Укажите количество.</p>
              ) : !takes ? (
                <p className="text-danger">
                  На складе только {item.stock} шт. Добавьте поступление в карточке товара.
                </p>
              ) : (
                <>
                  <p className="text-xs font-medium text-ink-soft">Спишется со склада</p>
                  <ul className="mt-1 space-y-0.5">
                    {takes.map((t) => (
                      <li key={t.batch.id} className="tabular text-ink">
                        {t.qty} шт. из партии {formatDay(t.batch.receivedAt)} · закупка{" "}
                        {formatUsd(t.batch.costUsdCents)}
                      </li>
                    ))}
                  </ul>
                  {profit !== null && (
                    <p className={`mt-2 font-semibold tabular ${profit < 0 ? "text-danger" : "text-save-strong"}`}>
                      {profit < 0 ? "Убыток" : "Прибыль"} {formatUsd(Math.abs(profit))}
                    </p>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-[10px] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving || !item || !takes}
            className={`h-11 flex-1 rounded-full bg-save px-4 font-display text-sm font-semibold text-white hover:bg-save-strong disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`}
          >
            {saving ? "Записываем…" : "Записать продажу"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`h-11 rounded-full border border-line px-4 text-sm font-semibold text-ink hover:bg-bg ${focusRing}`}
          >
            Отмена
          </button>
        </div>
      </form>
    </Overlay>
  );
}
