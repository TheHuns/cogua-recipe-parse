import { toApiError, toErrorBody, type ApiErrorBody } from "@/api/errors";
import type { Step } from "@/db/run-store";
import type { RunDependencies, RunOutcome } from "@/pipeline/run-recipe";

/** One line of the stream: each step as it is saved, then a result or an error. */
export type RunEvent =
  | { type: "step"; step: Step }
  | ({ type: "result" } & RunOutcome)
  | ({ type: "error" } & ApiErrorBody);

type StartRun = (onStep: NonNullable<RunDependencies["onStep"]>) => Promise<RunOutcome>;

const STREAM_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
};

/** Streams a run as newline-delimited JSON. */
export function streamRun(startRun: StartRun): Response {
  const encoder = new TextEncoder();
  let isOpen = true;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // If the visitor leaves, the run still finishes and is saved, but nothing more is sent.
      const send = (event: RunEvent) => {
        if (isOpen) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      try {
        const outcome = await startRun((step) => send({ type: "step", step }));
        send({ type: "result", ...outcome });
      } catch (error) {
        send({ type: "error", ...toErrorBody(toApiError(error)) });
      }
      if (isOpen) controller.close();
    },
    cancel() {
      isOpen = false;
    },
  });

  return new Response(stream, { headers: STREAM_HEADERS });
}
