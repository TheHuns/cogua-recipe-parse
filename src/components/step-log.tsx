import { Tag, type TagTone } from "@/components/ui/tag";
import { INJECTED_LABEL } from "@/constants/faults";
import type { Step } from "@/db/run-store";
import { formatCost, formatDuration } from "@/format";

const KIND_LABELS: Record<Step["kind"], string> = {
  extract: "Extract",
  check: "Check",
  repair: "Repair",
  retry: "Retry",
  audit: "Final audit",
};

const OUTCOMES: Record<Step["outcome"], { label: string; tone: TagTone }> = {
  passed: { label: "Passed", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  flagged: { label: "Flagged", tone: "warning" },
};

function StepText({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;

  return (
    <details className="mt-2">
      <summary className="w-fit cursor-pointer text-sm font-bold text-navy">{title}</summary>
      <pre className="mt-2 max-h-80 overflow-auto rounded-card border border-divider bg-page p-3 text-xs whitespace-pre-wrap wrap-anywhere">
        {text}
      </pre>
    </details>
  );
}

function StepNotes({ title, notes, className }: { title: string; notes: string[]; className: string }) {
  if (notes.length === 0) return null;

  return (
    <div className={`mt-2 text-sm wrap-anywhere ${className}`}>
      <p className="font-bold">{title}</p>
      <ul className="list-disc pl-5">
        {notes.map((note, index) => (
          <li key={index}>{note}</li>
        ))}
      </ul>
    </div>
  );
}

function StepItem({ step }: { step: Step }) {
  const { sequence, attempt, kind, injected, outcome, errors, fixes, tokensIn, tokensOut, costUsd, durationMs } = step;
  const { label, tone } = OUTCOMES[outcome];

  return (
    <li className="border-t border-divider py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-bold text-heading">
          {sequence}. {KIND_LABELS[kind]}
        </span>
        <Tag tone={tone}>{label}</Tag>
        {injected && <Tag tone="neutral">{INJECTED_LABEL}</Tag>}
        <span className="text-sm text-muted tabular-nums sm:ml-auto">
          Attempt {attempt}, {formatDuration(durationMs)}
          {tokensIn > 0 && `, ${tokensIn} in / ${tokensOut} out, ${formatCost(costUsd)}`}
        </span>
      </div>
      <StepNotes title="Fixed" notes={fixes} className="text-good" />
      <StepNotes title={outcome === "flagged" ? "Flagged" : "Errors"} notes={errors} className="text-alert" />
      <StepText title="Prompt" text={step.prompt} />
      <StepText title="Raw response" text={step.rawResponse} />
    </li>
  );
}

export function StepLog({ steps }: { steps: Step[] }) {
  return (
    <ol role="log" aria-label="Steps">
      {steps.map((step) => (
        <StepItem key={step.id} step={step} />
      ))}
    </ol>
  );
}
