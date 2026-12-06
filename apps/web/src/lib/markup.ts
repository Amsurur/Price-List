// Markup ladder text in the admin ("50, 30, 20, 10" ↔ [50, 30, 20, 10]).
// Parsing and display only — the step and suggested price are computed by
// the API (apps/api/src/common/markup.ts).

export const DEFAULT_MARKUP_STEPS = [50, 30, 20, 10];
const STEP_MAX = 500;

export function stepsToText(steps: number[]): string {
  return steps.join(", ");
}

// "50, 30, 20, 10" / "50 30 20 10" / "+50%, +30%" → [50, 30, 20, 10].
// Null when empty, more than 12 steps, or any step isn't a whole 0–500.
export function parseSteps(text: string): number[] | null {
  const parts = text
    .split(/[\s,;/]+/)
    .map((p) => p.replace(/[+%]/g, ""))
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 12) return null;
  const steps = parts.map(Number);
  if (steps.some((s) => !Number.isInteger(s) || s < 0 || s > STEP_MAX)) return null;
  return steps;
}

// [50, 30, 20, 10] → "+50% → +30% → +20% → +10%".
export function ladderLabel(steps: number[]): string {
  return steps.map((s) => `+${s}%`).join(" → ");
}
