import { formatMoney } from "@/lib/format";
import type { AppliedCode } from "@/lib/use-applied-code";
import type { Product } from "@/lib/types";

// A product's discount is always priced by the API: its sale for everyone
// without a code, the student discount instead with one (if bigger).
export function hasDiscount(product: Product): boolean {
  return product.saving > 0;
}

export function discountPercent(product: Pick<Product, "listPrice" | "saving">): number {
  return product.listPrice > 0 ? Math.round((product.saving / product.listPrice) * 100) : 0;
}

export function DiscountBadge({ product }: { product: Product }) {
  if (!hasDiscount(product)) return null;
  return (
    <span className="tabular rounded-full bg-save px-2.5 py-1 text-xs font-bold text-white">
      −{discountPercent(product)}%
    </span>
  );
}

// Compact price for cards: old price struck through, member price in green.
export function ProductPrice({
  product,
  size = "md",
}: {
  product: Product;
  size?: "md" | "lg";
}) {
  const discounted = hasDiscount(product);
  const big = size === "lg" ? "text-4xl" : "text-xl";
  return (
    <div className="flex flex-col">
      {discounted && (
        <span className="tabular text-sm text-muted line-through">
          {formatMoney(product.listPrice)}
        </span>
      )}
      <span
        className={`tabular font-display font-bold tracking-tight ${big} ${
          discounted ? "text-save" : "text-ink"
        }`}
      >
        {formatMoney(discounted ? product.memberPrice : product.listPrice)}
      </span>
    </div>
  );
}

export function StockLabel({ product }: { product: Product }) {
  if (!product.stockLabel) return null;
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
        product.stock <= 0 ? "bg-danger/10 text-danger" : "bg-warn-tint text-warn"
      }`}
    >
      {product.stockLabel}
    </span>
  );
}

// Before a code is applied: tells shoppers what a student code would give,
// but only when it beats the product's own discount (they never add up).
export function StudentDiscountHint({
  product,
  appliedCode,
  studentDiscount,
}: {
  product: Product;
  appliedCode: AppliedCode | null;
  studentDiscount: number | undefined;
}) {
  if (appliedCode || !studentDiscount || studentDiscount <= product.salePercent) return null;
  return (
    <p className="text-xs text-muted">
      Студентам Softclub с кодом скидка{" "}
      <span className="font-medium text-ink">{studentDiscount}%</span>
    </p>
  );
}

export function SavingsPill({ product }: { product: Product }) {
  if (!hasDiscount(product)) return null;
  return (
    <span className="tabular inline-block w-fit rounded-full bg-save-tint px-2.5 py-1 text-xs font-semibold text-save-strong">
      Экономия {formatMoney(product.saving)}
    </span>
  );
}
