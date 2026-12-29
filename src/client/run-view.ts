import type { RunEvent } from "@/api/run-stream";
import type { NewRunInput } from "@/client/api";
import type { Run, RunDetails, Step } from "@/db/run-store";
import type { Recipe } from "@/pipeline/schema";

/** `interrupted` exists only in the browser: the stream broke before a result arrived. */
export type RunViewStatus = Run["status"] | "interrupted";

/** One run on screen, whether it is streaming now or was loaded from history. */
export type RunView = Omit<Run, "id" | "visitorId" | "status"> & {
  /** The run ID for a saved run, or a temporary ID for one started on this page. */
  key: string;
  /** Started on this page, so its steps come from the stream. */
  isLive: boolean;
  status: RunViewStatus;
  /** Null until a saved run's details are loaded. */
  steps: Step[] | null;
  recipe: Recipe | null;
};

function toView({ id, recipeLabel, inputText, model, status, reviewReasons, injectedFault, totalCostUsd, totalDurationMs, createdAt }: Run): RunView {
  return {
    key: id,
    isLive: false,
    recipeLabel,
    inputText,
    model,
    status,
    reviewReasons,
    injectedFault,
    totalCostUsd,
    totalDurationMs,
    createdAt,
    steps: null,
    recipe: null,
  };
}

export const fromSavedRun = (run: Run): RunView => toView(run);

export const fromRunDetails = (details: RunDetails): RunView => ({
  ...toView(details),
  steps: details.steps,
  recipe: details.recipe?.data ?? null,
});

export const createLiveRun = (key: string, { label, text, model, fault }: NewRunInput): RunView => ({
  key,
  isLive: true,
  recipeLabel: label,
  inputText: text,
  model,
  status: "running",
  reviewReasons: [],
  injectedFault: fault ?? null,
  totalCostUsd: 0,
  totalDurationMs: null,
  createdAt: new Date(),
  steps: [],
  recipe: null,
});

export const interruptRun = (view: RunView, message: string): RunView => ({
  ...view,
  status: "interrupted",
  reviewReasons: [message],
});

/** Adds one streamed event to a run. */
export function applyRunEvent(view: RunView, event: RunEvent): RunView {
  if (event.type === "error") return interruptRun(view, event.error.message);
  if (event.type === "step") {
    return {
      ...view,
      steps: [...(view.steps ?? []), event.step],
      totalCostUsd: view.totalCostUsd + event.step.costUsd,
    };
  }

  const { status, reviewReasons, totalCostUsd, totalDurationMs } = event.run;
  return { ...view, status, reviewReasons, totalCostUsd, totalDurationMs, recipe: event.recipe };
}
