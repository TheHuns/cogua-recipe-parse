import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import type { NextRequest, NextResponse } from "next/server";

import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/constants/api";
import { getSessionEnv } from "@/env";

const SEPARATOR = ".";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/** Hashing first gives equal lengths, so the timing reveals nothing about either value. */
const safeEqual = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));

const sign = (visitorId: string) =>
  createHmac("sha256", getSessionEnv().SESSION_SECRET).update(visitorId).digest("base64url");

export const isCorrectPasscode = (passcode: string) => safeEqual(passcode, getSessionEnv().APP_PASSCODE);

export const createVisitorId = () => randomUUID();

export const createSessionToken = (visitorId: string) => `${visitorId}${SEPARATOR}${sign(visitorId)}`;

/** Returns null when the cookie is missing or its signature is wrong. */
export function readVisitorId(request: NextRequest): string | null {
  const [visitorId, signature] = request.cookies.get(SESSION_COOKIE)?.value.split(SEPARATOR) ?? [];
  if (!visitorId || !signature) return null;

  return safeEqual(signature, sign(visitorId)) ? visitorId : null;
}

export function setSessionCookie(response: NextResponse, visitorId: string) {
  response.cookies.set(SESSION_COOKIE, createSessionToken(visitorId), {
    httpOnly: true,
    // Safari drops secure cookies on http://localhost, so `next dev` goes without.
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}
