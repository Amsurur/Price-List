"use client";

import { useCallback, useState } from "react";
import type { Reservation } from "@/lib/types";
import { RecordSaleDialog } from "./record-sale-dialog";

// On a picked-up reservation of an own product: "Записать продажу" with its
// quantity and price pre-filled, or a note that it's already recorded.
// Nothing for market products — "Выдано" is their sale, as before.
export function ReservationSale({
  reservation,
  onChanged,
  compact = false,
}: {
  reservation: Reservation;
  onChanged: (updated: Reservation) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const draft = reservation.saleDraft;

  if (reservation.saleRecorded) {
    return (
      <span className="inline-flex w-fit items-center rounded-full bg-save-tint px-2.5 py-0.5 text-xs font-semibold text-save-strong">
        Продажа записана
      </span>
    );
  }
  if (!draft || !reservation.productId) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`rounded-full bg-save font-semibold text-white hover:bg-save-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-save ${
          compact ? "px-3 py-2 text-xs" : "h-10 w-full text-sm"
        }`}
      >
        Записать продажу
      </button>
      {open && (
        <RecordSaleDialog
          productId={reservation.productId}
          productName={reservation.productName}
          defaultQty={draft.qty}
          defaultPriceCents={draft.unitPriceUsdCents}
          reservationId={reservation.id}
          onClose={close}
          onDone={() => {
            setOpen(false);
            onChanged({ ...reservation, saleRecorded: true, saleDraft: null });
          }}
        />
      )}
    </>
  );
}
