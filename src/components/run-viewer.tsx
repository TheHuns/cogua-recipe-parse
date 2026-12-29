"use client";

import { useRuns } from "@/client/use-runs";
import { PasscodeForm } from "@/components/passcode-form";
import { RunDetails } from "@/components/run-details";
import { RunForm } from "@/components/run-form";
import { RunList } from "@/components/run-list";
import { ErrorMessage } from "@/components/ui/error-message";

const CLEAR_CONFIRMATION = "Delete all your runs? This can't be undone.";

export function RunViewer() {
  const { access, error, runs, selectedRun, isRunning, unlock, start, select, clear } = useRuns();

  if (access === "locked") return <PasscodeForm error={error} onSubmit={unlock} />;
  if (access === "checking") return error ? <ErrorMessage text={error} /> : <p role="status">Loading…</p>;

  function confirmClear() {
    if (window.confirm(CLEAR_CONFIRMATION)) clear();
  }

  return (
    <div className="space-y-6">
      {error && <ErrorMessage text={error} />}
      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <RunForm isRunning={isRunning} onStart={start} />
          <RunList
            runs={runs}
            selectedKey={selectedRun?.key ?? null}
            canClear={!isRunning}
            onSelect={select}
            onClear={confirmClear}
          />
        </div>
        {selectedRun ? (
          <RunDetails run={selectedRun} />
        ) : (
          <p className="rounded-card border border-border bg-section-alt p-6 text-muted">
            Run a recipe, or pick one of your runs, to see each step and its cost.
          </p>
        )}
      </div>
    </div>
  );
}
