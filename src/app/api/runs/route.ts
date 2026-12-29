import { z } from "zod";

import { parseBody, withVisitor } from "@/api/handler";
import { streamRun } from "@/api/run-stream";
import { MAX_LABEL_LENGTH, MAX_RECIPE_LENGTH } from "@/constants/api";
import { FAULT_IDS } from "@/constants/faults";
import { DEFAULT_MODEL, MODEL_IDS } from "@/constants/models";
import { RUN_TIME_LIMIT_MS } from "@/constants/pipeline";
import { getRunStore } from "@/db";
import { getLlmClient } from "@/llm";
import { runRecipe } from "@/pipeline/run-recipe";

const runSchema = z.object({
  label: z.string().trim().min(1).max(MAX_LABEL_LENGTH),
  text: z.string().trim().min(1).max(MAX_RECIPE_LENGTH),
  model: z.enum(MODEL_IDS).default(DEFAULT_MODEL),
  fault: z.enum(FAULT_IDS).optional(),
});

export const POST = withVisitor(async (visitorId, request) => {
  const deadline = Date.now() + RUN_TIME_LIMIT_MS;
  const input = await parseBody(request, runSchema);
  const llm = getLlmClient();
  const store = getRunStore();

  return streamRun((onStep) => runRecipe({ ...input, visitorId, deadline }, { llm, store, onStep }));
});

export const GET = withVisitor(async (visitorId) =>
  Response.json({ runs: await getRunStore().listRuns(visitorId) }),
);

export const DELETE = withVisitor(async (visitorId) =>
  Response.json({ deleted: await getRunStore().deleteRuns(visitorId) }),
);
