// Shared types matching the API's product response (apps/api ProductView).
// Prices are entered in US dollars (stored as cents) and shown in somoni,
// converted by the API at the rate from Настройки. salePercent is 0–90.

// A colour option: extraPrice (USD cents) adds to the base price; images are a subset of
// the product's photos shown when this colour is picked.
export interface ProductColor {
  name: string;
  hex: string;
  extraPrice: number;
  images: string[];
  // This colour's own stock; null/absent means it shares the product's.
  stock?: number | null;
}

export interface ProductConfig {
  label: string;
  // USD cents.
  extraPrice: number;
}

// An option as the API returns it: its extra also converted to somoni.
export type PricedColor = ProductColor & { extraSomoni: number };
export type PricedConfig = ProductConfig & { extraSomoni: number };

export interface ProductSpec {
  label: string;
  value: string;
}

// The API's price for one colour × configuration pick.
export interface VariantPrice {
  color: string | null;
  config: string | null;
  price: number;
  memberPrice: number;
  saving: number;
}

// What the student picked on the product page, with its API price.
export interface Selection {
  color: string | null;
  config: string | null;
  price: VariantPrice;
}

// "own": bought in and kept in stock — batches, markup ladder, no sale.
// "market": ordered on demand, priced by hand.
export type ProductKind = "own" | "market";

export interface Product {
  id: string;
  kind: ProductKind;
  name: string;
  description: string | null;
  category: string | null;
  brand: string | null;
  tags: string[];
  // Regular price in USD cents ($389.99 → 38999).
  priceUsdCents: number;
  // The product's one discount, for everyone ("Акция"). A student with a code
  // gets the shop-wide student discount instead when it is bigger.
  salePercent: number;
  // "Кому подойдёт" labels.
  audience: string[];
  stock: number;
  // Photo URLs in display order; the first is the cover shown on the card.
  images: string[];
  active: boolean;
  // Manual display order set via admin drag-and-drop; lower sorts first.
  sortOrder: number;
  colors: PricedColor[];
  configs: PricedConfig[];
  specs: ProductSpec[];
  createdAt: string;
  updatedAt: string;
  // Computed by the API (never recompute discount maths in the web app).
  // listPrice/memberPrice/saving are somoni, for the default pick (first options).
  listPrice: number;
  memberPrice: number;
  saving: number;
  stockLabel: string | null;
  // Units reserved (not cancelled) in the last 90 days.
  popularity: number;
  variants: VariantPrice[];
}

// Fields the admin form sends when creating or editing a product.
export interface ProductInput {
  name: string;
  description?: string;
  category?: string;
  brand?: string;
  tags?: string[];
  // USD cents.
  priceUsdCents: number;
  salePercent?: number;
  audience?: string[];
  stock?: number;
  kind?: ProductKind;
  // Markup ladder for new batches, % per month, e.g. [50, 30, 20, 10].
  markupSteps?: number[];
  images?: string[];
  active?: boolean;
  colors?: ProductColor[];
  configs?: ProductConfig[];
  specs?: ProductSpec[];
}

// One row's outcome from POST /products/bulk (apps/api ProductsService.bulkCreate).
export interface BulkCreateResult {
  index: number;
  status: "created" | "error";
  product?: Product;
  error?: string;
}

