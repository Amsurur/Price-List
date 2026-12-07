"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSettings, listProducts, updateProduct, updateSettings } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { formatUsd } from "@/lib/usd";
import { InlineDiscountEditor } from "@/components/admin/inline-discount-editor";
import type { Product, ShopSettings } from "@/lib/types";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; products: Product[]; settings: ShopSettings };

// Every discount on one screen: the one student discount (shop-wide, set in
// Настройки) and each product's discount for everyone. They never add up —
// a student with a code gets whichever is bigger.
export default function DiscountsPage() {
  const [state, setState] = useState<State>({ kind: "loading" });

  // Fetches and returns the next page state (no setState here, so the
  // effect below can apply it asynchronously).
  async function fetchState(): Promise<State> {
    try {
      const [products, settings] = await Promise.all([
        listProducts(),
        getSettings(),
      ]);
      return { kind: "ready", products, settings };
    } catch (err) {
      return {
        kind: "error",
        message:
          err instanceof Error ? err.message : "Не удалось загрузить скидки",
      };
    }
  }

  function retry() {
    setState({ kind: "loading" });
    fetchState().then(setState);
  }

  useEffect(() => {
    fetchState().then(setState);
  }, []);

  function handleProductSaved(updated: Product) {
    setState((prev) =>
      prev.kind === "ready"
        ? {
            ...prev,
            products: prev.products.map((p) =>
              p.id === updated.id ? updated : p,
            ),
          }
        : prev,
    );
  }

  function handleSettingsSaved(settings: ShopSettings) {
    setState((prev) => (prev.kind === "ready" ? { ...prev, settings } : prev));
  }

  return (
    <div>
      <div>
        <h1 className="font-display text-2xl font-bold text-ink">
          Скидки
        </h1>
        <p className="mt-1 text-sm text-muted">
          Скидки не складываются. Без кода покупатель получает скидку товара,
          студент с кодом — студенческую скидку, если она больше.
        </p>
      </div>

      <div className="mt-6">
        {state.kind === "loading" && <SkeletonList />}

        {state.kind === "error" && (
          <div className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-6 text-center">
            <p className="text-sm text-danger">{state.message}</p>
            <button
              onClick={retry}
              className="mt-3 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              Повторить
            </button>
          </div>
        )}

        {state.kind === "ready" && (
          <div className="flex flex-col gap-8">
            <section>
              <h2 className="font-display text-lg font-semibold text-ink">
                Скидка студентам по коду
              </h2>
              <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-3">
                <p className="min-w-0 flex-1 text-sm text-muted">
                  Одна на все товары. Работает с любым активным кодом.
                </p>
                <InlineDiscountEditor
                  value={state.settings.studentDiscount}
                  onSave={async (value) => {
                    const updated = await updateSettings({
                      studentDiscount: value ?? 0,
                    });
                    handleSettingsSaved(updated);
                  }}
                />
              </div>
              <Link
                href="/admin/codes"
                className="mt-2 inline-block text-sm font-medium text-brand-strong hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Управление кодами
              </Link>
            </section>

            <section>
              <h2 className="font-display text-lg font-semibold text-ink">
                Скидки на товары для всех
              </h2>
              <p className="mt-1 text-sm text-muted">
                Видна всем покупателям без кода. 0 — без скидки.
              </p>
              {state.products.length === 0 ? (
                <div className="mt-3 rounded-xl border border-line bg-surface px-4 py-8 text-center">
                  <p className="text-sm text-muted">Пока нет товаров.</p>
                </div>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {state.products.map((product) => (
                    <li
                      key={product.id}
                      className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-display font-semibold text-ink">
                          {product.name}
                        </div>
                        <div className="text-xs text-muted">
                          {product.category ?? "Без категории"} ·{" "}
                          {formatUsd(product.priceUsdCents)} →{" "}
                          {formatMoney(product.listPrice)}
                        </div>
                      </div>
                      <InlineDiscountEditor
                        value={product.salePercent}
                        onSave={async (value) => {
                          const updated = await updateProduct(product.id, {
                            salePercent: value ?? 0,
                          });
                          handleProductSaved(updated);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function SkeletonList() {
  return (
    <div className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="flex items-center gap-4 rounded-xl border border-line bg-surface p-3"
        >
          <div className="flex-1 space-y-2">
            <div className="h-4 w-1/3 animate-pulse rounded bg-bg" />
            <div className="h-3 w-1/4 animate-pulse rounded bg-bg" />
          </div>
          <div className="h-8 w-20 animate-pulse rounded bg-bg" />
        </div>
      ))}
    </div>
  );
}
