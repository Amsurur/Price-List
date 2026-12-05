"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  createProduct,
  imageSrc,
  updateProduct,
  uploadProductImage,
} from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { formatRate, formatUsd, previewSomoni } from "@/lib/usd";
import { useShopSettings } from "@/lib/use-shop-settings";
import { UsdInput } from "./usd-input";
import type { Product, ProductColor, ProductConfig, ProductInput, ProductSpec } from "@/lib/types";
import { ColorsField, ConfigsField, SpecsField } from "./product-options-fields";
import { ProductCard } from "@/components/store/product-card";

const inputClass =
  "w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[15px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
const labelClass = "block text-sm font-medium text-ink";

// Display-only preview mirroring the API's memberPrice formula
// (apps/api/src/common/pricing.ts) so the owner can see the effect of a
// discount as they type it — the API remains the sole source of truth for
// money at save/reservation time.
function previewMemberPrice(price: number, discount: number): number {
  const clamped = Math.min(90, Math.max(0, Math.round(discount) || 0));
  return Math.round(price * (1 - clamped / 100));
}

// Shared create/edit form. `product` present → edit; absent → create.
export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const editing = Boolean(product);

  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [brand, setBrand] = useState(product?.brand ?? "");
  const [colors, setColors] = useState<ProductColor[]>(product?.colors ?? []);
  const [configs, setConfigs] = useState<ProductConfig[]>(product?.configs ?? []);
  const [specs, setSpecs] = useState<ProductSpec[]>(product?.specs ?? []);
  const [tags, setTags] = useState((product?.tags ?? []).join(", "));
  const [priceCents, setPriceCents] = useState<number | null>(product?.priceUsdCents ?? null);
  const shop = useShopSettings();
  // Until settings load, preview at the default rate; the API prices for real.
  const rate = shop?.usdRateX100 ?? 1000;
  const [stock, setStock] = useState(String(product?.stock ?? 0));
  const [salePercent, setSalePercent] = useState(String(product?.salePercent ?? 0));
  const [audience, setAudience] = useState((product?.audience ?? []).join(", "));
  const [description, setDescription] = useState(product?.description ?? "");
  const [active, setActive] = useState(product?.active ?? true);
  const [images, setImages] = useState<string[]>(product?.images ?? []);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleImages(files: File[]) {
    setError(null);
    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        uploaded.push(await uploadProductImage(file));
      }
      setImages((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить фото");
    } finally {
      setUploading(false);
    }
  }

  function removeImage(index: number) {
    const url = images[index];
    setImages((prev) => prev.filter((_, i) => i !== index));
    // A deleted photo can't stay attached to a colour.
    setColors((prev) => prev.map((c) => ({ ...c, images: c.images.filter((u) => u !== url) })));
  }

  function moveImage(index: number, direction: -1 | 1) {
    setImages((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  // A display-only stand-in for the storefront card, rebuilt as the owner
  // types. Prices use the same preview maths as the hint above; the API
  // prices the real thing.
  const baseCents = priceCents ?? 0;
  const listPrice = previewSomoni(
    baseCents + (colors[0]?.extraPrice ?? 0) + (configs[0]?.extraPrice ?? 0),
    rate,
  );
  const previewMember = previewMemberPrice(listPrice, Number(salePercent) || 0);
  const stockCount = Number(stock) || 0;
  const previewProduct: Product = {
    id: product?.id ?? "preview",
    name: name.trim() || "Название товара",
    description: description || null,
    category: category.trim() || null,
    brand: brand.trim() || null,
    tags: [],
    priceUsdCents: baseCents,
    salePercent: Number(salePercent) || 0,
    audience: [],
    stock: stockCount,
    images: colors[0]?.images.length ? colors[0].images : images,
    active,
    sortOrder: 0,
    colors: colors.map((c) => ({ ...c, extraSomoni: previewSomoni(c.extraPrice, rate) })),
    configs: configs.map((c) => ({ ...c, extraSomoni: previewSomoni(c.extraPrice, rate) })),
    specs,
    createdAt: "",
    updatedAt: "",
    listPrice,
    memberPrice: previewMember,
    saving: listPrice - previewMember,
    stockLabel: stockCount <= 0 ? "Нет в наличии" : stockCount <= 3 ? `Осталось ${stockCount}` : null,
    popularity: 0,
    variants: [],
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const input: ProductInput = {
      name: name.trim(),
      category: category.trim() || undefined,
      brand: brand.trim() || undefined,
      // Only the stored fields: the API's computed extraSomoni must not go back.
      colors: colors.map((c) => ({
        name: c.name.trim(),
        hex: c.hex,
        extraPrice: c.extraPrice,
        images: c.images,
        ...(c.stock !== undefined ? { stock: c.stock } : {}),
      })),
      configs: configs.map((c) => ({ label: c.label.trim(), extraPrice: c.extraPrice })),
      specs: specs
        .map((s) => ({ label: s.label.trim(), value: s.value.trim() }))
        .filter((s) => s.label && s.value),
      tags: tags
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
      priceUsdCents: priceCents ?? 0,
      salePercent: Number(salePercent) || 0,
      audience: audience
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean),
      stock: Number(stock),
      description: description.trim() || undefined,
      active,
      images,
    };
    try {
      if (product) {
        await updateProduct(product.id, input);
      } else {
        await createProduct(input);
      }
      router.push("/admin/products");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить товар");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-6xl">
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-[10px] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="grid gap-5">
        <div>
          <label htmlFor="name" className={labelClass}>
            Название
          </label>
          <input
            id="name"
            className={`mt-1 ${inputClass}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <div>
            <label htmlFor="brand" className={labelClass}>
              Бренд
            </label>
            <input
              id="brand"
              className={`mt-1 ${inputClass}`}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="например, Lenovo"
              maxLength={100}
            />
          </div>
          <div>
            <label htmlFor="category" className={labelClass}>
              Категория
            </label>
            <input
              id="category"
              className={`mt-1 ${inputClass}`}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="например, Ноутбуки"
            />
          </div>
          <div>
            <label htmlFor="tags" className={labelClass}>
              Теги
            </label>
            <input
              id="tags"
              className={`mt-1 ${inputClass}`}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="через запятую, например: ноутбук, дизайн"
            />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          <div>
            <label htmlFor="price" className={labelClass}>
              Обычная цена, $
            </label>
            <div className="mt-1">
              <UsdInput
                id="price"
                cents={priceCents}
                onChange={setPriceCents}
                className={`tabular ${inputClass}`}
                required
              />
            </div>
            <p className="mt-1 text-xs text-muted">
              {priceCents
                ? `${formatUsd(priceCents)} × курс ${formatRate(rate)} = ${formatMoney(previewSomoni(priceCents, rate))}`
                : "Цена в долларах, можно с центами: 389.99"}
            </p>
          </div>
          <div>
            <label htmlFor="sale" className={labelClass}>
              Скидка для всех, %
            </label>
            <input
              id="sale"
              type="number"
              inputMode="numeric"
              min={0}
              max={90}
              className={`mt-1 tabular ${inputClass}`}
              value={salePercent}
              onChange={(e) => setSalePercent(e.target.value)}
            />
            <p className="mt-1 text-xs text-muted">
              {(Number(salePercent) || 0) > 0 && baseCents > 0
                ? `Все увидят: ${formatMoney(previewMemberPrice(previewSomoni(baseCents, rate), Number(salePercent)))} вместо ${formatMoney(previewSomoni(baseCents, rate))}.`
                : "0 — без скидки, цена обычная."}{" "}
              Студенты с кодом получат скидку из Настроек, если она больше.
            </p>
          </div>
          <div>
            <label htmlFor="stock" className={labelClass}>
              Остаток
            </label>
            <input
              id="stock"
              type="number"
              inputMode="numeric"
              min={0}
              className={`mt-1 tabular ${inputClass}`}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
            />
          </div>
        </div>

        <div>
          <span className={labelClass}>Фото</span>
          <p className="mt-1 text-xs text-muted">
            Первое фото используется как обложка на карточке в магазине.
          </p>
          {images.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-3">
              {images.map((url, index) => {
                const preview = imageSrc(url);
                return (
                  <div key={url + index} className="flex flex-col gap-1">
                    <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-[10px] border border-line bg-brand-tint">
                      {preview && (
                        <Image
                          src={preview}
                          alt=""
                          width={80}
                          height={80}
                          unoptimized
                          className="h-full w-full object-cover"
                        />
                      )}
                      {index === 0 && (
                        <span className="absolute left-1 top-1 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-medium text-white">
                          Обложка
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-center">
                      <button
                        type="button"
                        onClick={() => moveImage(index, -1)}
                        disabled={index === 0}
                        aria-label="Переместить раньше"
                        className="flex h-10 w-10 items-center justify-center rounded text-sm text-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() => removeImage(index)}
                        aria-label="Удалить фото"
                        className="flex h-10 w-10 items-center justify-center rounded text-sm text-danger hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                      >
                        ×
                      </button>
                      <button
                        type="button"
                        onClick={() => moveImage(index, 1)}
                        disabled={index === images.length - 1}
                        aria-label="Переместить позже"
                        className="flex h-10 w-10 items-center justify-center rounded text-sm text-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                      >
                        →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-3 flex flex-col gap-1">
            <input
              id="images"
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length > 0) handleImages(files);
                e.target.value = "";
              }}
              className="text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-brand-tint file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-strong"
            />
            {uploading && (
              <span className="text-xs text-muted">Загрузка…</span>
            )}
          </div>
        </div>

        <ColorsField colors={colors} images={images} onChange={setColors} />
        <ConfigsField configs={configs} onChange={setConfigs} />
        <SpecsField specs={specs} onChange={setSpecs} />

        <div>
          <label htmlFor="audience" className={labelClass}>
            Кому подойдёт
          </label>
          <input
            id="audience"
            className={`mt-1 ${inputClass}`}
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            placeholder="через запятую, например: Для учёбы, Для дизайна, Для игр"
          />
          <p className="mt-1 text-xs text-muted">До 6 пунктов. Показываются карточкой на странице товара.</p>
        </div>

        <div>
          <label htmlFor="description" className={labelClass}>
            Описание
          </label>
          <textarea
            id="description"
            rows={3}
            className={`mt-1 ${inputClass}`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Короткий текст на карточке товара"
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-4 w-4 accent-brand"
          />
          Активен (виден в магазине)
        </label>
      </div>

        <aside className="hidden lg:block">
          <div className="sticky top-6">
            <p className="mb-2 text-sm font-semibold text-ink">Так увидит студент</p>
            <ul aria-hidden="true" className="pointer-events-none">
              <ProductCard product={previewProduct} />
            </ul>
            <p className="mt-2 text-xs text-muted">Цена без личного кода студента.</p>
          </div>
        </aside>
      </div>

      <div className="sticky bottom-0 -mx-6 mt-6 flex flex-wrap items-center gap-3 border-t border-line bg-surface px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
        <button
          type="submit"
          disabled={saving || uploading}
          className="rounded-xl bg-brand px-4 py-2.5 font-display text-sm font-semibold text-white transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {saving ? "Сохранение…" : "Сохранить товар"}
        </button>
        <button
          type="button"
          onClick={() => router.push("/admin/products")}
          className="rounded-xl border border-line px-4 py-2.5 font-display text-sm font-semibold text-ink hover:bg-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Отмена
        </button>
        {editing && (
          <span className="mt-1 w-full text-xs text-muted sm:mt-0 sm:ml-auto sm:w-auto">
            Изменения не влияют на прошлые брони — у них сохраняется снимок
            данных на момент бронирования.
          </span>
        )}
      </div>
    </form>
  );
}
