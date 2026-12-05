"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { deleteProduct, imageSrc, listProducts, reorderProducts } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { formatUsd } from "@/lib/usd";
import type { Product } from "@/lib/types";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; products: Product[] };

export default function ProductsPage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [search, setSearch] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);

  // Fetches and returns the next page state (no setState here, so the
  // effect below can apply it asynchronously).
  async function fetchState(): Promise<State> {
    try {
      return ({ kind: "ready", products: await listProducts() });
    } catch (err) {
      return ({
        kind: "error",
        message: err instanceof Error ? err.message : "Не удалось загрузить товары",
      });
    }
  }
  function load() {
    fetchState().then(setState);
  }


  function retry() {
    setState({ kind: "loading" });
    load();
  }

  useEffect(() => {
    fetchState().then(setState);
  }, []);

  const products = useMemo(() => (state.kind === "ready" ? state.products : []), [state]);

  // Tag chips built from the loaded catalogue.
  const allTags = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => p.tags.forEach((t) => set.add(t)));
    return [...set].sort();
  }, [products]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesTag = !activeTag || p.tags.includes(activeTag);
      const matchesSearch =
        !term ||
        p.name.toLowerCase().includes(term) ||
        (p.description ?? "").toLowerCase().includes(term) ||
        (p.category ?? "").toLowerCase().includes(term) ||
        p.tags.some((t) => t.includes(term));
      return matchesTag && matchesSearch;
    });
  }, [products, search, activeTag]);

  async function handleDeleted(id: string) {
    if (state.kind !== "ready") return;
    setState({
      kind: "ready",
      products: state.products.filter((p) => p.id !== id),
    });
    try {
      await deleteProduct(id);
    } catch {
      // Reload to restore truth if the delete failed on the server.
      load();
    }
  }

  // Dragging only makes sense over the full, unfiltered catalogue — a
  // search/tag filter shows a subset, and splicing a partial reorder back
  // into the full list is ambiguous, so filtering just disables dragging.
  const canReorder = search.trim() === "" && activeTag === null;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (state.kind !== "ready" || !over || active.id === over.id) return;
    const oldIndex = state.products.findIndex((p) => p.id === active.id);
    const newIndex = state.products.findIndex((p) => p.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(state.products, oldIndex, newIndex);
    setState({ kind: "ready", products: reordered });
    reorderProducts(reordered.map((p) => p.id)).catch(() => {
      // Reload to restore truth if the reorder failed on the server.
      load();
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">Товары</h1>
          <p className="mt-1 text-sm text-muted">
            Управляйте каталогом, который видят студенты.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/admin/products/bulk"
            className="rounded-xl border border-line px-4 py-2.5 font-display text-sm font-semibold text-ink hover:bg-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Загрузить из файла
          </Link>
          <Link
            href="/admin/products/new"
            className="rounded-xl bg-brand px-4 py-2.5 font-display text-sm font-semibold text-white transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Добавить товар
          </Link>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по названию, категории или тегу"
          className="w-full max-w-sm rounded-[10px] border border-line bg-surface px-3 py-2 text-[15px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
        />
        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <TagChip
              label="Все"
              active={activeTag === null}
              onClick={() => setActiveTag(null)}
            />
            {allTags.map((tag) => (
              <TagChip
                key={tag}
                label={tag}
                active={activeTag === tag}
                onClick={() => setActiveTag(tag)}
              />
            ))}
          </div>
        )}
        {!canReorder && products.length > 0 && (
          <p className="text-xs text-muted">
            Очистите поиск и фильтр, чтобы менять порядок перетаскиванием.
          </p>
        )}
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

        {state.kind === "ready" && filtered.length === 0 && (
          <div className="rounded-xl border border-line bg-surface px-4 py-12 text-center">
            <p className="text-sm text-muted">
              {products.length === 0
                ? "Пока нет товаров — добавьте первый."
                : "Ничего не найдено по вашему запросу."}
            </p>
          </div>
        )}

        {state.kind === "ready" && filtered.length > 0 && (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={filtered.map((p) => p.id)}
              strategy={verticalListSortingStrategy}
            >
              <ul className="flex flex-col gap-3">
                {filtered.map((product) => (
                  <ProductRow
                    key={product.id}
                    product={product}
                    canReorder={canReorder}
                    onDeleted={handleDeleted}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </div>
  );
}

function TagChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
        active
          ? "border-brand bg-brand text-white"
          : "border-line bg-surface text-muted hover:text-ink"
      }`}
    >
      {label}
    </button>
  );
}

function ProductRow({
  product,
  canReorder,
  onDeleted,
}: {
  product: Product;
  canReorder: boolean;
  onDeleted: (id: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const src = imageSrc(product.images[0] ?? null);
  const discounted = product.saving > 0;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: product.id, disabled: !canReorder });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-3 transition-transform hover:-translate-y-0.5 ${
        isDragging ? "relative z-10 opacity-90 shadow-lg" : ""
      }`}
    >
      {canReorder && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="Перетащить, чтобы изменить порядок"
          style={{ touchAction: "none" }}
          className="flex h-8 w-6 flex-shrink-0 cursor-grab items-center justify-center rounded-md text-muted hover:bg-bg hover:text-ink active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <svg
            width="10"
            height="16"
            viewBox="0 0 10 16"
            fill="currentColor"
            aria-hidden="true"
          >
            <circle cx="2" cy="2" r="1.5" />
            <circle cx="8" cy="2" r="1.5" />
            <circle cx="2" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="2" cy="14" r="1.5" />
            <circle cx="8" cy="14" r="1.5" />
          </svg>
        </button>
      )}
      <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-line bg-brand-tint">
        {src ? (
          <Image
            src={src}
            alt=""
            width={56}
            height={56}
            unoptimized
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-[10px] text-brand-strong">Нет фото</span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-display font-semibold text-ink">
            {product.name}
          </span>
          {!product.active && (
            <span className="rounded-full bg-bg px-2 py-0.5 text-[11px] font-medium text-muted">
              Скрыт
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {product.category && <span>{product.category}</span>}
          {product.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-brand-tint px-2 py-0.5 text-brand-strong"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>

      <div className="w-full text-left sm:w-auto sm:text-right">
        {product.stockLabel ? (
          <span
            className={`text-xs font-medium ${
              product.stock <= 0 ? "text-danger" : "text-warn"
            }`}
          >
            {product.stockLabel}
          </span>
        ) : (
          <span className="text-xs text-muted">В наличии: {product.stock}</span>
        )}
      </div>

      <div className="w-28 text-right tabular">
        {discounted && (
          <div className="text-xs text-muted line-through">
            {formatMoney(product.listPrice)}
          </div>
        )}
        <div className="font-display font-semibold text-ink">
          {formatMoney(product.memberPrice)}
        </div>
        <div className="text-xs text-muted">{formatUsd(product.priceUsdCents)}</div>
      </div>

      <div className="flex items-center gap-2">
        {confirming ? (
          <>
            <button
              onClick={() => onDeleted(product.id)}
              className="rounded-lg bg-danger px-3 py-2 text-xs font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              Удалить
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="rounded-lg border border-line px-3 py-2 text-xs font-medium text-ink hover:bg-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              Оставить
            </button>
          </>
        ) : (
          <>
            <Link
              href={`/admin/products/${product.id}/edit`}
              className="rounded-lg border border-line px-3 py-2 text-xs font-medium text-ink hover:bg-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              Изменить
            </Link>
            <button
              onClick={() => setConfirming(true)}
              className="rounded-lg border border-line px-3 py-2 text-xs font-medium text-danger hover:bg-danger/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              Удалить
            </button>
          </>
        )}
      </div>
    </li>
  );
}

function SkeletonList() {
  return (
    <ul className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <li
          key={i}
          className="flex items-center gap-4 rounded-xl border border-line bg-surface p-3"
        >
          <div className="h-14 w-14 animate-pulse rounded-[10px] bg-bg" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-1/3 animate-pulse rounded bg-bg" />
            <div className="h-3 w-1/4 animate-pulse rounded bg-bg" />
          </div>
          <div className="h-4 w-16 animate-pulse rounded bg-bg" />
        </li>
      ))}
    </ul>
  );
}