// Matches the API's StudentCode entity.
export interface StudentCode {
  id: string;
  code: string;
  studentName: string | null;
  // Legacy per-code bonus. No longer used in pricing: every code gets the
  // shop-wide student discount from Настройки.
  extraDiscount: number | null;
  active: boolean;
  note: string | null;
  usesCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

// Fields the admin form sends when generating or editing a code.
export interface StudentCodeInput {
  studentName?: string;
  extraDiscount?: number | null;
  note?: string;
  active?: boolean;
}

export interface BatchStudentCodeInput {
  count: number;
  extraDiscount?: number | null;
  note?: string;
}

// The storefront's code-entry result — only what's needed to unlock pricing,
// never the full student_codes table.
export type ValidateCodeResult =
  | { ok: false; reason: "empty" | "invalid" | "disabled" }
  | { ok: true; studentName: string | null; extraDiscount: number | null };

export type ReservationStatus = "new" | "contacted" | "ready" | "completed" | "cancelled";

// Matches the API's ReservationView (the entity plus the joined code string).
export interface Reservation {
  id: string;
  codeId: string | null;
  code: string;
  studentName: string | null;
  studentContact: string;
  productId: string | null;
  productName: string;
  // Snapshot of the picked colour / configuration, e.g. "Серебристый · 16/512".
  variant: string | null;
  color: string | null;
  config: string | null;
  unitPrice: number;
  // Somoni per $1 ×100 when it was made; null on older reservations.
  usdRateX100: number | null;
  quantity: number;
  status: ReservationStatus;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  // Picked-up reservations of an "own" product: was the sale recorded, and if
  // not, what to pre-fill (quantity and the quoted price in US cents).
  saleRecorded: boolean;
  saleDraft: { qty: number; unitPriceUsdCents: number } | null;
}

// Fields the storefront's Reserve form sends when creating a reservation.
// `code` is optional — omitted, the reservation is priced at regular price.
export interface ReservationInput {
  code?: string;
  productId: string;
  color?: string;
  config?: string;
  studentName?: string;
  studentContact: string;
  quantity?: number;
  note?: string;
}

// Matches the API's AnalyticsSummary (GET /analytics/summary).
export interface AnalyticsSummary {
  days: number;
  totalViews: number;
  uniqueVisitors: number;
  topPaths: { path: string; views: number }[];
  daily: { date: string; views: number; uniqueVisitors: number }[];
}

// Matches the API's ShopSettings (GET /settings). Shown on the storefront.
export interface ShopSettings {
  address: string | null;
  phone: string | null;
  // Username without the @.
  telegram: string | null;
  hours: string | null;
  holdDays: number;
  // Student discount %, the same for every product (instead of the sale when
  // it is bigger, never added to it).
  studentDiscount: number;
  // Somoni per $1 ×100 (9.70 → 970).
  usdRateX100: number;
  mapUrl: string | null;
}

export type ShopSettingsInput = Partial<ShopSettings>;

export interface TelegramStatus {
  configured: boolean;
  chats: number;
}

// ---- Own stock (apps/api/src/inventory) — admin only ----

export interface MarkupStep {
  index: number;
  percent: number;
}

export interface StockBatch {
  id: string;
  // 'YYYY-MM-DD'
  receivedAt: string;
  qtyIn: number;
  qtyLeft: number;
  costUsdCents: number;
  markupSteps: number[];
  step: MarkupStep;
  // Day the next (lower) step starts; null on the last step.
  nextDeadline: string | null;
  // Cost × (1 + step) × (1 + student discount), computed by the API.
  suggestedUsdCents: number;
  hasSales: boolean;
  // Every step with its start day and suggested price (the Excel row).
  ladder: LadderStep[];
}

export interface LadderStep {
  index: number;
  percent: number;
  // 'YYYY-MM-DD'
  startsOn: string;
  suggestedUsdCents: number;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: string | null;
  image: string | null;
  active: boolean;
  kind: ProductKind;
  markupSteps: number[];
  priceUsdCents: number;
  stock: number;
  // Oldest first.
  batches: StockBatch[];
  // The oldest batch still in stock; drives the suggested price.
  current: StockBatch | null;
  needsDrop: boolean;
  stockValueUsdCents: number;
}

export interface StockBatchInput {
  receivedAt: string;
  qty: number;
  costUsdCents: number;
  markupSteps?: number[];
}

export interface StockBatchUpdate {
  receivedAt?: string;
  qtyIn?: number;
  costUsdCents?: number;
  markupSteps?: number[];
}

export interface SaleInput {
  qty: number;
  unitPriceUsdCents: number;
  soldAt?: string;
  note?: string;
  reservationId?: string;
}

export interface Sale {
  id: string;
  productId: string | null;
  batchId: string | null;
  reservationId: string | null;
  productName: string;
  qty: number;
  unitPriceUsdCents: number;
  costUsdCents: number;
  soldAt: string;
  note: string | null;
  createdAt: string;
  profitUsdCents: number;
}

export interface MoneySummary {
  month: string;
  stockValueUsdCents: number;
  cashUsdCents: number;
  capitalUsdCents: number;
  revenueUsdCents: number;
  costUsdCents: number;
  profitUsdCents: number;
  unitsSold: number;
}

// One line of a purchase sheet (POST /inventory/receive).
export interface ReceiveItemInput {
  name: string;
  category?: string;
  brand?: string;
  description?: string;
  images?: string[];
  active?: boolean;
  // Storefront price for a new product; an existing product keeps its own.
  priceUsdCents: number;
  qty: number;
  costUsdCents: number;
  receivedAt: string;
}

export interface ReceiveResult {
  index: number;
  // created: new own product with this batch; added: batch added to an
  // existing own product with the same name.
  status: "created" | "added" | "error";
  productId?: string;
  error?: string;
}
