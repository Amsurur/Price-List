// Client-side parsing for the bulk product upload screen. No React here —
// pure functions that turn an uploaded file into rows the review screen can
// render and edit before anything is sent to the API.
import ExcelJS from "exceljs";
import Papa from "papaparse";
import type { ProductColor, ProductConfig, ProductInput, ProductSpec } from "./types";
import { parseUsd } from "./usd";

export interface ParsedProductRow {
  // Client-only key for React lists/editing — never sent to the API.
  id: string;
  data: ProductInput;
  // Set for rows of a purchase sheet (what was bought, how many, at what
  // landed cost) — saved as a stock batch of an "own" product.
  purchase?: PurchaseLine;
}

export interface PurchaseLine {
  qty: number;
  // Landed cost per unit in US cents: purchase price + per-unit expense.
  costUsdCents: number;
  // 'YYYY-MM-DD' when the sheet has a date column; otherwise the upload's.
  receivedAt?: string;
}

export class ParseError extends Error {}

// Fixed template headers (Russian, matching the rest of the admin UI) for
// .xlsx/.csv uploads. .json uploads use the same field names as ProductInput
// instead, since that's "our own" product shape.
const TEMPLATE_HEADERS = [
  "Название",
  "Бренд",
  "Категория",
  "Теги",
  "Цена, $",
  "Скидка для всех, %",
  "Остаток",
  "Описание",
  "Характеристики",
  "Активен",
] as const;

function newRowId(): string {
  return crypto.randomUUID();
}

function toBoolean(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || value === "") return fallback;
  const s = String(value).trim().toLowerCase();
  if (["да", "true", "1", "yes"].includes(s)) return true;
  if (["нет", "false", "0", "no"].includes(s)) return false;
  return fallback;
}

// Same normalization ProductForm applies on submit (product-form.tsx:86-89).
function toTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

function toNumber(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// A dollar amount from a cell (389.99 as a number, or "389,99" / "$389.99" as
// text) → cents. -1 when it isn't a valid amount, so the review screen flags it.
function toCents(value: unknown): number {
  if (value === undefined || value === null || value === "") return 0;
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : -1;
  }
  return parseUsd(String(value)) ?? -1;
}

function toText(value: unknown): string | undefined {
  const s = value === undefined || value === null ? "" : String(value).trim();
  return s.length > 0 ? s : undefined;
}

// "Экран: 13.6″; Вес: 1.2 кг" → spec rows. Lines or semicolons separate rows.
function toSpecs(value: unknown): ProductSpec[] {
  const text = toText(value);
  if (!text) return [];
  return text
    .split(/[;\n]/)
    .map((part) => {
      const i = part.indexOf(":");
      return i > 0 ? { label: part.slice(0, i).trim(), value: part.slice(i + 1).trim() } : null;
    })
    .filter((s): s is ProductSpec => Boolean(s && s.label && s.value));
}

function jsonList<T>(value: unknown): T[] | undefined {
  return Array.isArray(value) ? (value as T[]) : undefined;
}

function fromTemplateRow(row: Record<string, unknown>): ProductInput {
  // Older templates had "Цена" in somoni. Refuse it rather than read 3500c as
  // $3500 — a tenfold price is worse than an honest error.
  if (!("Цена, $" in row) && "Цена" in row) {
    throw new ParseError("Укажите цену в долларах: столбец «Цена, $». Скачайте новый шаблон.");
  }
  return {
    name: toText(row["Название"]) ?? "",
    brand: toText(row["Бренд"]),
    category: toText(row["Категория"]),
    tags: toTags(row["Теги"]),
    priceUsdCents: toCents(row["Цена, $"]),
    // Older templates named this column "Скидка для студентов, %".
    salePercent: toNumber(row["Скидка для всех, %"] ?? row["Скидка для студентов, %"], 0),
    stock: toNumber(row["Остаток"], 0),
    description: toText(row["Описание"]),
    specs: toSpecs(row["Характеристики"]),
    active: toBoolean(row["Активен"], true),
    images: [],
  };
}

