"use client";

import { useState } from "react";
import { centsToInput, parseUsd } from "@/lib/usd";

// A dollar amount field. Keeps what the owner typed ("389.", "389.9") while
// they type, and reports cents upward only when the text is a valid amount.
export function UsdInput({
  id,
  cents,
  onChange,
  className,
  required,
  ariaLabel,
}: {
  id?: string;
  cents: number | null;
  onChange: (cents: number | null) => void;
  className?: string;
  required?: boolean;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(cents === null ? "" : centsToInput(cents));
  // Follow the value when it changes from outside (e.g. a row above was
  // removed and this field now shows another option), but not while the
  // owner is mid-typing an amount that already matches it.
  const [seen, setSeen] = useState(cents);
  if (cents !== seen) {
    setSeen(cents);
    if (parseUsd(text) !== cents) setText(cents === null ? "" : centsToInput(cents));
  }
  const invalid = text.trim() !== "" && parseUsd(text) === null;
  return (
    <div className="relative">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[15px] text-muted"
      >
        $
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        required={required}
        className={`${className ?? ""} pl-7 ${invalid ? "border-danger" : ""}`}
        value={text}
        placeholder="0.00"
        onChange={(e) => {
          const next = e.target.value.trim() === "" ? null : parseUsd(e.target.value);
          setText(e.target.value);
          // Invalid text keeps the last good value upstream.
          if (next !== null || e.target.value.trim() === "") {
            setSeen(next);
            onChange(next);
          }
        }}
      />
    </div>
  );
}
