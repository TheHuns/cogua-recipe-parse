import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { RunEvent } from "@/api/run-stream";
import { createSessionToken } from "@/api/session";
import { GET as GET_ONE } from "@/app/api/runs/[id]/route";
import { DELETE, GET, POST } from "@/app/api/runs/route";
import { MAX_RECIPE_LENGTH, SESSION_COOKIE } from "@/constants/api";
import { DEFAULT_MODEL } from "@/constants/models";
import { getRunStore } from "@/db";
import { createDb, type Db } from "@/db/client";
import { startLocalDatabase } from "@/db/local";
import { createRunStore, type RunStore } from "@/db/run-store";
import { getLlmClient } from "@/llm";
import type { LlmClient } from "@/llm/client";
import type { Recipe } from "@/pipeline/schema";

vi.mock("@/db", () => ({ getRunStore: vi.fn() }));
vi.mock("@/llm", () => ({ getLlmClient: vi.fn() }));

const URL = "http://localhost/api/runs";
const VISITOR = "visitor-a";
const OTHER_VISITOR = "visitor-b";
const INPUT = { label: "Eggs", text: "Eggs: 2 eggs. Serves 2." };
const SECRET_DETAIL = "password authentication failed";

const eggs: Recipe = {
  title: "Eggs",
  ingredients: [
    {
      name: "eggs",
      recommended: { amount: 2, unit: null, note: null },
      alternative: null,
      sourceText: "2 eggs",
    },
  ],
  servings: { min: 2, max: 2, sourceText: "Serves 2" },
  yield: null,
};

type RequestOptions = { visitorId?: string; token?: string; body?: unknown };

function request(method: string, { visitorId = VISITOR, token, body }: RequestOptions = {}) {
  const cookie = `${SESSION_COOKIE}=${token ?? createSessionToken(visitorId)}`;
  return new NextRequest(URL, { method, headers: { cookie }, body: body ? JSON.stringify(body) : undefined });
}

const post = (body: unknown = INPUT, visitorId = VISITOR) => POST(request("POST", { body, visitorId }), undefined);
const list = (visitorId = VISITOR) => GET(request("GET", { visitorId }), undefined);
const getOne = (id: string, visitorId = VISITOR) =>
  GET_ONE(request("GET", { visitorId }), { params: Promise.resolve({ id }) });

async function readEvents(response: Response): Promise<RunEvent[]> {
  const lines = (await response.text()).trimEnd().split("\n");
  return lines.map((line) => JSON.parse(line));
}

async function runToEnd(visitorId = VISITOR): Promise<string> {
  const last = (await readEvents(await post(INPUT, visitorId))).at(-1);
  if (last?.type !== "result") throw new Error("The run did not finish");
  return last.run.id;
}

