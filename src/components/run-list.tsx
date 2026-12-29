import type { RunView } from "@/client/run-view";
import { RunStatus } from "@/components/run-status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tag } from "@/components/ui/tag";
import { INJECTED_LABEL } from "@/constants/faults";
import { formatCost } from "@/format";

type RunGroupProps = {
  title: string;
  runs: RunView[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
};

function RunGroup({ title, runs, selectedKey, onSelect }: RunGroupProps) {
  if (runs.length === 0) return null;

  return (
    <div>
      <h3 className="mb-2 text-sm font-bold text-heading">
        {title} ({runs.length})
      </h3>
      <ul className="space-y-2">
        {runs.map(({ key, recipeLabel, status, injectedFault, totalCostUsd, createdAt }) => (
          <li key={key}>
            <button
              type="button"
              aria-pressed={key === selectedKey}
              className="w-full cursor-pointer rounded-card border border-border px-3 py-2.5 text-left transition-colors duration-200 hover:border-navy aria-pressed:border-navy aria-pressed:bg-blue-silver-tint"
              onClick={() => onSelect(key)}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-bold break-words text-heading">{recipeLabel}</span>
                <RunStatus status={status} />
              </span>
              <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted tabular-nums">
                {new Date(createdAt).toLocaleString()}
                <span>{formatCost(totalCostUsd)}</span>
                {injectedFault && <Tag tone="neutral">{INJECTED_LABEL}</Tag>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type RunListProps = {
  runs: RunView[];
  selectedKey: string | null;
  canClear: boolean;
  onSelect: (key: string) => void;
  onClear: () => void;
};

export function RunList({ runs, selectedKey, canClear, onSelect, onClear }: RunListProps) {
  const needsReview = runs.filter(({ status }) => status === "needs_review");
  const others = runs.filter(({ status }) => status !== "needs_review");
  const clearButton = (
    <Button variant="text" disabled={!canClear} onClick={onClear}>
      Clear runs
    </Button>
  );

  return (
    <Card title="Your runs" action={runs.length > 0 && clearButton}>
      {runs.length === 0 && <p className="text-muted">No runs yet.</p>}
      <div className="space-y-6">
        <RunGroup title="Needs a look" runs={needsReview} selectedKey={selectedKey} onSelect={onSelect} />
        <RunGroup title="Other runs" runs={others} selectedKey={selectedKey} onSelect={onSelect} />
      </div>
    </Card>
  );
}
