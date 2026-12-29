import { z } from "zod";

const MIN_SESSION_SECRET_LENGTH = 32;

const llmEnvSchema = z.object({
  ANTHROPIC_API_KEY: z.string().trim().min(1),
});

const sessionEnvSchema = z.object({
  APP_PASSCODE: z.string().trim().min(1),
  SESSION_SECRET: z.string().trim().min(MIN_SESSION_SECRET_LENGTH),
});

function parseEnv<Schema extends z.ZodType>(schema: Schema): z.infer<Schema> {
  const result = schema.safeParse(process.env);
  if (result.success) return result.data;

  throw new Error(
    `Invalid environment variables (see .env.example):\n${z.prettifyError(result.error)}`,
  );
}

// Validated on use, not on import: builds need no secrets, and the CLI needs no session settings.
export const getLlmEnv = () => parseEnv(llmEnvSchema);
export const getSessionEnv = () => parseEnv(sessionEnvSchema);
