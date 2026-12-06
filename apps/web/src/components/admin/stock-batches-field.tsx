"use client";

import { useState } from "react";
import { addStockBatch, deleteStockBatch, updateStockBatch } from "@/lib/api";
import { formatDay, todayDay } from "@/lib/format";
import { ladderLabel, parseSteps, stepsToText } from "@/lib/markup";
import { formatUsd } from "@/lib/usd";
import type { InventoryItem, StockBatch } from "@/lib/types";
import { UsdInput } from "./usd-input";

const inputClass =
  "w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[15px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
const labelClass = "block text-xs font-medium text-ink-soft";
const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const smallButton = `rounded-full border border-line px-3 py-1.5 text-sm font-medium text-ink hover:bg-bg disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;
const primaryButton = `rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

// Fields shared by "add a delivery" and "fix a batch".
interface Draft {
  receivedAt: string;
  qty: string;
  costCents: number | null;
  steps: string;
}

function draftError(d: Draft): string | null {
  if (!d.receivedAt) return "Укажите дату поступления.";
  const qty = Number(d.qty);
  if (!Number.isInteger(qty) || qty < 1) return "Количество — целое число от 1.";
  if (d.costCents === null) return "Укажите закупочную цену.";
  if (!parseSteps(d.steps)) return "Наценка — числа через запятую, например: 50, 30, 20, 10.";
  return null;
}

