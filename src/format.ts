import type { Measure } from "@/pipeline/schema";

const COST_DECIMALS = 6;
const MS_PER_SECOND = 1_000;

export const formatCost = (costUsd: number) => `$${costUsd.toFixed(COST_DECIMALS)}`;

export const formatDuration = (durationMs: number) =>
  durationMs < MS_PER_SECOND ? `${durationMs}ms` : `${(durationMs / MS_PER_SECOND).toFixed(1)}s`;

export function formatMeasure({ amount, unit, note }: Measure): string {
  const quantity = [amount, unit].filter((part) => part !== null).join(" ");
  if (!note || note === quantity) return quantity;
  return quantity ? `${quantity} (${note})` : note;
}