describe("/api/runs", () => {
  let server: Awaited<ReturnType<typeof startLocalDatabase>>;
  let db: Db;
  let store: RunStore;
  const complete = vi.fn<LlmClient["complete"]>();

  beforeAll(async () => {
    server = await startLocalDatabase();
    db = createDb(server.connectionString);
    store = createRunStore(db);
  });

  beforeEach(async () => {
    vi.stubEnv("APP_PASSCODE", "open sesame");
    vi.stubEnv("SESSION_SECRET", "s".repeat(32));
    vi.mocked(getRunStore).mockReturnValue(store);
    vi.mocked(getLlmClient).mockReturnValue({ complete });
    complete.mockReset().mockResolvedValue({
      ok: true,
      text: JSON.stringify(eggs),
      stopReason: "end_turn",
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.01,
      durationMs: 5,
    });
    await db.execute(sql`truncate runs cascade`);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await db?.$client.end();
    await server?.stop();
  });

  it.each([
    ["no session", ""],
    ["a forged session", `${VISITOR}.forged`],
  ])("returns 401 from every route for %s", async (_name, token) => {
    const responses = await Promise.all([
      POST(request("POST", { token, body: INPUT }), undefined),
      GET(request("GET", { token }), undefined),
      DELETE(request("DELETE", { token }), undefined),
      GET_ONE(request("GET", { token }), { params: Promise.resolve({ id: randomUUID() }) }),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([401, 401, 401, 401]);
    expect(await responses[0].json()).toMatchObject({ error: { code: "no_session" } });
    expect(complete).not.toHaveBeenCalled();
  });

  it("streams each step, then the result", async () => {
    const response = await post();
    const events = await readEvents(response);

    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    expect(events).toMatchObject([
      { type: "step", step: { kind: "extract" } },
      { type: "step", step: { kind: "check" } },
      { type: "step", step: { kind: "audit" } },
      { type: "result", run: { status: "done", model: DEFAULT_MODEL }, recipe: eggs },
    ]);
  });

  it("sends the first step before the run has finished", async () => {
    const release = Promise.withResolvers<void>();
    const finishRun: RunStore["finishRun"] = async (...args) => {
      await release.promise;
      return store.finishRun(...args);
    };
    vi.mocked(getRunStore).mockReturnValue({ ...store, finishRun });

    const reader = (await post()).body!.getReader();
    const { value } = await reader.read();
    expect(JSON.parse(new TextDecoder().decode(value).split("\n")[0])).toMatchObject({ type: "step" });
    expect(await store.listRuns(VISITOR)).toMatchObject([{ status: "running" }]);

    release.resolve();
    while (!(await reader.read()).done);
  });

  it("passes the chosen model and fault to the run", async () => {
    const events = await readEvents(await post({ ...INPUT, model: "claude-haiku-5-5", fault: "bad_json" }));

    expect(events[0]).toMatchObject({ type: "step", step: { kind: "extract", injected: true } });
    expect(events.at(-1)).toMatchObject({
      type: "result",
      run: { status: "done", model: "claude-haiku-5-5", injectedFault: "bad_json" },
    });
  });

  it("finishes and saves the run when the visitor leaves", async () => {
    await (await post()).body?.cancel();

    await vi.waitFor(async () => expect(await store.listRuns(VISITOR)).toMatchObject([{ status: "done" }]));
  });

  it.each([
    ["an unknown model", { ...INPUT, model: "gpt-1" }],
    ["an unknown fault", { ...INPUT, fault: "gremlins" }],
    ["overlong text", { ...INPUT, text: "a".repeat(MAX_RECIPE_LENGTH + 1) }],
    ["blank text", { ...INPUT, text: "  " }],
    ["a missing label", { text: INPUT.text }],
  ])("rejects %s before calling the model", async (_name, body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
    expect(complete).not.toHaveBeenCalled();
  });

  it("hides the details of an error during a run", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    complete.mockRejectedValue(new Error(SECRET_DETAIL));

    expect(await readEvents(await post())).toEqual([
      { type: "error", error: { code: "internal_error", message: "Something went wrong" } },
    ]);
  });

  it("returns one run with its steps and recipe", async () => {
    const id = await runToEnd();
    const response = await getOne(id);

    expect(response.status).toBe(200);
    const { run } = await response.json();
    expect(run).toMatchObject({ id, status: "done", recipe: { data: eggs } });
    expect(run.steps).toHaveLength(3);
  });

  it("returns 404 for another visitor's run, an unknown ID and a malformed one", async () => {
    const id = await runToEnd();
    const responses = [await getOne(id, OTHER_VISITOR), await getOne(randomUUID()), await getOne("not-a-uuid")];

    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404]);
    expect(await responses[0].json()).toMatchObject({ error: { code: "run_not_found" } });
  });

  it("lists and clears only this visitor's runs", async () => {
    const id = await runToEnd();
    const otherId = await runToEnd(OTHER_VISITOR);
    expect(await (await list()).json()).toMatchObject({ runs: [{ id }] });

    const response = await DELETE(request("DELETE"), undefined);
    expect(await response.json()).toEqual({ deleted: 1 });
    expect(await (await list()).json()).toEqual({ runs: [] });
    expect(await (await list(OTHER_VISITOR)).json()).toMatchObject({ runs: [{ id: otherId }] });
  });
});
