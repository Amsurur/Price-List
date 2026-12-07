"use client";

import { useEffect, useState } from "react";
import { getSettings, listProducts, updateSettings } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import {
  formatRate,
  parseRate,
  previewSomoni,
  RATE_MAX_X100,
  RATE_MIN_X100,
} from "@/lib/usd";
import type { ShopSettings } from "@/lib/types";

const inputClass =
  "w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[15px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
const labelClass = "flex flex-col gap-1.5 text-sm font-medium text-ink";
const hintClass = "text-xs font-normal text-muted";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready" };

// The shop's public details. Shown in the storefront footer, on product pages
// (Telegram button, pickup info) and after a reservation.
export default function SettingsPage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [form, setForm] = useState({
    address: "",
    phone: "",
    telegram: "",
    hours: "",
    holdDays: "3",
    studentDiscount: "10",
    usdRate: "10",
    mapUrl: "",
  });
  // The rate as saved, to spot a change that needs confirming.
  const [savedRate, setSavedRate] = useState(1000);
  // A rate change waiting for "Да": the old and new rate, plus one product
  // priced both ways so a typo (97 instead of 9.7) is obvious.
  const [rateCheck, setRateCheck] = useState<{
    from: number;
    to: number;
    example: { name: string; before: number; after: number } | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fill(s: ShopSettings) {
    setSavedRate(s.usdRateX100);
    setForm({
      address: s.address ?? "",
      phone: s.phone ?? "",
      telegram: s.telegram ?? "",
      hours: s.hours ?? "",
      holdDays: String(s.holdDays),
      studentDiscount: String(s.studentDiscount),
      usdRate: formatRate(s.usdRateX100),
      mapUrl: s.mapUrl ?? "",
    });
  }

  function load() {
    getSettings()
      .then((s) => {
        fill(s);
        setState({ kind: "ready" });
      })
      .catch((err: unknown) =>
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : "Не удалось загрузить настройки",
        }),
      );
  }

  useEffect(load, []);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const rate = parseRate(form.usdRate);
    if (rate === null || rate < RATE_MIN_X100 || rate > RATE_MAX_X100) {
      setError("Курс — число от 5 до 20, например 9.7");
      return;
    }
    if (rate !== savedRate) {
      // Ask first: the rate changes every price in the shop at once.
      let example: { name: string; before: number; after: number } | null = null;
      try {
        const [first] = await listProducts();
        if (first) {
          example = {
            name: first.name,
            before: previewSomoni(first.priceUsdCents, savedRate),
            after: previewSomoni(first.priceUsdCents, rate),
          };
        }
      } catch {
        // The example is a nicety; the confirmation still shows the rates.
      }
      setRateCheck({ from: savedRate, to: rate, example });
      return;
    }
    await save(rate);
  }

  async function save(rate: number) {
    setRateCheck(null);
    setSaving(true);
    setError(null);
    try {
      const updated = await updateSettings({
        address: form.address,
        phone: form.phone,
        telegram: form.telegram,
        hours: form.hours,
        holdDays: Number(form.holdDays) || 3,
        studentDiscount: Math.min(90, Math.max(0, Math.round(Number(form.studentDiscount) || 0))),
        usdRateX100: rate,
        mapUrl: form.mapUrl,
      });
      fill(updated);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Настройки магазина</h1>
        <p className="mt-1 text-sm text-muted">
          Эти данные видят студенты: в подвале сайта, на странице товара и после брони.
        </p>
      </div>

      {state.kind === "loading" && <div className="h-96 animate-pulse rounded-3xl bg-surface" />}

      {state.kind === "error" && (
        <div className="rounded-3xl border border-danger/30 bg-danger/5 px-4 py-8 text-center">
          <p className="text-sm text-danger">{state.message}</p>
          <button
            onClick={() => {
              setState({ kind: "loading" });
              load();
            }}
            className="mt-3 h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink"
          >
            Повторить
          </button>
        </div>
      )}

      {state.kind === "ready" && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5 rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <label className={labelClass}>
            Адрес магазина
            <input
              className={inputClass}
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="г. Душанбе, ул. …, д. …"
              maxLength={300}
            />
          </label>
          <label className={labelClass}>
            <span>
              Ссылка на карту <span className={hintClass}>(необязательно, 2GIS или Google Maps)</span>
            </span>
            <input
              className={inputClass}
              value={form.mapUrl}
              onChange={(e) => set("mapUrl", e.target.value)}
              placeholder="https://2gis.tj/…"
              inputMode="url"
              maxLength={500}
            />
          </label>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className={labelClass}>
              Телефон
              <input
                className={`tabular ${inputClass}`}
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="+992 __ ___ __ __"
                inputMode="tel"
                maxLength={50}
              />
            </label>
            <label className={labelClass}>
              <span>
                Telegram <span className={hintClass}>(имя без @)</span>
              </span>
              <input
                className={inputClass}
                value={form.telegram}
                onChange={(e) => set("telegram", e.target.value)}
                placeholder="computerra_tj"
                maxLength={33}
              />
            </label>
          </div>
          <div className="grid gap-5 sm:grid-cols-[1fr_200px]">
            <label className={labelClass}>
              Часы работы
              <input
                className={inputClass}
                value={form.hours}
                onChange={(e) => set("hours", e.target.value)}
                placeholder="Пн–Сб 10:00–19:00"
                maxLength={200}
              />
            </label>
            <label className={labelClass}>
              Бронь держим, дней
              <input
                type="number"
                min={1}
                max={30}
                className={`tabular ${inputClass}`}
                value={form.holdDays}
                onChange={(e) => set("holdDays", e.target.value)}
              />
            </label>
          </div>

          <label className={labelClass}>
            Курс доллара, сомони за $1
            <input
              inputMode="decimal"
              className={`tabular ${inputClass} sm:max-w-[200px]`}
              value={form.usdRate}
              onChange={(e) => {
                set("usdRate", e.target.value);
                setRateCheck(null);
              }}
              placeholder="10"
            />
            <span className="text-xs font-normal text-muted">
              Цены товаров вводятся в долларах, покупатели видят сомони по этому курсу. От 5 до 20, можно дробный: 9.7.
            </span>
          </label>

          {rateCheck && (
            <div role="alert" className="rounded-2xl border border-warn/40 bg-warn-tint px-4 py-3 text-sm text-ink">
              <p className="font-semibold">
                Курс {formatRate(rateCheck.from)} → {formatRate(rateCheck.to)}. Все цены на сайте пересчитаются.
              </p>
              {rateCheck.example && (
                <p className="mt-1">
                  {rateCheck.example.name}: {formatMoney(rateCheck.example.before)} →{" "}
                  <span className="font-semibold">{formatMoney(rateCheck.example.after)}</span>
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => save(rateCheck.to)}
                  className="h-10 rounded-full bg-brand px-4 font-display text-sm font-semibold text-white hover:bg-brand-strong"
                >
                  Да, сменить курс
                </button>
                <button
                  type="button"
                  onClick={() => setRateCheck(null)}
                  className="h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-bg"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}

          <label className={labelClass}>
            Скидка студентам по коду, %
            <input
              type="number"
              min={0}
              max={90}
              className={`tabular ${inputClass} sm:max-w-[200px]`}
              value={form.studentDiscount}
              onChange={(e) => set("studentDiscount", e.target.value)}
            />
            <span className="text-xs font-normal text-muted">
              Одна на все товары. Студент с кодом получает её вместо скидки товара, если она больше. Скидки не складываются.
            </span>
          </label>

          {error && (
            <p role="alert" className="rounded-[10px] bg-danger/10 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="h-11 rounded-full bg-brand px-6 font-display text-sm font-semibold text-white hover:bg-brand-strong disabled:opacity-60"
            >
              {saving ? "Сохраняем…" : "Сохранить"}
            </button>
            {saved && (
              <span role="status" className="text-sm font-medium text-save-strong">
                Сохранено
              </span>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