function DraftFields({
  draft,
  onChange,
  idPrefix,
  qtyLabel,
}: {
  draft: Draft;
  onChange: (next: Draft) => void;
  idPrefix: string;
  qtyLabel: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label htmlFor={`${idPrefix}-date`} className={labelClass}>
          Дата поступления
        </label>
        <input
          id={`${idPrefix}-date`}
          type="date"
          className={`mt-1 ${inputClass}`}
          value={draft.receivedAt}
          onChange={(e) => onChange({ ...draft, receivedAt: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-qty`} className={labelClass}>
          {qtyLabel}
        </label>
        <input
          id={`${idPrefix}-qty`}
          type="number"
          inputMode="numeric"
          min={1}
          className={`mt-1 tabular ${inputClass}`}
          value={draft.qty}
          onChange={(e) => onChange({ ...draft, qty: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-cost`} className={labelClass}>
          Закупка за 1 шт., $
        </label>
        <div className="mt-1">
          <UsdInput
            id={`${idPrefix}-cost`}
            cents={draft.costCents}
            onChange={(costCents) => onChange({ ...draft, costCents })}
            className={`tabular ${inputClass}`}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-steps`} className={labelClass}>
          Наценка по месяцам, %
        </label>
        <input
          id={`${idPrefix}-steps`}
          className={`mt-1 tabular ${inputClass}`}
          value={draft.steps}
          onChange={(e) => onChange({ ...draft, steps: e.target.value })}
          placeholder="50, 30, 20, 10"
        />
      </div>
    </div>
  );
}

function StepText({ batch }: { batch: StockBatch }) {
  return (
    <>
      Сейчас +{batch.step.percent}%
      {batch.nextDeadline
        ? `, с ${formatDay(batch.nextDeadline)} — +${batch.markupSteps[batch.step.index + 1]}%`
        : " — последняя ступень"}
    </>
  );
}

function BatchRow({
  batch,
  isCurrent,
  busy,
  onSave,
  onDelete,
}: {
  batch: StockBatch;
  isCurrent: boolean;
  busy: boolean;
  onSave: (draft: Draft) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    receivedAt: batch.receivedAt,
    qty: String(batch.qtyIn),
    costCents: batch.costUsdCents,
    steps: stepsToText(batch.markupSteps),
  });
  const soldOut = batch.qtyLeft === 0;

  if (editing) {
    return (
      <li className="rounded-xl border border-brand/40 bg-brand-tint/40 p-3">
        <DraftFields
          draft={draft}
          onChange={setDraft}
          idPrefix={`batch-${batch.id}`}
          qtyLabel="Пришло, шт."
        />
        {batch.qtyIn !== batch.qtyLeft && (
          <p className="mt-2 text-xs text-muted">
            Уже продано {batch.qtyIn - batch.qtyLeft} шт. — меньше этого поставить нельзя.
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            className={primaryButton}
            onClick={async () => {
              if (await onSave(draft)) setEditing(false);
            }}
          >
            {busy ? "Сохранение…" : "Сохранить партию"}
          </button>
          <button type="button" className={smallButton} onClick={() => setEditing(false)}>
            Отмена
          </button>
        </div>
      </li>
    );
  }

  return (
    <li
      className={`rounded-xl border p-3 ${
        isCurrent ? "border-brand/40 bg-brand-tint/40" : "border-line bg-surface"
      } ${soldOut ? "opacity-60" : ""}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">
            {formatDay(batch.receivedAt)} · закупка {formatUsd(batch.costUsdCents)}
            {isCurrent && (
              <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-brand px-2 py-0.5 align-middle text-[11px] font-medium text-white">
                Продаётся сейчас
              </span>
            )}
          </p>
          <p className="mt-0.5 text-sm text-ink-soft tabular">
            {soldOut ? "Продана вся" : `Осталось ${batch.qtyLeft} из ${batch.qtyIn} шт.`}
          </p>
          {!soldOut && (
            <p className="mt-0.5 text-xs text-muted">
              <StepText batch={batch} /> · предложено {formatUsd(batch.suggestedUsdCents)}
            </p>
          )}
          <p className="mt-0.5 text-xs text-muted">{ladderLabel(batch.markupSteps)}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={smallButton} onClick={() => setEditing(true)}>
            Изменить
          </button>
          <button
            type="button"
            className={smallButton}
            disabled={busy || batch.hasSales}
            title={batch.hasSales ? "Из партии уже продавали — исправьте количество" : undefined}
            onClick={onDelete}
          >
            Удалить
          </button>
        </div>
      </div>
    </li>
  );
}

// Deliveries of an "own" product. Each change is saved straight away (not
// with the product form's Save button) and hands the fresh item upward.
export function StockBatchesField({
  productId,
  item,
  defaultSteps,
  onChange,
}: {
  productId: string;
  item: InventoryItem;
  defaultSteps: number[];
  onChange: (next: InventoryItem) => void;
}) {
  const emptyDraft = (): Draft => ({
    receivedAt: todayDay(),
    qty: "1",
    costCents: null,
    steps: stepsToText(defaultSteps),
  });
  const [adding, setAdding] = useState(item.batches.length === 0);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<InventoryItem>): Promise<boolean> {
    setError(null);
    setBusy(true);
    try {
      onChange(await action());
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить партию");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const problem = draftError(draft);
    if (problem) return setError(problem);
    const ok = await run(() =>
      addStockBatch(productId, {
        receivedAt: draft.receivedAt,
        qty: Number(draft.qty),
        costUsdCents: draft.costCents as number,
        markupSteps: parseSteps(draft.steps) as number[],
      }),
    );
    if (ok) {
      setDraft(emptyDraft());
      setAdding(false);
    }
  }

  async function save(batch: StockBatch, d: Draft): Promise<boolean> {
    const problem = draftError(d);
    if (problem) {
      setError(problem);
      return false;
    }
    return run(() =>
      updateStockBatch(batch.id, {
        receivedAt: d.receivedAt,
        qtyIn: Number(d.qty),
        costUsdCents: d.costCents as number,
        markupSteps: parseSteps(d.steps) as number[],
      }),
    );
  }

  return (
    <fieldset id="batches" className="scroll-mt-6 rounded-2xl border border-line bg-surface p-4">
      <legend className="sr-only">Партии</legend>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">Партии</p>
          <p className="text-xs text-muted">
            Сохраняются сразу. Продаётся сначала самая старая партия, её ступень
            задаёт предложенную цену.
          </p>
        </div>
        {!adding && (
          <button type="button" className={smallButton} onClick={() => setAdding(true)}>
            + Поступление
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-3 rounded-[10px] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      {item.batches.length === 0 && !adding && (
        <p className="rounded-xl bg-bg px-3 py-4 text-center text-sm text-muted">
          Партий пока нет — добавьте первое поступление.
        </p>
      )}

      {item.batches.length > 0 && (
        <ul className="flex flex-col gap-2">
          {item.batches.map((batch) => (
            <BatchRow
              key={`${batch.id}-${batch.qtyIn}-${batch.receivedAt}-${batch.costUsdCents}`}
              batch={batch}
              isCurrent={item.current?.id === batch.id}
              busy={busy}
              onSave={(d) => save(batch, d)}
              onDelete={() => {
                if (window.confirm(`Удалить партию от ${formatDay(batch.receivedAt)}?`)) {
                  void run(() => deleteStockBatch(batch.id));
                }
              }}
            />
          ))}
        </ul>
      )}

      {adding && (
        <div className="mt-3 rounded-xl border border-dashed border-line p-3">
          <p className="mb-2 text-sm font-medium text-ink">Новое поступление</p>
          <DraftFields draft={draft} onChange={setDraft} idPrefix="new-batch" qtyLabel="Сколько пришло, шт." />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primaryButton} onClick={add}>
              {busy ? "Сохранение…" : "Добавить поступление"}
            </button>
            {item.batches.length > 0 && (
              <button type="button" className={smallButton} onClick={() => setAdding(false)}>
                Отмена
              </button>
            )}
          </div>
        </div>
      )}
    </fieldset>
  );
}
