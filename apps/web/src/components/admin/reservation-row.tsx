"use client";

import { useState } from "react";
import { updateReservationStatus } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { formatRate } from "@/lib/usd";
import type { Reservation, ReservationStatus } from "@/lib/types";
import { STATUS_LABEL, STATUS_STYLE } from "./reservation-status";
import { ReservationSale } from "./reservation-sale";

export function ReservationRow({
  reservation,
  onChanged,
}: {
  reservation: Reservation;
  onChanged: (updated: Reservation) => void;
}) {
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function transition(status: ReservationStatus) {
    setUpdating(true);
    setError(null);
    try {
      const updated = await updateReservationStatus(reservation.id, status);
      onChanged(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось обновить");
    } finally {
      setUpdating(false);
    }
  }

  const terminal =
    reservation.status === "completed" || reservation.status === "cancelled";

  return (
    <li className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-4">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-ink">
          {reservation.studentName || "Без имени"}
        </div>
        <div className="text-xs text-muted">{reservation.studentContact}</div>
        {error && (
          <p role="alert" className="mt-1 text-xs text-danger">
            {error}
          </p>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-ink">
          {reservation.quantity} × {reservation.productName}
          {reservation.variant ? ` · ${reservation.variant}` : ""}
        </div>
        <div className="text-xs text-muted">
          {formatMoney(reservation.unitPrice * reservation.quantity)}
          {reservation.usdRateX100 ? ` (курс ${formatRate(reservation.usdRateX100)})` : ""} ·{" "}
          {reservation.code}
        </div>
      </div>

      <div className="w-full text-left text-xs text-muted sm:w-auto sm:text-right">
        {new Date(reservation.createdAt).toLocaleString("ru")}
      </div>

      <span
        className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_STYLE[reservation.status]}`}
      >
        {STATUS_LABEL[reservation.status]}
      </span>

      <ReservationSale reservation={reservation} onChanged={onChanged} compact />

      {!terminal && (
        <div className="flex items-center gap-2">
          {reservation.status === "new" && (
            <button
              onClick={() => transition("contacted")}
              disabled={updating}
              className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              Отметить «Связались»
            </button>
          )}
          {reservation.status === "contacted" && (
            <button
              onClick={() => transition("ready")}
              disabled={updating}
              className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              Отметить «Готово к выдаче»
            </button>
          )}
          {(reservation.status === "contacted" || reservation.status === "ready") && (
            <button
              onClick={() => transition("completed")}
              disabled={updating}
              className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              Отметить «Выдано»
            </button>
          )}
          <button
            onClick={() => transition("cancelled")}
            disabled={updating}
            className="rounded-lg border border-line px-3 py-2 text-xs font-medium text-danger hover:bg-danger/5 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
          >
            Отменить
          </button>
        </div>
      )}
    </li>
  );
}
