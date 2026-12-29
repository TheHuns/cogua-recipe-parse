import { describe, expect, it } from "vitest";

import { readEvents } from "@/client/api";

function respondWith(chunks: Uint8Array[]) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  return new Response(body);
}

async function collect(response: Response) {
  const events: unknown[] = [];
  for await (const event of readEvents(response)) events.push(event);
  return events;
}

describe("readEvents", () => {
  const events = [{ type: "step", step: { errors: ["½ cup"] } }, { type: "result" }];
  const bytes = new TextEncoder().encode(events.map((event) => `${JSON.stringify(event)}\n`).join(""));

  it("reads several lines from one chunk", async () => {
    expect(await collect(respondWith([bytes]))).toEqual(events);
  });

  it("joins lines and characters split across chunks", async () => {
    const singleBytes = Array.from(bytes, (byte) => Uint8Array.of(byte));
    expect(await collect(respondWith(singleBytes))).toEqual(events);
  });
});
