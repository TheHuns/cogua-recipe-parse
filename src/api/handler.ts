import type { NextRequest } from "next/server";
import { z } from "zod";

import { ApiError, toApiError, toErrorBody } from "@/api/errors";
import { readVisitorId } from "@/api/session";
import { API_ERRORS } from "@/constants/api";

type Handler<Context> = (request: NextRequest, context: Context) => Promise<Response>;
type VisitorHandler<Context> = (visitorId: string, request: NextRequest, context: Context) => Promise<Response>;

/** Turns anything the handler throws into the shared error format. */
export function withErrors<Context>(handler: Handler<Context>): Handler<Context> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      const apiError = toApiError(error);
      return Response.json(toErrorBody(apiError), { status: API_ERRORS[apiError.code].status });
    }
  };
}

/** Runs the handler only for a visitor with a valid session. */
export function withVisitor<Context>(handler: VisitorHandler<Context>): Handler<Context> {
  return withErrors(async (request, context) => {
    const visitorId = readVisitorId(request);
    if (!visitorId) throw new ApiError("no_session");

    return handler(visitorId, request, context);
  });
}

export async function parseBody<Schema extends z.ZodType>(
  request: NextRequest,
  schema: Schema,
): Promise<z.infer<Schema>> {
  const body: unknown = await request.json().catch(() => {
    throw new ApiError("invalid_request", "The request body is not valid JSON");
  });
  const result = schema.safeParse(body);
  if (!result.success) throw new ApiError("invalid_request", z.prettifyError(result.error));

  return result.data;
}
