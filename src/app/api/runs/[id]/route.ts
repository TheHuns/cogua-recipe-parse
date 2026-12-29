import { z } from "zod";

import { ApiError } from "@/api/errors";
import { withVisitor } from "@/api/handler";
import { getRunStore } from "@/db";

const runIdSchema = z.uuid();

export const GET = withVisitor<RouteContext<"/api/runs/[id]">>(async (visitorId, _request, { params }) => {
  const { id } = await params;
  // Postgres rejects a malformed UUID, so it is treated as unknown before the query.
  const isValidId = runIdSchema.safeParse(id).success;
  const run = isValidId ? await getRunStore().getRun(visitorId, id) : null;
  if (!run) throw new ApiError("run_not_found");

  return Response.json({ run });
});
