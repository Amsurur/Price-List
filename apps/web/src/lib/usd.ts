// Dollar prices in the admin. The owner types dollars ("389.99"); the API
// stores cents (38999) and converts to somoni at the rate from Настройки.
// The rate travels as somoni per $1 ×100 (9.70 → 970) so it stays an integer.

// "389.99", "389,99", "$389" → cents. Null if it isn't a non-negative amount
// with at most two decimals.
export function parseUsd(text: string): number | null {
  const s = text.trim().replace(/^\$/, "").replace(",", ".").replace(/\s/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

// 38999 → "389.99", 35000 → "350". For input fields.
export function centsToInput(cents: number): string {
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  return frac ? `${whole}.${String(frac).padStart(2, "0")}` : String(whole);
}

// 38999 → "$389.99", 35000 → "$350".
export function formatUsd(cents: number): string {
  return `$${centsToInput(cents)}`;
}

// "9.7" / "9,70" → 970. Null if not a number with at most two decimals.
export function parseRate(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

// 970 → "9.7", 1000 → "10".
export function formatRate(x100: number): string {
  return String(x100 / 100);
}

export const RATE_MIN_X100 = 500;
export const RATE_MAX_X100 = 2000;

// Display-only preview of the API's conversion (apps/api/src/common/pricing.ts
// toSomoni), so the admin sees the somoni price while typing. The API remains
// the only source of truth for prices shown to students and saved on
// reservations.
export function previewSomoni(cents: number, rateX100: number): number {
  return Math.round((cents * rateX100) / 10000);
}
