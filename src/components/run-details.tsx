import type { RunView } from "@/client/run-view";
import { RecipeTable } from "@/components/recipe-table";
import { RunStatus } from "@/components/run-status";
import { StepLog } from "@/components/step-log";
import { Card } from "@/components/ui/card";
import { Tag } from "@/components/ui/tag";
import { FAULT_LABELS, INJECTED_LABEL, type FaultId } from "@/constants/faults";
import { MODELS, type ModelId } from "@/constants/models";
import { formatCost, formatDuration } from "@/format";

// Saved runs can name a model or fault that has since been removed.
const getModelLabel = (model: string) => MODELS[model as ModelId]?.label ?? model;
const getFaultLabel = (fault: string) => FAULT_LABELS[fault as FaultId] ?? fault;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-score text-4xl font-light text-heading tabular-nums">{value}</dd>
    </div>
  );
}

function RunSummary({ run }: { run: RunView }) {
  const { recipeLabel, status, model, injectedFault, reviewReasons, totalCostUsd, totalDurationMs, inputText } = run;

  return (
    <Card title={recipeLabel} action={<RunStatus status={status} />}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
        {getModelLabel(model)}
        {injectedFault && (
          <Tag tone="neutral">
            {INJECTED_LABEL} {getFaultLabel(injectedFault)}
          </Tag>
        )}
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-12 gap-y-4">
        <Stat label="Cost" value={formatCost(totalCostUsd)} />
        {totalDurationMs !== null && <Stat label="Time" value={formatDuration(totalDurationMs)} />}
      </dl>
      {reviewReasons.length > 0 && (
        <ul className="mt-4 list-disc rounded-card border border-alert bg-warning-tint py-3 pr-4 pl-8 text-alert wrap-anywhere">
          {reviewReasons.map((reason, index) => (
            <li key={index}>{reason}</li>
          ))}
        </ul>
      )}
      <details className="mt-4">
        <summary className="w-fit cursor-pointer text-sm font-bold text-navy">Original text</summary>
        <p className="mt-2 text-sm whitespace-pre-wrap wrap-anywhere">{inputText}</p>
      </details>
    </Card>
  );
}

export function RunDetails({ run }: { run: RunView }) {
  const { status, steps, recipe } = run;
  const isWaiting = status === "running" || steps === null;

  return (
    <div className="min-w-0 space-y-6">
      <RunSummary run={run} />
      <Card title="Step log">
        <StepLog steps={steps ?? []} />
        {isWaiting && (
          <p role="status" className="mt-4 text-muted motion-safe:animate-pulse">
            {steps === null ? "Loading steps…" : "Working on the next step…"}
          </p>
        )}
      </Card>
      {recipe && (
        <Card title="Clean recipe">
          <RecipeTable recipe={recipe} />
        </Card>
      )}
    </div>
  );
}
