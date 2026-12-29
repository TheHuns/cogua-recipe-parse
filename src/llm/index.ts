import Anthropic from "@anthropic-ai/sdk";

import { getLlmEnv } from "@/env";
import { createLlmClient, type LlmClient } from "@/llm/client";

let client: LlmClient | undefined;

// Created on first use, not on import: builds have no API key.
export function getLlmClient(): LlmClient {
  client ??= createLlmClient(new Anthropic({ apiKey: getLlmEnv().ANTHROPIC_API_KEY }));
  return client;
}
