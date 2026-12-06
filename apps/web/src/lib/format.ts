// One place for money formatting so the currency symbol is consistent
// everywhere. Prices are in somoni ("c").

// Prices are whole integers. Group thousands; no decimals.
export function formatMoney(amount: number): string {
  return `${amount.toLocaleString("ru")}c`;
}

// 'YYYY-MM-DD' → '01.12.2026'. Calendar days only, so no timezone shifts.
export function formatDay(day: string): string {
  const [y, m, d] = day.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

// Today as 'YYYY-MM-DD' in the browser's local time (for date inputs).
export function todayDay(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
