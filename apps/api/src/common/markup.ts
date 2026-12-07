// Markup ladder for "own" stock (documents/13-inventory-markup.md).
// A batch starts on the first step of its ladder and moves one step down each
// calendar month after arrival, resting on the last. The step only SUGGESTS a
// storefront price; the admin confirms it. Dependency-free like pricing.ts.

export const DEFAULT_MARKUP_STEPS = [50, 30, 20, 10];
export const MARKUP_STEP_MAX = 500;

export interface LadderBatch {
  // 'YYYY-MM-DD'
  receivedAt: string;
  markupSteps: number[];
}

export interface Step {
  index: number;
  percent: number;
}

function parseDay(day: string): { y: number; m: number; d: number } {
  const [y, m, d] = day.split('-').map(Number);
  return { y, m, d };
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

// Same day N months later, clamped to the month's last day (Jan 31 → Feb 28).
export function addMonths(day: string, months: number): string {
  const { y, m, d } = parseDay(day);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`;
}

// Today as 'YYYY-MM-DD' in the shop's local time.
export function today(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// How many full months have passed since arrival (0 on arrival day).
function monthsElapsed(receivedAt: string, on: string): number {
  let n = 0;
  while (addMonths(receivedAt, n + 1) <= on) n++;
  return n;
}

export function currentStep(batch: LadderBatch, on: string): Step {
  const steps = batch.markupSteps.length
    ? batch.markupSteps
    : DEFAULT_MARKUP_STEPS;
  const index = Math.min(monthsElapsed(batch.receivedAt, on), steps.length - 1);
  return { index, percent: steps[index] };
}

// The day the next (lower) step starts, or null when already on the last.
export function nextDeadline(batch: LadderBatch, on: string): string | null {
  const steps = batch.markupSteps.length
    ? batch.markupSteps
    : DEFAULT_MARKUP_STEPS;
  const { index } = currentStep(batch, on);
  if (index >= steps.length - 1) return null;
  return addMonths(batch.receivedAt, index + 1);
}

// Cost × (1 + step) × (1 + student discount): the student discount sits on
// top of the step so a student with a code pays roughly the step price.
// $200 at +50% with a 10% student discount → $330.
export function suggestedPriceUsdCents(
  costUsdCents: number,
  stepPercent: number,
  studentDiscount: number,
): number {
  return Math.round(
    (costUsdCents * (100 + stepPercent) * (100 + studentDiscount)) / 10000,
  );
}

export interface LadderStep {
  index: number;
  percent: number;
  // First day this step applies ('YYYY-MM-DD').
  startsOn: string;
  // Storefront price this step suggests (cost × step × student discount).
  suggestedUsdCents: number;
}

// Every step of a batch's ladder with its start day and suggested price —
// the row of the owner's Excel sheet ("Цена 50% … Дедлайн … Цена 30% …").
export function ladderSteps(
  batch: LadderBatch & { costUsdCents: number },
  studentDiscount: number,
): LadderStep[] {
  const steps = batch.markupSteps.length
    ? batch.markupSteps
    : DEFAULT_MARKUP_STEPS;
  return steps.map((percent, index) => ({
    index,
    percent,
    startsOn: addMonths(batch.receivedAt, index),
    suggestedUsdCents: suggestedPriceUsdCents(
      batch.costUsdCents,
      percent,
      studentDiscount,
    ),
  }));
}

// Clean an entered ladder: whole numbers 0–500, junk dropped; empty → default.
export function normalizeSteps(steps: number[]): number[] {
  const clean = steps
    .filter((s) => Number.isFinite(s))
    .map((s) => Math.min(MARKUP_STEP_MAX, Math.max(0, Math.round(s))));
  return clean.length ? clean : [...DEFAULT_MARKUP_STEPS];
}

export interface FifoBatch {
  id: string;
  receivedAt: string;
  createdAt: Date;
  qtyLeft: number;
}

export interface FifoTake {
  batchId: string;
  qty: number;
}

// Oldest batches in first-out order: by arrival day, then by when entered.
export function fifoOrder<T extends FifoBatch>(batches: T[]): T[] {
  return [...batches].sort(
    (a, b) =>
      a.receivedAt.localeCompare(b.receivedAt) ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

// Which batches a sale of `qty` takes from, oldest first. Null when the
// quantity isn't positive or there isn't enough stock.
export function allocateFifo(
  batches: FifoBatch[],
  qty: number,
): FifoTake[] | null {
  if (!Number.isInteger(qty) || qty <= 0) return null;
  const takes: FifoTake[] = [];
  let left = qty;
  for (const b of fifoOrder(batches)) {
    if (left === 0) break;
    if (b.qtyLeft <= 0) continue;
    const take = Math.min(b.qtyLeft, left);
    takes.push({ batchId: b.id, qty: take });
    left -= take;
  }
  return left === 0 ? takes : null;
}
