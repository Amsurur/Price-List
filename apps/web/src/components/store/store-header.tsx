"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Seal } from "@/components/seal";
import { CheckIcon, HeartIcon, KeyIcon, SearchIcon } from "@/components/ui/icons";
import { useSaved } from "@/lib/use-saved";
import { catalogHref } from "@/lib/categories";
import type { AppliedCode } from "@/lib/use-applied-code";
import { ThemeToggle } from "./theme-toggle";
import { OPEN_CODE_EVENT } from "./code-unlock-strip";

// Storefront header: logo, category chips, search, theme switch and the
// student's code pill (green once a code is applied). On a phone only the
// slim top bar sticks — logo, saved, code — and the category row scrolls
// away with the page; the theme switch lives in the footer there.
export function StoreHeader({
  categories,
  activeCategory = null,
  appliedCode,
  stickyOnPhone = true,
}: {
  categories: string[];
  activeCategory?: string | null;
  appliedCode: AppliedCode | null;
  // The product page has its own fixed bottom bar; one fixed bar is enough
  // on a small screen, so there the header scrolls away on a phone.
  stickyOnPhone?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const { ids: savedIds } = useSaved();

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/?q=${encodeURIComponent(q)}#catalog` : "/#catalog");
  }

  return (
    <header
      className={`top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md sm:sticky ${
        stickyOnPhone ? "sticky" : "relative"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-full">
          <Seal />
          <span className="font-display text-base font-bold tracking-tight text-ink sm:text-lg">
            Computerra<span className="text-brand">.store</span>
          </span>
        </Link>

        <form
          onSubmit={handleSearch}
          role="search"
          className="ml-4 hidden h-11 max-w-sm flex-1 items-center gap-2 rounded-full bg-bg px-4 md:flex"
        >
          <SearchIcon className="h-4 w-4 shrink-0 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск техники"
            aria-label="Поиск техники"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted focus-visible:outline-none"
          />
        </form>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/saved"
            aria-label={`Сохранённые товары: ${savedIds.length}`}
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-bg text-ink transition-colors hover:bg-sunken sm:h-11 sm:w-11"
          >
            <HeartIcon className="h-5 w-5" />
            {savedIds.length > 0 && (
              <span className="tabular absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">
                {savedIds.length}
              </span>
            )}
          </Link>
          <div className="hidden sm:block">
            <ThemeToggle />
          </div>
          <Link
            href="/#code"
            onClick={() => window.dispatchEvent(new Event(OPEN_CODE_EVENT))}
            className={`flex h-10 items-center gap-2 rounded-full px-2 text-sm font-semibold transition-colors sm:h-11 sm:px-4 ${
              appliedCode
                ? "bg-save-tint text-save-strong"
                : "bg-ink text-surface hover:bg-ink-soft"
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 items-center justify-center rounded-full ${
                appliedCode ? "bg-save text-white" : "bg-brand text-white"
              }`}
            >
              {appliedCode ? <CheckIcon className="h-3.5 w-3.5" /> : <KeyIcon className="h-3.5 w-3.5" />}
            </span>
            <span className="tabular hidden sm:inline">
              {appliedCode ? appliedCode.code : "Мой код"}
            </span>
            <span className="sr-only sm:hidden">
              {appliedCode ? `Код ${appliedCode.code} применён` : "Ввести код"}
            </span>
          </Link>
        </div>
      </div>

      <CategoryNav
        categories={categories}
        activeCategory={activeCategory}
        className="hidden sm:flex"
      />
    </header>
  );
}

// The phone's category row: right under the header, but not sticky, so it
// doesn't eat a fifth of a small screen while scrolling. Render it right
// after <StoreHeader>.
export function PhoneCategoryNav({
  categories,
  activeCategory = null,
}: {
  categories: string[];
  activeCategory?: string | null;
}) {
  return (
    <CategoryNav
      categories={categories}
      activeCategory={activeCategory}
      className="flex pt-3 sm:hidden"
    />
  );
}

function CategoryNav({
  categories,
  activeCategory,
  className,
}: {
  categories: string[];
  activeCategory: string | null;
  className: string;
}) {
  if (categories.length === 0) return null;
  return (
    <nav
      aria-label="Категории"
      className={`no-scrollbar mx-auto max-w-[1240px] gap-1.5 overflow-x-auto px-3 pb-3 sm:px-6 ${className}`}
    >
      <CategoryChip href={catalogHref()} active={activeCategory === null}>
        Все товары
      </CategoryChip>
      {categories.map((c) => (
        <CategoryChip key={c} href={catalogHref(c)} active={activeCategory === c}>
          {c}
        </CategoryChip>
      ))}
    </nav>
  );
}

function CategoryChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex h-9 shrink-0 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors ${
        active ? "bg-brand text-white" : "text-ink-soft hover:bg-bg hover:text-ink"
      }`}
    >
      {children}
    </Link>
  );
}