function fromJsonRow(row: Record<string, unknown>): ProductInput {
  if (row.priceUsdCents === undefined && row.price !== undefined) {
    throw new ParseError("Укажите цену в долларах: поле priceUsdCents (в центах, $389.99 → 38999).");
  }
  return {
    name: toText(row.name) ?? "",
    brand: toText(row.brand),
    category: toText(row.category),
    tags: toTags(row.tags),
    priceUsdCents: toNumber(row.priceUsdCents, 0),
    salePercent: toNumber(row.salePercent, 0),
    stock: toNumber(row.stock, 0),
    description: toText(row.description),
    active: row.active === undefined ? true : Boolean(row.active),
    images: Array.isArray(row.images) ? row.images.map(String) : [],
    // JSON is "our own" shape, so options pass through as-is; the API
    // validates them.
    colors: jsonList<ProductColor>(row.colors),
    configs: jsonList<ProductConfig>(row.configs),
    specs: jsonList<ProductSpec>(row.specs) ?? toSpecs(row.specs),
  };
}

export async function parseProductsFile(file: File): Promise<ParsedProductRow[]> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "json") return parseJsonFile(file);
  if (ext === "csv") return parseCsvFile(file);
  if (ext === "xlsx") return parseXlsxFile(file);
  throw new ParseError("Поддерживаются только файлы .xlsx, .csv и .json");
}

async function parseJsonFile(file: File): Promise<ParsedProductRow[]> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ParseError("Файл повреждён — это не корректный JSON");
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new ParseError("JSON должен содержать список товаров");
  }
  return parsed.map((row) => ({
    id: newRowId(),
    data: fromJsonRow(row as Record<string, unknown>),
  }));
}

async function parseCsvFile(file: File): Promise<ParsedProductRow[]> {
  const text = await file.text();
  const result = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: true,
  });
  if (result.errors.length > 0) {
    throw new ParseError("Не удалось прочитать CSV-файл");
  }
  if (result.data.length === 0) {
    throw new ParseError("В файле нет строк с товарами");
  }
  return result.data.map((row) => ({ id: newRowId(), data: fromTemplateRow(row) }));
}

// A cell's plain value: formulas give their computed result, rich text its
// text, dates stay Dates.
function cellValue(value: unknown): unknown {
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const v = value as { result?: unknown; richText?: { text: string }[]; text?: unknown };
    if ("result" in v) return cellValue(v.result);
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join("");
    if (v.text !== undefined) return v.text;
  }
  return value;
}

// ---- Purchase sheets ----
// The owner's own Excel: "№ · Наименование · pcs · aed · usd · total ·
// Расход · …", or "Дата · Категория · Наименование · Кличеств · Цена Пос".
// Recognised by having a name column plus a quantity column plus a cost
// column, in any order; headers are matched loosely.

// UAE dirham is pegged to the dollar.
const AED_PER_USD = 3.665;

type PurchaseField = "name" | "qty" | "usd" | "aed" | "expense" | "price" | "category" | "date";

const PURCHASE_HEADERS: [PurchaseField, string[]][] = [
  ["name", ["наименование", "название", "модель", "товар", "name"]],
  ["qty", ["pcs", "кол-во", "количество", "кличеств", "шт", "qty"]],
  ["usd", ["usd", "цена пос", "закупка", "cost"]],
  ["aed", ["aed", "дирхам"]],
  ["expense", ["расход"]],
  ["price", ["цена продажи", "продажа", "на витрине", "price"]],
  ["category", ["категория"]],
  ["date", ["дата"]],
];

function normHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, " ");
}

function purchaseField(header: string): PurchaseField | null {
  const h = normHeader(header);
  if (!h) return null;
  // "СумРасход" is the expense × quantity total, not per unit.
  if (h.startsWith("сум")) return null;
  for (const [field, names] of PURCHASE_HEADERS) {
    if (names.some((n) => h === n || h.startsWith(n))) return field;
  }
  return null;
}

