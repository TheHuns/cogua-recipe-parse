import type { ApiErrorBody, ApiErrorCode } from "@/api/errors";
import type { RunEvent } from "@/api/run-stream";
import { API_ERRORS } from "@/constants/api";
import type { FaultId } from "@/constants/faults";
import type { ModelId } from "@/constants/models";
import type { Run, RunDetails } from "@/db/run-store";

const SESSION_PATH = "/api/session";
const RUNS_PATH = "/api/runs";
const JSON_HEADERS = { "Content-Type": "application/json" };

export type NewRunInput = { label: string; text: string; model: ModelId; fault?: FaultId };

/** An error response from our API. The message is safe to show. */
export class ApiRequestError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, init);
  if (response.ok) return response;

  const body: ApiErrorBody | null = await response.json().catch(() => null);
  throw new ApiRequestError(
    body?.error?.code ?? "internal_error",
    body?.error?.message ?? API_ERRORS.internal_error.message,
  );
}

const post = (path: string, body: unknown) =>
  request(path, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });

/** Reads newline-delimited JSON. One network chunk can hold part of a line, or several. */
export async function* readEvents(response: Response): AsyncGenerator<RunEvent> {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = "";
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    buffer += decoder.decode(chunk.value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) yield JSON.parse(line);
  }
}

export async function createSession(passcode: string): Promise<void> {
  await post(SESSION_PATH, { passcode });
}

export async function fetchRuns(): Promise<Run[]> {
  const { runs } = await (await request(RUNS_PATH)).json();
  return runs;
}

export async function fetchRun(id: string): Promise<RunDetails> {
  const { run } = await (await request(`${RUNS_PATH}/${id}`)).json();
  return run;
}

export async function deleteRuns(): Promise<void> {
  await request(RUNS_PATH, { method: "DELETE" });
}

export async function* startRun(input: NewRunInput): AsyncGenerator<RunEvent> {
  yield* readEvents(await post(RUNS_PATH, input));
}
