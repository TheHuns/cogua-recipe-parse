import { NextResponse } from "next/server";
import { z } from "zod";

import { ApiError } from "@/api/errors";
import { parseBody, withErrors } from "@/api/handler";
import { createVisitorId, isCorrectPasscode, readVisitorId, setSessionCookie } from "@/api/session";
import { MAX_PASSCODE_LENGTH } from "@/constants/api";

const sessionSchema = z.object({
  passcode: z.string().trim().min(1).max(MAX_PASSCODE_LENGTH),
});

export const POST = withErrors(async (request) => {
  const { passcode } = await parseBody(request, sessionSchema);
  if (!isCorrectPasscode(passcode)) throw new ApiError("wrong_passcode");

  const response = new NextResponse(null, { status: 204 });
  // A returning visitor keeps their ID, and with it their runs.
  setSessionCookie(response, readVisitorId(request) ?? createVisitorId());
  return response;
});