function num(value: unknown): number | null {
  const v = cellValue(value);
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.trim().replace(/\s/g, "").replace(",", ".").replace(/^\$/, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toDay(value: unknown): string | undefined {
  const v = cellValue(value);
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    // Excel dates come in as UTC midnight.
    return v.toISOString().slice(0, 10);
  }
  if (typeof v === "string") {
    const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(v.trim());
    if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim();
  }
  return undefined;
}

function parsePurchaseSheet(
  sheet: ExcelJS.Worksheet,
  headers: string[],
): ParsedProductRow[] | null {
  const cols = new Map<PurchaseField, number>();
  const blankCols: number[] = [];
  const lastCol = Math.max(sheet.columnCount, headers.length - 1);
  for (let c = 1; c <= lastCol; c++) {
    const field = purchaseField(headers[c] ?? "");
    if (field && !cols.has(field)) cols.set(field, c);
    else if (!normHeader(headers[c] ?? "")) blankCols.push(c);
  }
  if (!cols.has("name") || !cols.has("qty") || !(cols.has("usd") || cols.has("aed"))) {
    return null;
  }

  const rows: ParsedProductRow[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const at = (field: PurchaseField) => {
      const c = cols.get(field);
      return c ? row.getCell(c).value : undefined;
    };
    const name = toText(cellValue(at("name")));
    const qty = num(at("qty"));
    if (!name || qty === null || qty <= 0) return; // blank or summary rows

    const usd = num(at("usd")) ?? (num(at("aed")) ?? 0) / AED_PER_USD;
    const cost = usd + (num(at("expense")) ?? 0);
    const costUsdCents = Math.round(cost * 100);

    // Sale price: a named column, or else the last unnamed column that isn't
    // just the landed cost again (the sheet often repeats usd + expense).
    let price = num(at("price"));
    if (price === null) {
      for (const c of [...blankCols].reverse()) {
        const v = num(row.getCell(c).value);
        if (v !== null && Math.abs(Math.round(v * 100) - costUsdCents) > 1) {
          price = v;
          break;
        }
      }
    }

    rows.push({
      id: newRowId(),
      data: {
        name,
        category: toText(cellValue(at("category"))),
        priceUsdCents: price !== null && price >= 0 ? Math.round(price * 100) : 0,
        kind: "own",
        // No photos yet — hidden until the owner adds them.
        active: false,
        images: [],
      },
      purchase: {
        qty: Math.round(qty),
        costUsdCents,
        receivedAt: toDay(at("date")),
      },
    });
  });
  return rows;
}

async function parseXlsxFile(file: File): Promise<ParsedProductRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new ParseError("В файле нет ни одного листа");
  }

  const headers: string[] = [];
  sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber] = String(cellValue(cell.value) ?? "").trim();
  });

  const purchase = parsePurchaseSheet(sheet, headers);
  if (purchase) {
    if (purchase.length === 0) throw new ParseError("В файле нет строк с товарами");
    return purchase;
  }

  const rows: ParsedProductRow[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const record: Record<string, unknown> = {};
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const header = headers[colNumber];
      if (header) record[header] = cellValue(cell.value);
    });
    if (Object.keys(record).length > 0) {
      rows.push({ id: newRowId(), data: fromTemplateRow(record) });
    }
  });

  if (rows.length === 0) {
    throw new ParseError("В файле нет строк с товарами");
  }
  return rows;
}

// Generates and downloads a starter .xlsx with the fixed headers + one
// example row, so the owner doesn't have to guess the column names.
export async function downloadProductsTemplate(): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Товары");
  sheet.addRow([...TEMPLATE_HEADERS]);
  sheet.addRow([
    "Ноутбук Lenovo IdeaPad 3",
    "Lenovo",
    "Ноутбуки",
    "ноутбук, для учёбы",
    389.99,
    5,
    3,
    "Лёгкий ноутбук для учёбы",
    "Процессор: Ryzen 5; Память: 16 ГБ; Экран: 15.6″",
    "Да",
  ]);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((col) => {
    col.width = 24;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "шаблон-товаров.xlsx";
  link.click();
  URL.revokeObjectURL(url);
}
