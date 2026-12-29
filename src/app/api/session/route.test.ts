import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSessionToken, readVisitorId } from "@/api/session";
import { POST } from "@/app/api/session/route";
import { SESSION_COOKIE } from "@/constants/api";

const URL = "http://localhost/api/session";
const PASSCODE = "open sesame";
const VISITOR = "visitor-a";

const post = (body: string, token?: string) =>
  POST(
    new NextRequest(URL, {
      method: "POST",
      body,
      headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
    }),
    undefined,
  );

/** The visitor ID the server would read back from the cookie it just set. */
function readIssuedVisitor(response: Response) {
  const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
  return readVisitorId(new NextRequest(URL, { headers: { cookie } }));
}

describe("POST /api/session", () => {
  beforeEach(() => {
    vi.stubEnv("APP_PASSCODE", PASSCODE);
    vi.stubEnv("SESSION_SECRET", "s".repeat(32));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("sets a protected cookie holding a new visitor ID", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const [first, second] = [await post(JSON.stringify({ passcode: PASSCODE })), await post(JSON.stringify({ passcode: PASSCODE }))];

    expect(first.status).toBe(204);
    const cookie = first.headers.get("set-cookie")?.toLowerCase();
    ["httponly", "secure", "samesite=lax", "path=/"].forEach((attribute) => expect(cookie).toContain(attribute));
    expect(readIssuedVisitor(first)).toEqual(expect.any(String));
    expect(readIssuedVisitor(first)).not.toBe(readIssuedVisitor(second));
  });

  it("keeps the ID of a returning visitor but not a forged one", async () => {
    const body = JSON.stringify({ passcode: PASSCODE });

    expect(readIssuedVisitor(await post(body, createSessionToken(VISITOR)))).toBe(VISITOR);
    expect(readIssuedVisitor(await post(body, `${VISITOR}.forged`))).not.toBe(VISITOR);
  });

  it.each([
    ["a wrong passcode", JSON.stringify({ passcode: "guess" }), 401, "wrong_passcode"],
    ["a missing passcode", "{}", 400, "invalid_request"],
    ["invalid JSON", "{", 400, "invalid_request"],
  ])("rejects %s without a cookie", async (_name, body, status, code) => {
    const response = await post(body);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code, message: expect.any(String) } });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("hides the details of a server error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("SESSION_SECRET", "too short");
    const response = await post(JSON.stringify({ passcode: PASSCODE }));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: { code: "internal_error", message: "Something went wrong" } });
  });
});
