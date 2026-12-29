import { describe, expect, it } from "vitest";

import type { RunEvent } from "@/api/run-stream";
import { applyRunEvent, createLiveRun } from "@/client/run-view";
import type { Run, Step } from "@/db/run-store";

const live = createLiveRun("temporary", { label: "Eggs", text: "2 eggs", model: "claude-haiku-5-5" });
const stepEvent = (costUsd: number): RunEvent => ({ type: "step", step: { costUsd } as Step });

describe("applyRunEvent", () => {
  it("adds steps and their cost while the run is streaming", () => {
    const view = [stepEvent(0.25), stepEvent(0.5)].reduce(applyRunEvent, live);

    expect(view).toMatchObject({ status: "running", totalCostUsd: 0.75 });
    expect(view.steps).toHaveLength(2);
  });

  it("takes the saved totals from the result and keeps its key and steps", () => {
    const run = { id: "saved", status: "needs_review", reviewReasons: ["servings"], totalCostUsd: 1, totalDurationMs: 9 } as Run;
    const view = applyRunEvent(applyRunEvent(live, stepEvent(0.25)), { type: "result", run, recipe: null });

    expect(view).toMatchObject({ key: "temporary", status: "needs_review", reviewReasons: ["servings"], totalCostUsd: 1 });
    expect(view.steps).toHaveLength(1);
  });

  it("marks the run interrupted on an error", () => {
    const view = applyRunEvent(live, { type: "error", error: { code: "internal_error", message: "Something went wrong" } });

    expect(view).toMatchObject({ status: "interrupted", reviewReasons: ["Something went wrong"] });
  });
});
