import { useEffect, useState } from "react";

import {
  ApiRequestError,
  createSession,
  deleteRuns,
  fetchRun,
  fetchRuns,
  startRun,
  type NewRunInput,
} from "@/client/api";
import {
  applyRunEvent,
  createLiveRun,
  fromRunDetails,
  fromSavedRun,
  interruptRun,
  type RunView,
} from "@/client/run-view";

const CONNECTION_LOST = "The connection was lost. Refresh the page to see what was saved.";
const REQUEST_FAILED = "Could not reach the server. Try again.";

type Access = "checking" | "locked" | "open";

/** Holds the visitor's session and runs, and every action on them. */
export function useRuns() {
  const [access, setAccess] = useState<Access>("checking");
  const [runs, setRuns] = useState<RunView[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleError(cause: unknown) {
    if (!(cause instanceof ApiRequestError)) {
      setError(REQUEST_FAILED);
      return;
    }
    if (cause.code === "no_session") {
      setAccess("locked");
      return;
    }
    setError(cause.message);
  }

  async function loadRuns() {
    const saved = await fetchRuns();
    setRuns(saved.map(fromSavedRun));
    setAccess("open");
  }

  useEffect(() => {
    loadRuns().catch(handleError);
  }, []);

  const updateRun = (key: string, update: (run: RunView) => RunView) =>
    setRuns((current) => current.map((run) => (run.key === key ? update(run) : run)));

  async function unlock(passcode: string) {
    setError(null);
    try {
      await createSession(passcode);
      await loadRuns();
    } catch (cause) {
      handleError(cause);
    }
  }

  async function streamRun(key: string, input: NewRunInput) {
    let isFinished = false;
    try {
      for await (const event of startRun(input)) {
        updateRun(key, (run) => applyRunEvent(run, event));
        isFinished = event.type !== "step";
      }
      if (!isFinished) updateRun(key, (run) => interruptRun(run, CONNECTION_LOST));
    } catch (cause) {
      const message = cause instanceof ApiRequestError ? cause.message : CONNECTION_LOST;
      updateRun(key, (run) => interruptRun(run, message));
      handleError(cause);
    }
  }

  /** Starts every recipe at once, each on its own stream, and shows the first. */
  async function start(inputs: NewRunInput[]) {
    setError(null);
    const started = inputs.map((input) => ({ key: crypto.randomUUID(), input }));
    setRuns((current) => [...started.map(({ key, input }) => createLiveRun(key, input)), ...current]);
    setSelectedKey(started[0]?.key ?? null);
    await Promise.all(started.map(({ key, input }) => streamRun(key, input)));
  }

  async function select(key: string) {
    setError(null);
    setSelectedKey(key);
    const run = runs.find((candidate) => candidate.key === key);
    const isComplete = run?.steps && run.status !== "running";
    if (!run || run.isLive || isComplete) return;

    try {
      const details = await fetchRun(key);
      updateRun(key, () => fromRunDetails(details));
    } catch (cause) {
      handleError(cause);
    }
  }

  async function clear() {
    setError(null);
    try {
      await deleteRuns();
      setRuns([]);
      setSelectedKey(null);
    } catch (cause) {
      handleError(cause);
    }
  }

  return {
    access,
    error,
    runs,
    selectedRun: runs.find(({ key }) => key === selectedKey) ?? null,
    isRunning: runs.some(({ isLive, status }) => isLive && status === "running"),
    unlock,
    start,
    select,
    clear,
  };
}
